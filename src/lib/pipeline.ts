/**
 * The multi-agent job search, run inside the app so it needs no paid workflow host.
 *
 * Vercel Hobby functions must finish in about a minute, so a search is a small state machine stored in
 * MongoDB. Each call to advanceSearch() takes a lock, does a few short units of work (at most one LLM call
 * each), saves, and releases the lock. The dashboard calls the step endpoint while the tab is open; a daily
 * cron picks up anything left over. If the free LLM tier is rate limited, the search waits and resumes.
 *
 *   profile  -> Resume Analyst agent (facts and skills from the resume)
 *   plan     -> Search Strategist agent (role titles and locations to query)
 *   fetch    -> public job APIs, 12 requests per unit, normalised and pre-scored
 *   rank     -> heuristic ranking + Match Analyst agent, stored to the user's job list
 *   tailor   -> per top job: Resume Tailor agent, then independent Fact Checker agent,
 *               then the server's deterministic fact check before anything is saved
 *   finalize -> mark completed, clean up
 */
import { ObjectId, type Document, type WithId } from "mongodb";
import { getDb } from "./db";
import { decryptString, encryptString } from "./crypto";
import { audit, attachTailored, createSearch, findJobByFingerprint, getResumeLines, listFilters, searchView, storeJobs, type TailoredInput } from "./repo";
import { getLlm, LlmRateLimited, type Llm } from "./agents/llm";
import { factChecker, matchAnalyst, resumeAnalyst, resumeTailor, searchStrategist, type Profile, type SearchPlan, type Tailored } from "./agents/agents";
import { fetchSource, planRequests, type NormalizedJob, type SourceKeys, type TargetBoards } from "./jobs/sources";
import { discoverTargets, type TargetResult } from "./jobs/discover";
import { defaultQueries, heuristicScore, rankJobs } from "./jobs/logic.js";
import { pipelineJobSchema, type Preferences } from "./validation";
import { HttpError } from "./http";

export type Stage = "profile" | "plan" | "fetch" | "rank" | "tailor" | "finalize" | "done";

export const LIMITS = {
  fetchPerUnit: 12,
  maxCompanies: 80,
  rankTop: 40,
  maxTailored: 6,
  minTailorScore: 55,
  lockMs: 75_000,
  maxErrors: 5,
  maxRateLimitWaits: 12,
  candidateTtlMs: 2 * 24 * 60 * 60_000,
};

interface State {
  profileEnc?: string;
  plan?: SearchPlan;
  cursor: number;
  tailorQueue: string[];
  tailorIdx: number;
  draftEnc?: string;
  llmOff?: boolean;
  targets?: TargetResult[];
}

interface Ctx {
  userId: ObjectId;
  filterId: ObjectId;
  searchId: ObjectId;
  prefs: Preferences;
  lines: string[];
  llm: Llm | null;
  keys: SourceKeys;
}

type Stats = Record<string, number>;
type UnitResult = { stage: Stage; state: State; stats: Stats; status?: "completed" | "failed"; error?: string };

// Words that start resume lines or name roles and dates; they say nothing about skills.
const STOPWORDS = new Set(
  (
    "The And For With From Led Managed Built Worked Page Present Team Teams Manager Management Associate Senior Junior Lead Specialist " +
    "Analyst Executive Program Project Business Remote Office Company Role Roles Responsible Responsibilities Experience Skills Summary " +
    "Education Certifications Achievements Projects Key Over Across Into Under Through About Using Drove Owned Created Designed Delivered " +
    "Improved Increased Reduced Developed Launched Partnered Collaborated Handled Supported Ensured Achieved Implemented Identified " +
    "Jan Feb Mar Apr May Jun Jul Aug Sep Sept Oct Nov Dec January February March April June July August September October November December " +
    "India Delhi New Noida Gurgaon Gurugram Bangalore Bengaluru Mumbai Pune Hyderabad Chennai Kolkata Current Till Date Now Year Years Months"
  ).split(" "),
);

/** Used when no LLM is available: capitalised terms and acronyms from the resume, most frequent first. */
export function fallbackProfile(lines: string[]): Profile {
  const counts = new Map<string, number>();
  for (const l of lines) {
    for (const raw of l.match(/\b([A-Z][A-Za-z0-9+#.]{1,30}|[A-Z]{2,10})\b/g) ?? []) {
      const m = raw.replace(/\.+$/, "");
      if (m.length < 2 || STOPWORDS.has(m) || /^\d/.test(m) || /^(19|20)\d\d$/.test(m)) continue;
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
  }
  const skills = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k]) => k);
  return { skills, domains: [], seniorityEstimate: "associate", strengths: [] };
}

function llmFor(ctx: Ctx, state: State) {
  return state.llmOff ? null : ctx.llm;
}

/** Runs an agent; quota limits propagate (the search waits), any other failure falls back to heuristics. */
async function tryAgent<T>(fn: () => Promise<T>, stats: Stats): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LlmRateLimited) throw e;
    stats.agentErrors = (stats.agentErrors ?? 0) + 1;
    console.warn("[pipeline] agent failed, using fallback:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** MongoDB turns undefined fields into null; drop them so optional fields validate again. */
export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T;
}

function readProfile(state: State, lines: string[]): Profile {
  if (!state.profileEnc) return fallbackProfile(lines);
  return JSON.parse(decryptString(state.profileEnc)) as Profile;
}

async function runUnit(ctx: Ctx, stage: Stage, state: State, stats: Stats): Promise<UnitResult> {
  const db = await getDb();
  const llm = llmFor(ctx, state);
  switch (stage) {
    case "profile": {
      const profile = (llm && (await tryAgent(() => resumeAnalyst(llm, ctx.prefs, ctx.lines), stats))) || fallbackProfile(ctx.lines);
      return { stage: "plan", state: { ...state, profileEnc: encryptString(JSON.stringify(profile)) }, stats };
    }
    case "plan": {
      const profile = readProfile(state, ctx.lines);
      const plan = (llm && (await tryAgent(() => searchStrategist(llm, ctx.prefs, profile), stats))) || (defaultQueries(ctx.prefs) as SearchPlan);
      // The function itself is always a query, whatever the strategist suggests.
      if (!plan.keywords.some((k) => k.toLowerCase() === ctx.prefs.function.toLowerCase())) plan.keywords = [ctx.prefs.function, ...plan.keywords].slice(0, 4);
      const targets = ctx.prefs.targetCompanies.length ? await discoverTargets(ctx.prefs.targetCompanies) : [];
      stats.targets = targets.length;
      stats.targetsFound = targets.filter((t) => t.boards.length).length;
      stats.requests = planRequests(ctx.prefs, plan, ctx.keys, LIMITS.maxCompanies, targets as TargetBoards[]).length;
      await db.collection("searches").updateOne({ _id: ctx.searchId }, { $set: { targets: targets.map((t) => ({ name: t.name, via: t.via, found: t.boards.length > 0 })) } });
      return { stage: "fetch", state: { ...state, plan, cursor: 0, targets }, stats };
    }
    case "fetch": {
      const plan = state.plan ?? (defaultQueries(ctx.prefs) as SearchPlan);
      const requests = planRequests(ctx.prefs, plan, ctx.keys, LIMITS.maxCompanies, (state.targets ?? []) as TargetBoards[]);
      const batch = requests.slice(state.cursor, state.cursor + LIMITS.fetchPerUnit);
      const results = await Promise.all(batch.map((r) => fetchSource(r)));
      const jobs: NormalizedJob[] = [];
      results.forEach((r, i) => {
        if (r === null) stats.failed = (stats.failed ?? 0) + 1;
        else {
          jobs.push(...r);
          const src = batch[i]!.source;
          if (src === "amazon.jobs" || ctx.prefs.targetCompanies.some((t) => t.toLowerCase() === (batch[i]!.company ?? "").toLowerCase())) stats.targetJobsSeen = (stats.targetJobsSeen ?? 0) + r.length;
        }
      });
      stats.fetched = (stats.fetched ?? 0) + jobs.length;
      const profile = readProfile(state, ctx.lines);
      // Pre-score now so only plausible matches are kept between steps.
      const keep = rankJobs(jobs, ctx.prefs, profile.skills, 400) as (NormalizedJob & { heuristic: number })[];
      if (keep.length) {
        const expiresAt = new Date(Date.now() + LIMITS.candidateTtlMs);
        await db.collection("search_candidates").insertMany(keep.map((job) => ({ searchId: ctx.searchId, userId: ctx.userId, job: compact(job), expiresAt })));
      }
      const cursor = state.cursor + batch.length;
      stats.fetchedRequests = cursor;
      return { stage: cursor >= requests.length ? "rank" : "fetch", state: { ...state, cursor }, stats };
    }
    case "rank": {
      const profile = readProfile(state, ctx.lines);
      const all = (await db.collection("search_candidates").find({ searchId: ctx.searchId }).limit(5000).toArray()).map((d) => compact(d.job) as NormalizedJob);
      const ranked = rankJobs(all, ctx.prefs, profile.skills, LIMITS.rankTop) as (NormalizedJob & { heuristic: number; heuristicReasons: string[] })[];
      stats.ranked = ranked.length;
      const matches = ranked.length && llm ? await tryAgent(() => matchAnalyst(llm, ctx.prefs, profile, ranked), stats) : null;
      const byI = new Map((matches ?? []).map((m) => [m.i, m]));
      const scored = ranked
        .map((j, i) => {
          const m = byI.get(i);
          return {
            ...j,
            score: m ? Math.round(0.65 * m.score + 0.35 * j.heuristic) : j.heuristic,
            matchReasons: (m?.reasons.length ? m.reasons : j.heuristicReasons).slice(0, 4),
            gaps: m?.gaps ?? [],
          };
        })
        .sort((a, b) => b.score - a.score);
      const valid = scored.flatMap((j) => {
        const p = pipelineJobSchema.safeParse(j);
        return p.success ? [p.data] : [];
      });
      const { fingerprints: fps, created } = await storeJobs(ctx.userId, ctx.filterId, ctx.searchId, valid, ctx.lines);
      stats.stored = fps.length;
      stats.newJobs = created;
      stats.removedStale = await dropOutOfFilter(ctx, profile.skills);
      await db.collection("search_candidates").deleteMany({ searchId: ctx.searchId });
      const tailorQueue = llm ? valid.flatMap((j, i) => (j.score >= LIMITS.minTailorScore ? [fps[i]!] : [])).slice(0, LIMITS.maxTailored) : [];
      return { stage: tailorQueue.length ? "tailor" : "finalize", state: { ...state, tailorQueue, tailorIdx: 0 }, stats };
    }
    case "tailor": {
      const fp = state.tailorQueue[state.tailorIdx];
      const next = (s: State): UnitResult => {
        const tailorIdx = s.tailorIdx + 1;
        return { stage: tailorIdx >= s.tailorQueue.length ? "finalize" : "tailor", state: { ...s, tailorIdx, draftEnc: undefined }, stats };
      };
      const job = fp ? await findJobByFingerprint(ctx.userId, ctx.filterId, fp) : null;
      if (!fp || !job || !llm) return next(state);
      const jobInfo = { title: String(job.title), company: String(job.company), location: String(job.location ?? ""), description: String(job.description ?? "") };
      if (!state.draftEnc) {
        const draft = await tryAgent(() => resumeTailor(llm, ctx.lines, jobInfo), stats);
        if (!draft) return next(state);
        return { stage: "tailor", state: { ...state, draftEnc: encryptString(JSON.stringify(draft)) }, stats };
      }
      const draft = JSON.parse(decryptString(state.draftEnc)) as Tailored;
      const auditRes = await tryAgent(() => factChecker(llm, ctx.lines, jobInfo, draft), stats);
      const t = finalTailoring(draft, auditRes, ctx.lines.length);
      if (t) {
        const flags = await attachTailored(ctx.userId, ctx.filterId, fp, t, ctx.lines);
        stats.tailored = (stats.tailored ?? 0) + 1;
        if (flags > 0) stats.flagged = (stats.flagged ?? 0) + 1;
      }
      return next(state);
    }
    case "finalize": {
      await db.collection("search_candidates").deleteMany({ searchId: ctx.searchId });
      await audit(db, ctx.userId, "search.completed", { searchId: ctx.searchId, stored: stats.stored ?? 0 });
      return { stage: "done", state: { ...state, draftEnc: undefined }, stats, status: "completed" };
    }
    case "done":
      return { stage: "done", state, stats, status: "completed" };
  }
}

/**
 * Earlier runs (or older matching rules) may have left jobs that no longer fit this filter. Re-check every
 * job the user has not acted on and remove the ones the current rules exclude, so the list always obeys the filter.
 */
async function dropOutOfFilter(ctx: Ctx, skills: string[]) {
  const db = await getDb();
  const rows = await db
    .collection("jobs")
    .find({ userId: ctx.userId, filterId: ctx.filterId, status: { $in: ["new", "dismissed"] } }, { projection: { title: 1, company: 1, location: 1, remote: 1, description: 1 } })
    .toArray();
  const drop = rows.filter((r) => heuristicScore({ title: r.title, company: r.company, location: r.location, remote: r.remote, description: r.description }, ctx.prefs, skills).excluded).map((r) => r._id);
  if (drop.length) await db.collection("jobs").deleteMany({ _id: { $in: drop } });
  return drop.length;
}

/** Prefers the Fact Checker's corrected version; keeps only bullets that cite real resume lines. */
export function finalTailoring(draft: Tailored, auditRes: { passed: boolean; issues: string[]; corrected: Tailored } | null, lineCount: number): TailoredInput | undefined {
  const base = auditRes?.corrected?.bullets?.length ? auditRes.corrected : draft;
  const factCheck = auditRes
    ? { passed: auditRes.passed, issues: auditRes.issues.slice(0, 30) }
    : { passed: false, issues: ["Independent fact check did not complete; review carefully."] };
  const bullets = base.bullets
    .map((b) => ({ text: b.text.slice(0, 600), sourceLines: b.sourceLines.filter((n) => Number.isInteger(n) && n >= 0 && n < lineCount).slice(0, 6) }))
    .filter((b) => b.text.length >= 3 && b.sourceLines.length > 0)
    .slice(0, 30);
  if (!bullets.length) return undefined;
  return { summary: base.summary.slice(0, 1200), bullets, coverNote: base.coverNote.slice(0, 2500), factCheck };
}

function sourceKeys(): SourceKeys {
  return { adzunaAppId: process.env.ADZUNA_APP_ID || undefined, adzunaAppKey: process.env.ADZUNA_APP_KEY || undefined, joobleKey: process.env.JOOBLE_API_KEY || undefined, himalayasKey: process.env.HIMALAYAS_API_KEY || undefined };
}

async function fail(searchId: ObjectId, error: string) {
  const db = await getDb();
  await db.collection("searches").updateOne({ _id: searchId }, { $set: { status: "failed", error, updatedAt: new Date() }, $unset: { lockedUntil: "", nextRunAt: "" } });
  await db.collection("search_candidates").deleteMany({ searchId });
}

/**
 * Advances one search for up to `budgetMs` of work (a unit that starts inside the budget may run past it,
 * bounded by the LLM timeout). Safe to call concurrently: only the lock holder does work.
 */
export async function advanceSearch(searchId: string, opts: { userId?: string; budgetMs?: number } = {}) {
  if (!ObjectId.isValid(searchId)) throw new HttpError(400, "Invalid id");
  const db = await getDb();
  const _id = new ObjectId(searchId);
  const scope: Document = { _id, ...(opts.userId ? { userId: new ObjectId(opts.userId) } : {}) };
  const now = new Date();
  const doc = await db.collection("searches").findOneAndUpdate(
    {
      ...scope,
      status: "running",
      $and: [
        { $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: null }, { lockedUntil: { $lte: now } }] },
        { $or: [{ nextRunAt: { $exists: false } }, { nextRunAt: null }, { nextRunAt: { $lte: now } }] },
      ],
    },
    { $set: { lockedUntil: new Date(now.getTime() + LIMITS.lockMs) } },
    { returnDocument: "after" },
  );
  if (!doc) {
    const current = await db.collection("searches").findOne(scope, { projection: { state: 0 } });
    if (!current) throw new HttpError(404, "Search not found");
    return { ...searchView(current), advanced: false };
  }
  return { ...searchView(await work(doc, opts.budgetMs ?? 12_000)), advanced: true };
}

async function work(doc: WithId<Document>, budgetMs: number) {
  const db = await getDb();
  const started = Date.now();
  const userId = doc.userId as ObjectId;
  let stage = (doc.stage ?? "profile") as Stage;
  let state = (doc.state ?? { cursor: 0, tailorQueue: [], tailorIdx: 0 }) as State;
  let stats = { ...(doc.stats ?? {}) } as Stats;
  const save = (extra: Document = {}, unset: Document = {}) =>
    db.collection("searches").findOneAndUpdate(
      { _id: doc._id },
      { $set: { stage, state, stats, updatedAt: new Date(), ...extra }, $unset: { lockedUntil: "", ...unset } },
      { returnDocument: "after", projection: { state: 0 } },
    );

  try {
    const [filters, lines] = await Promise.all([listFilters(userId.toHexString()), getResumeLines(userId.toHexString())]);
    const filter = doc.filterId ? filters.find((f) => f.id === (doc.filterId as ObjectId).toHexString()) : filters[0];
    if (!filter || !lines?.length) {
      await fail(doc._id, filter ? "Your resume was removed" : "This filter was deleted");
      return (await db.collection("searches").findOne({ _id: doc._id }, { projection: { state: 0 } }))!;
    }
    const ctx: Ctx = { userId, filterId: new ObjectId(filter.id), searchId: doc._id, prefs: filter, lines, llm: getLlm(), keys: sourceKeys() };
    stats.ai = ctx.llm ? 1 : 0;
    do {
      const r = await runUnit(ctx, stage, state, stats);
      stage = r.stage;
      state = r.state;
      stats = r.stats;
      if (r.status) return (await save({ status: r.status, finishedAt: new Date() }, { nextRunAt: "" }))!;
      await db.collection("searches").updateOne({ _id: doc._id }, { $set: { stage, state, stats, updatedAt: new Date() } });
    } while (Date.now() - started < budgetMs);
    return (await save({ errorCount: 0 }, { nextRunAt: "" }))!;
  } catch (e) {
    if (e instanceof LlmRateLimited) {
      stats.rateLimitWaits = (stats.rateLimitWaits ?? 0) + 1;
      // A free quota that stays exhausted should not block the user: finish with heuristics instead.
      if (stats.rateLimitWaits > LIMITS.maxRateLimitWaits) state = { ...state, llmOff: true };
      return (await save({ nextRunAt: new Date(Date.now() + Math.max(e.retryAfterMs, 5_000)) }))!;
    }
    console.error("[pipeline] step failed:", e);
    const errorCount = ((doc.errorCount as number) ?? 0) + 1;
    if (errorCount >= LIMITS.maxErrors) {
      await fail(doc._id, "The search hit repeated errors. Please try again later.");
      return (await db.collection("searches").findOne({ _id: doc._id }, { projection: { state: 0 } }))!;
    }
    return (await save({ errorCount, nextRunAt: new Date(Date.now() + 15_000) }))!;
  }
}

/** Starts the daily search for every filter that opted in and has not run in the last 20 hours. */
export async function startDailySearches(limit = 500) {
  const db = await getDb();
  const since = new Date(Date.now() - 20 * 60 * 60_000);
  const filters = await db
    .collection("filters")
    .find({ dailyAutoSearch: { $ne: false }, $or: [{ lastRunAt: { $exists: false } }, { lastRunAt: null }, { lastRunAt: { $lte: since } }] }, { projection: { userId: 1 } })
    .limit(limit)
    .toArray();
  let started = 0;
  for (const f of filters) {
    const userId = f.userId as ObjectId;
    if (!(await db.collection("resumes").countDocuments({ userId }, { limit: 1 }))) continue;
    try {
      await createSearch(userId.toHexString(), f._id.toHexString(), "daily");
      started++;
    } catch {
      // this filter is already searching
    }
  }
  return started;
}

/** Cron backstop: resumes due searches and fails ones that have been stuck for a day. */
export async function advanceDueSearches(budgetMs = 45_000) {
  const db = await getDb();
  const started = Date.now();
  const stale = await db.collection("searches").updateMany(
    { status: "running", createdAt: { $lt: new Date(Date.now() - 24 * 60 * 60_000) } },
    { $set: { status: "failed", error: "Search timed out", updatedAt: new Date() }, $unset: { lockedUntil: "", nextRunAt: "" } },
  );
  let advanced = 0;
  const due = await db
    .collection("searches")
    .find({ status: "running", $or: [{ nextRunAt: { $exists: false } }, { nextRunAt: null }, { nextRunAt: { $lte: new Date() } }] }, { projection: { _id: 1 } })
    .sort({ createdAt: 1 })
    .limit(10)
    .toArray();
  for (const s of due) {
    const left = budgetMs - (Date.now() - started);
    if (left < 5_000) break;
    const r = await advanceSearch(s._id.toHexString(), { budgetMs: Math.min(left, 15_000) });
    if (r.advanced) advanced++;
  }
  const pending = await db.collection("searches").countDocuments({ status: "running" });
  return { advanced, timedOut: stale.modifiedCount, pending };
}
