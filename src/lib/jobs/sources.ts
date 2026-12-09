/**
 * Job sources that publish open APIs meant for this use. No LinkedIn/Naukri scraping: their terms forbid it.
 * Greenhouse, Lever and Ashby host public job boards for companies; Remotive and RemoteOK publish remote jobs;
 * Adzuna and Jooble have free developer keys (optional).
 */
import registry from "./companies.json";
import {
  normalizeAdzuna,
  normalizeAshby,
  normalizeGreenhouse,
  normalizeJooble,
  normalizeLever,
  normalizeRemoteOK,
  normalizeRemotive,
  normalizeHimalayas,
  normalizeWeWorkRemotely,
  normalizeSmartRecruiters,
  normalizeWorkable,
  normalizeRecruitee,
  normalizeAmazon,
  normText,
  userGeo,
  selectCompanies,
  wwrFeedFor,
} from "./logic.js";
import type { Preferences } from "../validation";

export interface NormalizedJob {
  source: string;
  sourceId: string;
  title: string;
  company: string;
  location: string;
  remote: "remote" | "hybrid" | "onsite" | "unknown";
  url?: string;
  applyUrl?: string;
  postedAt?: string;
  description: string;
  salary?: string;
}

export type Ats = "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable" | "recruitee" | "careersite";

/**
 * Companies whose careers site is their own (not a shared job-board product) but offers a public search.
 * Used only when the user names one of these companies as a target. Add an adapter per site.
 */
const CAREER_SITES: { adapter: "amazon.jobs"; names: string[] }[] = [{ adapter: "amazon.jobs", names: ["amazon", "aws", "amazon web services", "amazon india", "amazon development centre"] }];

export function careerSiteFor(name: string): string | undefined {
  const n = normText(name);
  return CAREER_SITES.find((c) => c.names.includes(n))?.adapter;
}

const ISO3: Record<string, string> = { india: "IND", us: "USA", canada: "CAN", uk: "GBR", germany: "DEU", france: "FRA", spain: "ESP", netherlands: "NLD", ireland: "IRL", poland: "POL", singapore: "SGP", australia: "AUS", japan: "JPN", uae: "ARE", brazil: "BRA", mexico: "MEX", israel: "ISR" };

export interface SourceRequest {
  source: "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable" | "recruitee" | "amazon.jobs" | "remotive" | "remoteok" | "himalayas" | "weworkremotely" | "adzuna" | "jooble";
  company?: string;
  url: string;
  method: "GET" | "POST";
  body?: Record<string, string>;
  /** Sent server-side only, never stored. */
  auth?: string;
}

export interface SourceKeys {
  adzunaAppId?: string;
  adzunaAppKey?: string;
  joobleKey?: string;
  himalayasKey?: string;
}

export interface TargetBoards { name: string; boards: { ats: Ats; token: string }[] }

function boardRequest(name: string, ats: Ats, token: string): SourceRequest | null {
  const t = encodeURIComponent(token);
  switch (ats) {
    case "greenhouse": return { source: "greenhouse", company: name, method: "GET", url: `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true` };
    case "lever": return { source: "lever", company: name, method: "GET", url: `https://api.lever.co/v0/postings/${t}?mode=json` };
    case "ashby": return { source: "ashby", company: name, method: "GET", url: `https://api.ashbyhq.com/posting-api/job-board/${t}?includeCompensation=true` };
    case "smartrecruiters": return { source: "smartrecruiters", company: name, method: "GET", url: `https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=100` };
    case "workable": return { source: "workable", company: name, method: "GET", url: `https://apply.workable.com/api/v1/widget/accounts/${t}?details=true` };
    case "recruitee": return { source: "recruitee", company: name, method: "GET", url: `https://${t}.recruitee.com/api/offers/` };
    default: return null;
  }
}

/** Requests for the user's own career sites (e.g. amazon.jobs): one per keyword and location, newest first. */
function careerSiteRequests(adapter: string, prefs: Preferences, keywords: string[]): SourceRequest[] {
  if (adapter !== "amazon.jobs") return [];
  const enc = encodeURIComponent;
  const geo = userGeo(prefs) as { cities: string[]; countries: string[] };
  const country = geo.countries.map((c) => ISO3[c]).find(Boolean);
  const places = prefs.locations.length ? prefs.locations.slice(0, 2) : [""];
  const out: SourceRequest[] = [];
  for (const k of keywords.slice(0, 2))
    for (const l of places)
      out.push({
        source: "amazon.jobs",
        company: "Amazon",
        method: "GET",
        url: `https://www.amazon.jobs/en/search.json?base_query=${enc(k)}&loc_query=${enc(l)}${country ? `&country=${country}` : ""}&result_limit=100&sort=recent`,
      });
  // Country-wide too, since a city query can miss nearby offices (Noida vs Gurugram).
  if (country) for (const k of keywords.slice(0, 2)) out.push({ source: "amazon.jobs", company: "Amazon", method: "GET", url: `https://www.amazon.jobs/en/search.json?base_query=${enc(k)}&country=${country}&result_limit=100&sort=recent` });
  return out;
}

export function planRequests(
  prefs: Preferences,
  plan: { keywords: string[]; locations: string[]; adzunaCountry?: string },
  keys: SourceKeys,
  maxCompanies = 40,
  targets: TargetBoards[] = [],
): SourceRequest[] {
  const enc = encodeURIComponent;
  const keywords = plan.keywords.slice(0, 3);
  const locations = (plan.locations.length ? plan.locations : prefs.locations).slice(0, 2);
  const country = /^[a-z]{2}$/.test(plan.adzunaCountry ?? "") ? plan.adzunaCountry! : "in";
  const out: SourceRequest[] = [];
  // The user's target companies first, wherever they post jobs.
  const seen = new Set<string>();
  for (const t of targets) {
    for (const b of t.boards) {
      if (b.ats === "careersite") out.push(...careerSiteRequests(b.token, prefs, keywords));
      else {
        const r = boardRequest(t.name, b.ats, b.token);
        if (r && !seen.has(r.url)) out.push(r);
        if (r) seen.add(r.url);
      }
    }
  }
  for (const c of selectCompanies(registry, prefs, maxCompanies) as { name: string; ats: string; token: string }[]) {
    const token = enc(c.token);
    if (targets.some((t) => t.boards.some((b) => b.ats === c.ats && b.token === c.token))) continue;
    if (c.ats === "greenhouse") out.push({ source: "greenhouse", company: c.name, method: "GET", url: `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true` });
    else if (c.ats === "lever") out.push({ source: "lever", company: c.name, method: "GET", url: `https://api.lever.co/v0/postings/${token}?mode=json` });
    else if (c.ats === "ashby") out.push({ source: "ashby", company: c.name, method: "GET", url: `https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=true` });
  }
  if (prefs.remote !== "onsite") {
    for (const k of keywords) out.push({ source: "remotive", method: "GET", url: `https://remotive.com/api/remote-jobs?limit=100&search=${enc(k)}` });
    out.push({ source: "remoteok", method: "GET", url: "https://remoteok.com/api" });
    const himCountry = /^[a-z]{2}$/.test(plan.adzunaCountry ?? "") ? `&country=${plan.adzunaCountry!.toUpperCase()}` : "";
    for (const k of keywords) {
      // One worldwide-friendly query plus one restricted to the user's country, per keyword.
      out.push({ source: "himalayas", method: "GET", url: `https://himalayas.app/jobs/api/search?q=${enc(k)}&sort=recent`, auth: keys.himalayasKey ? `Bearer ${keys.himalayasKey}` : undefined });
      if (himCountry) out.push({ source: "himalayas", method: "GET", url: `https://himalayas.app/jobs/api/search?q=${enc(k)}${himCountry}&sort=recent`, auth: keys.himalayasKey ? `Bearer ${keys.himalayasKey}` : undefined });
    }
    out.push({ source: "weworkremotely", method: "GET", url: wwrFeedFor(prefs.function) });
  }
  if (keys.adzunaAppId && keys.adzunaAppKey) {
    for (const k of keywords)
      for (const l of locations)
        out.push({
          source: "adzuna",
          method: "GET",
          url: `https://api.adzuna.com/v1/api/jobs/${country}/search/1?app_id=${enc(keys.adzunaAppId)}&app_key=${enc(keys.adzunaAppKey)}&results_per_page=50&max_days_old=30&what=${enc(k)}&where=${enc(l)}`,
        });
  }
  if (keys.joobleKey) {
    for (const k of keywords) for (const l of locations) out.push({ source: "jooble", method: "POST", url: `https://jooble.org/api/${enc(keys.joobleKey)}`, body: { keywords: k, location: l } });
  }
  return out;
}

export function normalizeBody(req: SourceRequest, body: unknown): NormalizedJob[] {
  const c = req.company ?? "";
  const map = {
    greenhouse: () => normalizeGreenhouse(body, c),
    lever: () => normalizeLever(body, c),
    ashby: () => normalizeAshby(body, c),
    smartrecruiters: () => normalizeSmartRecruiters(body, c),
    workable: () => normalizeWorkable(body, c),
    recruitee: () => normalizeRecruitee(body, c),
    "amazon.jobs": () => normalizeAmazon(body),
    remotive: () => normalizeRemotive(body),
    remoteok: () => normalizeRemoteOK(body),
    himalayas: () => normalizeHimalayas(body),
    weworkremotely: () => normalizeWeWorkRemotely(body),
    adzuna: () => normalizeAdzuna(body),
    jooble: () => normalizeJooble(body),
  } as const;
  return map[req.source]() as NormalizedJob[];
}

const MAX_BODY_BYTES = 15 * 1024 * 1024;

/** Fetches one source. Never throws: a failed source is counted and skipped. */
export async function fetchSource(req: SourceRequest, timeoutMs = 9000): Promise<NormalizedJob[] | null> {
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: {
        Accept: req.source === "weworkremotely" ? "application/rss+xml, application/xml" : "application/json",
        "User-Agent": "JobPilot/1.0 (job matching)",
        ...(req.body ? { "Content-Type": "application/json" } : {}),
        ...(req.auth ? { Authorization: req.auth } : {}),
      },
      body: req.body ? JSON.stringify(req.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
    });
    if (!res.ok) return null;
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BODY_BYTES) return null;
    const text = await res.text();
    if (text.length > MAX_BODY_BYTES) return null;
    return normalizeBody(req, req.source === "weworkremotely" ? text : JSON.parse(text)).filter((j) => j.url && j.title && j.company);
  } catch {
    return null;
  }
}
