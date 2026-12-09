import { ObjectId, type Db } from "mongodb";
import { diffWords } from "diff";
import { getDb } from "./db";
import { blindIndex, decryptBuffer, decryptString, encryptBuffer, encryptString, sha256 } from "./crypto";
import { HttpError } from "./http";
import { factCheckBullets, type FactIssue } from "./factCheck";
import type { PipelineJob, Preferences } from "./validation";
import { env } from "./env";

const oid = (id: string) => {
  if (!ObjectId.isValid(id)) throw new HttpError(400, "Invalid id");
  return new ObjectId(id);
};

export async function audit(db: Db, userId: ObjectId, action: string, meta: Record<string, unknown> = {}) {
  await db.collection("audit").insertOne({ userId, action, meta, at: new Date() });
}

// ---------------- users ----------------
/** Creates or finds the user for a verified Google identity. Lookup is by a keyed hash of the Firebase uid. */
export async function upsertGoogleUser(input: { uid: string; email: string; name: string }) {
  const db = await getDb();
  const uidIndex = blindIndex(`google:${input.uid}`);
  const now = new Date();
  const r = await db.collection("users").findOneAndUpdate(
    { uidIndex },
    {
      $set: { emailEnc: encryptString(input.email), emailIndex: blindIndex(input.email), nameEnc: encryptString(input.name), lastLoginAt: now },
      $setOnInsert: { uidIndex, provider: "google", sessionVersion: 0, createdAt: now },
    },
    { upsert: true, returnDocument: "after", includeResultMetadata: true },
  );
  const doc = r.value!;
  const isNew = !r.lastErrorObject?.updatedExisting;
  await audit(db, doc._id, isNew ? "user.signup" : "user.login", { provider: "google" });
  return { id: doc._id.toHexString(), sessionVersion: (doc.sessionVersion as number) ?? 0, isNew };
}

export async function getProfile(userId: string) {
  const db = await getDb();
  const u = await db.collection("users").findOne({ _id: oid(userId) });
  if (!u) throw new HttpError(404, "Account not found");
  return { id: userId, name: decryptString(u.nameEnc), email: decryptString(u.emailEnc), createdAt: u.createdAt as Date };
}

export async function revokeSessions(userId: string) {
  const db = await getDb();
  await db.collection("users").updateOne({ _id: oid(userId) }, { $inc: { sessionVersion: 1 } });
}

/** Right to erasure: removes every document tied to the user. */
export async function deleteAccount(userId: string) {
  const db = await getDb();
  const _id = oid(userId);
  await Promise.all([
    db.collection("resumes").deleteMany({ userId: _id }),
    db.collection("preferences").deleteMany({ userId: _id }),
    db.collection("filters").deleteMany({ userId: _id }),
    db.collection("searches").deleteMany({ userId: _id }),
    db.collection("jobs").deleteMany({ userId: _id }),
    db.collection("search_candidates").deleteMany({ userId: _id }),
    db.collection("ext_tokens").deleteMany({ userId: _id }),
    db.collection("applicant_profiles").deleteMany({ userId: _id }),
    db.collection("audit").deleteMany({ userId: _id }),
  ]);
  await db.collection("users").deleteOne({ _id });
}

// ---------------- resume ----------------
export async function saveResume(userId: string, r: { fileName: string; bytes: Buffer; text: string; lines: string[] }) {
  const db = await getDb();
  const _id = oid(userId);
  await db.collection("resumes").updateOne(
    { userId: _id },
    {
      $set: {
        userId: _id,
        fileNameEnc: encryptString(r.fileName),
        fileEnc: encryptBuffer(r.bytes),
        textEnc: encryptString(r.text),
        linesEnc: encryptString(JSON.stringify(r.lines)),
        sha256: sha256(r.bytes),
        size: r.bytes.length,
        lineCount: r.lines.length,
        uploadedAt: new Date(),
      },
    },
    { upsert: true },
  );
  await audit(db, _id, "resume.upload", { size: r.bytes.length });
}

export async function getResumeMeta(userId: string) {
  const db = await getDb();
  const r = await db.collection("resumes").findOne({ userId: oid(userId) }, { projection: { fileEnc: 0, textEnc: 0 } });
  if (!r) return null;
  return { fileName: decryptString(r.fileNameEnc), size: r.size as number, lineCount: r.lineCount as number, uploadedAt: r.uploadedAt as Date, lines: JSON.parse(decryptString(r.linesEnc)) as string[] };
}

export async function getResumeLines(userId: string): Promise<string[] | null> {
  const db = await getDb();
  const r = await db.collection("resumes").findOne({ userId: oid(userId) }, { projection: { linesEnc: 1 } });
  return r ? (JSON.parse(decryptString(r.linesEnc)) as string[]) : null;
}

export async function getResumeFile(userId: string) {
  const db = await getDb();
  const r = await db.collection("resumes").findOne({ userId: oid(userId) }, { projection: { fileEnc: 1, fileNameEnc: 1 } });
  if (!r) return null;
  return { bytes: decryptBuffer(r.fileEnc), fileName: decryptString(r.fileNameEnc) };
}

// ---------------- search filters ----------------
/**
 * A filter is a named set of preferences ("APM Delhi", "Remote PM"). Each one drives its own searches,
 * and every job it finds is stored under it, so results never mix between filters.
 */
export const MAX_FILTERS = 20;

export interface FilterView extends Preferences {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  lastRunAt?: Date;
  lastSearchId?: string;
}

function filterView(f: Record<string, any>): FilterView {
  return {
    id: (f._id as ObjectId).toHexString(),
    name: f.name,
    jobType: f.jobType,
    function: f.function,
    seniority: f.seniority ?? "associate",
    locations: f.locations ?? [],
    remote: f.remote ?? "any",
    industries: f.industries ?? [],
    targetCompanies: f.targetCompanies ?? [],
    excludeKeywords: f.excludeKeywords ?? [],
    brief: f.briefEnc ? decryptString(f.briefEnc) : "",
    dailyAutoSearch: f.dailyAutoSearch !== false,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
    lastRunAt: f.lastRunAt ?? undefined,
    lastSearchId: f.lastSearchId ? (f.lastSearchId as ObjectId).toHexString() : undefined,
  };
}

const CRITERIA: (keyof Preferences)[] = ["jobType", "function", "seniority", "locations", "remote", "industries", "targetCompanies", "excludeKeywords", "brief"];

/**
 * Accounts created before filters existed have one preferences document. Turn it into a filter named
 * "My search" and file their existing searches and jobs under it. Safe to run repeatedly.
 */
async function migrateLegacyPreferences(db: Db, uid: ObjectId) {
  const legacy = await db.collection("preferences").findOne({ userId: uid });
  if (!legacy) return;
  const now = new Date();
  const { _id: _ignored, userId: _u, updatedAt: _t, ...fields } = legacy;
  const r = await db.collection("filters").findOneAndUpdate(
    { userId: uid, nameKey: "my search" },
    { $setOnInsert: { ...fields, userId: uid, name: "My search", nameKey: "my search", createdAt: now, updatedAt: now } },
    { upsert: true, returnDocument: "after" },
  );
  const fid = r!._id;
  await Promise.all([
    db.collection("jobs").updateMany({ userId: uid, filterId: { $exists: false } }, [{ $set: { filterId: fid, searchIds: { $cond: [{ $ifNull: ["$searchId", false] }, ["$searchId"], []] }, firstSearchId: "$searchId", lastSearchId: "$searchId" } }]),
    db.collection("searches").updateMany({ userId: uid, filterId: { $exists: false } }, { $set: { filterId: fid, filterName: "My search" } }),
  ]);
  const last = await db.collection("searches").find({ userId: uid, filterId: fid }).sort({ createdAt: -1 }).limit(1).next();
  if (last) await db.collection("filters").updateOne({ _id: fid }, { $set: { lastSearchId: last._id, lastRunAt: last.createdAt } });
  await db.collection("preferences").deleteOne({ _id: legacy._id });
}

export async function listFilters(userId: string): Promise<FilterView[]> {
  const db = await getDb();
  const uid = oid(userId);
  let rows = await db.collection("filters").find({ userId: uid }).sort({ createdAt: 1 }).toArray();
  if (!rows.length) {
    await migrateLegacyPreferences(db, uid);
    rows = await db.collection("filters").find({ userId: uid }).sort({ createdAt: 1 }).toArray();
  }
  return rows.map(filterView);
}

export async function getFilter(userId: string, filterId: string): Promise<FilterView> {
  const db = await getDb();
  const f = await db.collection("filters").findOne({ _id: oid(filterId), userId: oid(userId) });
  if (!f) throw new HttpError(404, "Filter not found");
  return filterView(f);
}

function filterFields(p: Preferences) {
  const { brief, ...rest } = p;
  return { ...rest, briefEnc: encryptString(brief) };
}

export async function createFilter(userId: string, name: string, p: Preferences) {
  const db = await getDb();
  const uid = oid(userId);
  await listFilters(userId); // migrate first so the legacy filter counts toward the limit
  if ((await db.collection("filters").countDocuments({ userId: uid })) >= MAX_FILTERS) throw new HttpError(400, `You can keep up to ${MAX_FILTERS} filters`);
  const now = new Date();
  try {
    const r = await db.collection("filters").insertOne({ userId: uid, name, nameKey: name.toLowerCase(), ...filterFields(p), createdAt: now, updatedAt: now });
    await audit(db, uid, "filter.create", { filterId: r.insertedId });
    return getFilter(userId, r.insertedId.toHexString());
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, "You already have a filter with that name");
    throw e;
  }
}

/**
 * Updates a filter. If the search criteria changed, matches it found earlier that the user has not acted
 * on are cleared, because they were found for different criteria. Shortlisted, approved and applied jobs stay.
 */
export async function updateFilter(userId: string, filterId: string, name: string, p: Preferences) {
  const db = await getDb();
  const uid = oid(userId);
  const before = await getFilter(userId, filterId);
  const changed = CRITERIA.some((k) => JSON.stringify(before[k]) !== JSON.stringify(p[k]));
  try {
    await db.collection("filters").updateOne({ _id: oid(filterId), userId: uid }, { $set: { name, nameKey: name.toLowerCase(), ...filterFields(p), updatedAt: new Date() } });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, "You already have a filter with that name");
    throw e;
  }
  let cleared = 0;
  if (changed) {
    cleared = (await db.collection("jobs").deleteMany({ userId: uid, filterId: oid(filterId), status: { $in: ["new", "dismissed"] } })).deletedCount;
  }
  await db.collection("searches").updateMany({ userId: uid, filterId: oid(filterId) }, { $set: { filterName: name } });
  await audit(db, uid, "filter.update", { filterId, criteriaChanged: changed, cleared });
  return { filter: await getFilter(userId, filterId), criteriaChanged: changed, cleared };
}

/** Deletes a filter, its searches and its untouched matches. Approved and applied jobs are kept. */
export async function deleteFilter(userId: string, filterId: string) {
  const db = await getDb();
  const uid = oid(userId);
  const fid = oid(filterId);
  const r = await db.collection("filters").deleteOne({ _id: fid, userId: uid });
  if (!r.deletedCount) throw new HttpError(404, "Filter not found");
  const searches = await db.collection("searches").find({ userId: uid, filterId: fid }, { projection: { _id: 1 } }).toArray();
  await Promise.all([
    db.collection("jobs").deleteMany({ userId: uid, filterId: fid, status: { $in: ["new", "shortlisted", "dismissed"] } }),
    db.collection("searches").deleteMany({ userId: uid, filterId: fid }),
    db.collection("search_candidates").deleteMany({ searchId: { $in: searches.map((x) => x._id) } }),
  ]);
  await audit(db, uid, "filter.delete", { filterId });
}

/** Removes a filter's untouched matches so the next run starts clean. */
export async function clearFilterMatches(userId: string, filterId: string) {
  const db = await getDb();
  await getFilter(userId, filterId);
  const r = await db.collection("jobs").deleteMany({ userId: oid(userId), filterId: oid(filterId), status: { $in: ["new", "dismissed"] } });
  return r.deletedCount;
}

// ---------------- searches ----------------
const SEARCH_STALE_MS = 6 * 60 * 60_000;

/** Creates a search for one filter; the in-app agent pipeline then advances it step by step (lib/pipeline.ts). */
export async function createSearch(userId: string, filterId: string, trigger: "user" | "daily" = "user") {
  const db = await getDb();
  const _id = oid(userId);
  const filter = await getFilter(userId, filterId);
  const fid = oid(filterId);
  const running = await db.collection("searches").findOne({ userId: _id, filterId: fid, status: "running", createdAt: { $gt: new Date(Date.now() - SEARCH_STALE_MS) } });
  if (running) throw new HttpError(409, `"${filter.name}" is already searching. Results will appear shortly.`);
  const now = new Date();
  const r = await db.collection("searches").insertOne({
    userId: _id,
    filterId: fid,
    filterName: filter.name,
    status: "running",
    stage: "profile",
    state: { cursor: 0, tailorQueue: [], tailorIdx: 0 },
    stats: {},
    errorCount: 0,
    trigger,
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("filters").updateOne({ _id: fid }, { $set: { lastSearchId: r.insertedId, lastRunAt: now } });
  await audit(db, _id, "search.start", { searchId: r.insertedId, filterId, trigger });
  return r.insertedId.toHexString();
}

export async function markSearch(searchId: string, status: string, extra: Record<string, unknown> = {}) {
  const db = await getDb();
  await db.collection("searches").updateOne({ _id: oid(searchId) }, { $set: { status, ...extra, updatedAt: new Date() } });
}

export function searchView(s: Record<string, any>) {
  return {
    id: (s._id as ObjectId).toHexString(),
    filterId: s.filterId ? (s.filterId as ObjectId).toHexString() : undefined,
    filterName: (s.filterName as string | undefined) ?? undefined,
    trigger: (s.trigger as string | undefined) ?? "user",
    status: s.status as string,
    stage: s.stage as string | undefined,
    createdAt: s.createdAt as Date,
    finishedAt: (s.finishedAt ?? undefined) as Date | undefined,
    stats: (s.stats ?? {}) as Record<string, number>,
    error: s.error as string | undefined,
    targets: (s.targets ?? undefined) as { name: string; via: string; found: boolean }[] | undefined,
    nextRunAt: (s.nextRunAt ?? undefined) as Date | undefined,
  };
}

export async function listSearches(userId: string, opts: { filterId?: string; limit?: number } = {}) {
  const db = await getDb();
  const q: Record<string, unknown> = { userId: oid(userId) };
  if (opts.filterId) q.filterId = oid(opts.filterId);
  const rows = await db.collection("searches").find(q, { projection: { state: 0 } }).sort({ createdAt: -1 }).limit(Math.min(opts.limit ?? 30, 100)).toArray();
  return rows.map(searchView);
}

export function jobFingerprint(j: { company: string; title: string; location?: string }) {
  const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();
  return sha256(`${n(j.company)}|${n(j.title)}|${n((j.location ?? "").split(/[,;/]/)[0] ?? "")}`);
}

export interface TailoredInput {
  summary: string;
  bullets: { text: string; sourceLines: number[] }[];
  coverNote: string;
  factCheck?: { passed: boolean; issues: string[] };
}

/** Runs the deterministic server fact check over AI tailoring and encrypts the result. */
export function sealTailored(t: TailoredInput, lines: string[]) {
  const issues = factCheckBullets(lines, t.bullets);
  const flaggedIdx = new Set(issues.map((i) => i.bullet));
  const tailored = { ...t, bullets: t.bullets.map((b, i) => ({ ...b, flagged: flaggedIdx.has(i) })), serverFactCheck: issues };
  return { tailoredEnc: encryptString(JSON.stringify(tailored)), flags: issues.length };
}

export function buildJobDoc(j: PipelineJob, lines: string[]) {
  const sealed = j.tailored ? sealTailored(j.tailored, lines) : null;
  return {
    fingerprint: jobFingerprint(j),
    tailoredFlags: sealed?.flags ?? 0,
    fields: {
      source: j.source,
      sourceId: j.sourceId,
      title: j.title,
      company: j.company,
      location: j.location,
      remote: j.remote,
      url: j.url,
      applyUrl: j.applyUrl ?? j.url,
      postedAt: j.postedAt ? new Date(j.postedAt) : undefined,
      description: j.description,
      salary: j.salary,
      score: Math.round(j.score),
      matchReasons: j.matchReasons,
      gaps: j.gaps,
      ...(sealed ? { hasTailored: true, tailoredFlags: sealed.flags, tailoredEnc: sealed.tailoredEnc } : {}),
    },
  };
}

/**
 * Upserts ranked jobs under one filter. A job found again keeps the user's status and earlier tailoring,
 * and remembers every search that found it. Returns the fingerprints and how many were new to this filter.
 */
export async function storeJobs(userId: ObjectId, filterId: ObjectId, searchId: ObjectId, jobs: PipelineJob[], lines: string[]) {
  const db = await getDb();
  const fingerprints: string[] = [];
  let created = 0;
  for (const j of jobs) {
    const doc = buildJobDoc(j, lines);
    const now = new Date();
    const insertOnly: Record<string, unknown> = { userId, filterId, fingerprint: doc.fingerprint, status: "new", createdAt: now, firstSearchId: searchId };
    if (!("hasTailored" in doc.fields)) Object.assign(insertOnly, { hasTailored: false, tailoredFlags: 0 });
    const r = await db.collection("jobs").updateOne(
      { userId, filterId, fingerprint: doc.fingerprint },
      { $set: { ...doc.fields, lastSearchId: searchId, lastSeenAt: now, updatedAt: now }, $addToSet: { searchIds: searchId }, $setOnInsert: insertOnly },
      { upsert: true },
    );
    if (r.upsertedCount) created++;
    fingerprints.push(doc.fingerprint);
  }
  return { fingerprints, created };
}

export async function findJobByFingerprint(userId: ObjectId, filterId: ObjectId, fingerprint: string) {
  const db = await getDb();
  return db.collection("jobs").findOne({ userId, filterId, fingerprint }, { projection: { title: 1, company: 1, location: 1, description: 1 } });
}

export async function attachTailored(userId: ObjectId, filterId: ObjectId, fingerprint: string, t: TailoredInput, lines: string[]) {
  const db = await getDb();
  const sealed = sealTailored(t, lines);
  await db.collection("jobs").updateOne(
    { userId, filterId, fingerprint },
    { $set: { tailoredEnc: sealed.tailoredEnc, hasTailored: true, tailoredFlags: sealed.flags, updatedAt: new Date() } },
  );
  return sealed.flags;
}

export interface JobListItem {
  id: string;
  title: string;
  company: string;
  location: string;
  remote: string;
  url: string;
  applyUrl: string;
  source: string;
  score: number;
  status: string;
  postedAt?: Date;
  hasTailored: boolean;
  tailoredFlags: number;
  matchReasons: string[];
  salary?: string;
  filterId?: string;
  filterName: string;
  firstSearchId?: string;
  searchIds: string[];
  foundAt: Date;
}

export interface JobQuery {
  status?: string;
  minScore?: number;
  limit?: number;
  filterId?: string;
  searchId?: string;
  q?: string;
  sort?: "score" | "newest";
  /** Only jobs first found by this run, so each job belongs to exactly one run. */
  run?: string;
  page?: number;
  pageSize?: number;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function jobScope(userId: string, opts: JobQuery) {
  const q: Record<string, unknown> = { userId: oid(userId) };
  if (opts.filterId) q.filterId = oid(opts.filterId);
  if (opts.searchId) q.searchIds = oid(opts.searchId);
  if (opts.run && opts.run !== "earlier") q.firstSearchId = oid(opts.run);
  if (opts.minScore) q.score = { $gte: opts.minScore };
  if (opts.q) {
    const rx = new RegExp(escapeRegex(opts.q.slice(0, 80)), "i");
    q.$or = [{ title: rx }, { company: rx }, { location: rx }];
  }
  return q;
}

export async function listJobs(userId: string, opts: JobQuery = {}): Promise<JobListItem[]> {
  return (await pageJobs(userId, opts)).jobs;
}

/** One page of jobs plus the total in scope. */
export async function pageJobs(userId: string, opts: JobQuery = {}): Promise<{ jobs: JobListItem[]; total: number }> {
  const db = await getDb();
  const q = jobScope(userId, opts);
  if (opts.status) q.status = opts.status;
  if (opts.run === "earlier") {
    // Jobs whose first run is gone (or predates run tracking).
    const ids = await db.collection("searches").find({ userId: oid(userId), ...(opts.filterId ? { filterId: oid(opts.filterId) } : {}) }, { projection: { _id: 1 } }).toArray();
    q.firstSearchId = { $nin: ids.map((x) => x._id) };
  }
  const size = Math.min(opts.pageSize ?? opts.limit ?? 300, 1000);
  const skip = opts.page && opts.page > 1 ? (opts.page - 1) * size : 0;
  const [rows, filters, total] = await Promise.all([
    db
      .collection("jobs")
      .find(q, { projection: { description: 0, tailoredEnc: 0 } })
      .sort(opts.sort === "newest" ? { createdAt: -1, score: -1 } : { score: -1, createdAt: -1 })
      .skip(skip)
      .limit(size)
      .toArray(),
    db.collection("filters").find({ userId: oid(userId) }, { projection: { name: 1 } }).toArray(),
    db.collection("jobs").countDocuments(q),
  ]);
  const names = new Map(filters.map((f) => [f._id.toHexString(), f.name as string]));
  const jobs = rows.map((r) => {
    const filterId = r.filterId ? (r.filterId as ObjectId).toHexString() : undefined;
    return {
      id: r._id.toHexString(),
      title: r.title,
      company: r.company,
      location: r.location ?? "",
      remote: r.remote ?? "unknown",
      url: r.url,
      applyUrl: r.applyUrl ?? r.url,
      source: r.source,
      score: r.score ?? 0,
      status: r.status,
      postedAt: r.postedAt,
      hasTailored: Boolean(r.hasTailored),
      tailoredFlags: r.tailoredFlags ?? 0,
      matchReasons: r.matchReasons ?? [],
      salary: r.salary,
      filterId,
      filterName: (filterId && names.get(filterId)) || "Deleted filter",
      firstSearchId: r.firstSearchId ? (r.firstSearchId as ObjectId).toHexString() : undefined,
      searchIds: ((r.searchIds as ObjectId[] | undefined) ?? []).map((x) => x.toHexString()),
      foundAt: r.createdAt,
    };
  });
  return { jobs, total };
}

/** Job counts per status for the same scope as listJobs (ignores the status itself). */
export async function countJobs(userId: string, opts: JobQuery = {}) {
  const db = await getDb();
  const rows = await db.collection("jobs").aggregate([{ $match: jobScope(userId, opts) }, { $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
  const out: Record<string, number> = { new: 0, shortlisted: 0, approved: 0, applied: 0, dismissed: 0, rejected: 0 };
  for (const r of rows) out[r._id as string] = r.n as number;
  return out;
}

/**
 * The runs of one filter that found jobs in a given status, newest first, with how many each found.
 * Every job sits under the run that first found it.
 */
export async function jobRuns(userId: string, filterId: string, status: string) {
  const db = await getDb();
  const uid = oid(userId);
  const fid = oid(filterId);
  const [groups, searches] = await Promise.all([
    db.collection("jobs").aggregate([{ $match: { userId: uid, filterId: fid, status } }, { $group: { _id: "$firstSearchId", n: { $sum: 1 }, best: { $max: "$score" } } }]).toArray(),
    db.collection("searches").find({ userId: uid, filterId: fid }, { projection: { state: 0 } }).sort({ createdAt: -1 }).limit(100).toArray(),
  ]);
  const byRun = new Map(groups.map((g) => [g._id ? String(g._id) : "none", g]));
  const runs = searches
    .filter((x) => byRun.has(x._id.toHexString()))
    .map((x) => ({ ...searchView(x), count: byRun.get(x._id.toHexString())!.n as number, best: byRun.get(x._id.toHexString())!.best as number }));
  const known = new Set(runs.map((r) => r.id));
  const orphan = groups.filter((g) => !g._id || !known.has(String(g._id))).reduce((a, g) => a + (g.n as number), 0);
  return { runs, earlier: orphan };
}

/** Per-filter totals for the overview. */
export async function filterStats(userId: string) {
  const db = await getDb();
  const rows = await db
    .collection("jobs")
    .aggregate([{ $match: { userId: oid(userId) } }, { $group: { _id: { f: "$filterId", s: "$status" }, n: { $sum: 1 } } }])
    .toArray();
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const f = r._id.f ? (r._id.f as ObjectId).toHexString() : "none";
    (out[f] ??= {})[r._id.s as string] = r.n as number;
  }
  return out;
}

export async function getJobDetail(userId: string, jobId: string) {
  const db = await getDb();
  const r = await db.collection("jobs").findOne({ _id: oid(jobId), userId: oid(userId) });
  if (!r) throw new HttpError(404, "Job not found");
  const lines = (await getResumeLines(userId)) ?? [];
  let tailored: null | {
    summary: string;
    coverNote: string;
    bullets: { text: string; sourceLines: number[]; flagged: boolean; original: string; diff: { value: string; added?: boolean; removed?: boolean }[] }[];
    serverFactCheck: FactIssue[];
    factCheck?: { passed: boolean; issues: string[] };
  } = null;
  if (r.tailoredEnc) {
    const t = JSON.parse(decryptString(r.tailoredEnc));
    tailored = {
      ...t,
      bullets: (t.bullets as { text: string; sourceLines: number[]; flagged: boolean }[]).map((b) => {
        const original = b.sourceLines.map((i) => lines[i] ?? "").join(" ");
        return { ...b, original, diff: diffWords(original, b.text).map((p) => ({ value: p.value, added: p.added, removed: p.removed })) };
      }),
    };
  }
  return {
    id: r._id.toHexString(),
    title: r.title,
    company: r.company,
    location: r.location,
    remote: r.remote,
    url: r.url,
    applyUrl: r.applyUrl ?? r.url,
    source: r.source,
    description: r.description as string,
    score: r.score,
    status: r.status,
    matchReasons: r.matchReasons ?? [],
    gaps: r.gaps ?? [],
    salary: r.salary,
    postedAt: r.postedAt,
    tailored,
  };
}

export async function setJobStatus(userId: string, jobId: string, status: string) {
  const db = await getDb();
  const r = await db.collection("jobs").updateOne({ _id: oid(jobId), userId: oid(userId) }, { $set: { status, statusAt: new Date() } });
  if (r.matchedCount === 0) throw new HttpError(404, "Job not found");
  await audit(db, oid(userId), "job.status", { jobId, status });
}

/** Shortlist, dismiss or restore several of the user's own jobs at once (approval has its own route). */
export async function setJobsStatus(userId: string, jobIds: string[], status: "new" | "shortlisted" | "dismissed" | "applied") {
  const db = await getDb();
  const uid = oid(userId);
  const unique = [...new Set(jobIds)];
  const r = await db.collection("jobs").updateMany({ _id: { $in: unique.map(oid) }, userId: uid, status: { $ne: "applied" } }, { $set: { status, statusAt: new Date() } });
  await audit(db, uid, "jobs.status", { count: r.modifiedCount, status });
  return r.modifiedCount;
}

/**
 * Human-in-the-loop approval. A user can approve at most DAILY_APPROVAL_CAP applications per rolling 24h,
 * so the platform can never be used for mass, unattended submissions.
 */
export async function approveJobs(userId: string, jobIds: string[]) {
  const db = await getDb();
  const uid = oid(userId);
  const cap = env().DAILY_APPROVAL_CAP; // 0 = unlimited
  const since = new Date(Date.now() - 24 * 3600_000);
  const used = await db.collection("jobs").countDocuments({ userId: uid, status: { $in: ["approved", "applied"] }, approvedAt: { $gte: since } });
  const unique = [...new Set(jobIds)];
  if (cap > 0 && used + unique.length > cap) {
    throw new HttpError(429, `You can approve up to ${cap} applications per day. ${Math.max(0, cap - used)} left today.`);
  }
  const r = await db.collection("jobs").updateMany(
    { _id: { $in: unique.map(oid) }, userId: uid, status: { $in: ["new", "shortlisted"] } },
    { $set: { status: "approved", approvedAt: new Date(), statusAt: new Date() } },
  );
  await audit(db, uid, "jobs.approve", { count: r.modifiedCount, jobIds: unique });
  return { approved: r.modifiedCount, remainingToday: cap > 0 ? cap - used - r.modifiedCount : null };
}
