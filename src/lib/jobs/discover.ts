/**
 * Finds where a company publishes its jobs, for any company name the user types as a target.
 *
 * 1. The verified registry (companies.json).
 * 2. Companies with their own careers site that has a public search (CAREER_SITES in sources.ts).
 * 3. Otherwise, the public job-board APIs most companies use: Greenhouse, Lever, Ashby, SmartRecruiters,
 *    Workable and Recruitee, tried with the likely board names ("Acme Labs" -> acmelabs, acme-labs, acme).
 *    A board counts as found only if its API answers with a job list.
 * Results are cached for 7 days so each search does not probe again.
 */
import registry from "./companies.json";
import { normText } from "./logic.js";
import { careerSiteFor, type Ats } from "./sources";
import { getDb } from "../db";

export interface Board { ats: Ats; token: string }
export interface TargetResult { name: string; boards: Board[]; via: string }

const CACHE_MS = 7 * 24 * 60 * 60_000;
const PROBE_TIMEOUT_MS = 6000;
const ATS_LABEL: Record<string, string> = {
  greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", smartrecruiters: "SmartRecruiters", workable: "Workable", recruitee: "Recruitee", careersite: "its careers site",
};

export function slugCandidates(name: string): string[] {
  const n = normText(name).replace(/\b(inc|llc|ltd|limited|pvt|private|corp|corporation|co|technologies|technology|labs?|india|the)\b/g, " ").replace(/\s+/g, " ").trim();
  const full = normText(name);
  const out = new Set<string>();
  for (const v of [n, full]) {
    if (!v) continue;
    out.add(v.replace(/[^a-z0-9]/g, ""));
    out.add(v.replace(/[^a-z0-9]+/g, "-"));
  }
  return [...out].filter((x) => /^[a-z0-9][a-z0-9-]{1,60}$/.test(x)).slice(0, 3);
}

function probeUrl(ats: Ats, token: string) {
  const t = encodeURIComponent(token);
  switch (ats) {
    case "greenhouse": return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs`;
    case "lever": return `https://api.lever.co/v0/postings/${t}?mode=json&limit=1`;
    case "ashby": return `https://api.ashbyhq.com/posting-api/job-board/${t}`;
    case "smartrecruiters": return `https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=1`;
    case "workable": return `https://apply.workable.com/api/v1/widget/accounts/${t}`;
    case "recruitee": return `https://${t}.recruitee.com/api/offers/`;
    default: return null;
  }
}

/** True when the board's API answers with a non-empty job list (empty boards are not worth polling). */
export function looksLikeBoard(ats: Ats, body: unknown): boolean {
  const b = body as Record<string, unknown> | unknown[] | null;
  if (!b) return false;
  if (ats === "lever") return Array.isArray(b) && b.length > 0;
  if (Array.isArray(b)) return false;
  if (ats === "smartrecruiters") return Array.isArray(b.content) && (b.totalFound as number) > 0;
  if (ats === "recruitee") return Array.isArray(b.offers) && b.offers.length > 0;
  return Array.isArray(b.jobs) && b.jobs.length > 0;
}

async function probe(ats: Ats, token: string): Promise<boolean> {
  const url = probeUrl(ats, token);
  if (!url) return false;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "JobPilot/1.0 (job matching)" }, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    if (!res.ok) return false;
    const text = await res.text();
    if (text.length > 20 * 1024 * 1024) return true;
    return looksLikeBoard(ats, JSON.parse(text));
  } catch {
    return false;
  }
}

const PROBE_ORDER: Ats[] = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable", "recruitee"];

export async function discoverOne(name: string): Promise<TargetResult> {
  const key = normText(name);
  const known = (registry as { name: string; ats: Ats; token: string }[]).filter((c) => normText(c.name) === key);
  if (known.length) return { name, boards: known.map((c) => ({ ats: c.ats, token: c.token })), via: ATS_LABEL[known[0]!.ats]! };
  if (careerSiteFor(name)) return { name, boards: [{ ats: "careersite", token: careerSiteFor(name)! }], via: ATS_LABEL.careersite! };
  const slugs = slugCandidates(name);
  const tries = PROBE_ORDER.flatMap((ats) => slugs.map((token) => ({ ats, token })));
  const hits = await Promise.all(tries.map(async (t) => ((await probe(t.ats, t.token)) ? t : null)));
  const boards: Board[] = [];
  for (const h of hits) if (h && !boards.some((b) => b.ats === h.ats)) boards.push(h);
  return { name, boards, via: boards.length ? boards.map((b) => ATS_LABEL[b.ats]).join(" + ") : "" };
}

/** Looks up every target company, using the 7-day cache where possible. */
export async function discoverTargets(names: string[]): Promise<TargetResult[]> {
  const db = await getDb();
  const col = db.collection<{ _id: string; result: TargetResult; checkedAt: Date }>("company_boards");
  const out: TargetResult[] = [];
  await Promise.all(
    [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, 25).map(async (name) => {
      const key = normText(name);
      const cached = await col.findOne({ _id: key });
      if (cached && Date.now() - cached.checkedAt.getTime() < CACHE_MS && (cached.result.boards.length || Date.now() - cached.checkedAt.getTime() < CACHE_MS / 7)) {
        out.push({ ...cached.result, name });
        return;
      }
      const result = await discoverOne(name);
      await col.updateOne({ _id: key }, { $set: { result, checkedAt: new Date() } }, { upsert: true });
      out.push(result);
    }),
  );
  return out;
}
