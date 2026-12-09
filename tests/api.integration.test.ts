/**
 * End-to-end API scenarios against a real MongoDB.
 * Uses MONGODB_TEST_URI if set (CI service container), otherwise starts mongodb-memory-server.
 * If neither is available the suite is skipped with a visible reason (never silently passes).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cookieJar } from "./setup";
import { fileFrom, firebaseTestKeys, firebaseToken, makePdf, SAMPLE_RESUME_LINES } from "./helpers";
import { setFirebaseKeysForTests } from "@/lib/firebaseAuth";
import { resetEnvCache } from "@/lib/env";
import { closeDb } from "@/lib/db";
import { MemoryRateLimitStore, setRateLimitStore } from "@/lib/rateLimit";
import { LlmRateLimited, setLlmForTests, type LlmRequest } from "@/lib/agents/llm";
import { SESSION_COOKIE } from "@/lib/auth";

let mongoUri = process.env.MONGODB_TEST_URI ?? "";
let stopMemory: (() => Promise<unknown>) | null = null;
if (!mongoUri) {
  try {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    const m = await MongoMemoryServer.create();
    mongoUri = m.getUri();
    stopMemory = () => m.stop();
  } catch (e) {
    console.warn(`[integration] SKIPPED: no MongoDB available (${(e as Error).message.split("\n")[0]})`);
  }
}

const APP = process.env.APP_URL!;
const routes = {
  google: () => import("@/app/api/auth/google/route"),
  logout: () => import("@/app/api/auth/logout/route"),
  me: () => import("@/app/api/me/route"),
  resume: () => import("@/app/api/resume/route"),
  filters: () => import("@/app/api/filters/route"),
  filter: () => import("@/app/api/filters/[id]/route"),
  filterClear: () => import("@/app/api/filters/[id]/clear/route"),
  jobRuns: () => import("@/app/api/jobs/runs/route"),
  searches: () => import("@/app/api/searches/route"),
  jobs: () => import("@/app/api/jobs/route"),
  job: () => import("@/app/api/jobs/[id]/route"),
  exportX: () => import("@/app/api/jobs/export/route"),
  approve: () => import("@/app/api/applications/approve/route"),
  step: () => import("@/app/api/searches/[id]/step/route"),
  cron: () => import("@/app/api/cron/advance/route"),
  extToken: () => import("@/app/api/extension/token/route"),
  applicant: () => import("@/app/api/applicant-profile/route"),
  extQueue: () => import("@/app/api/ext/queue/route"),
  extPack: () => import("@/app/api/ext/jobs/[id]/pack/route"),
  extApplied: () => import("@/app/api/ext/jobs/[id]/applied/route"),
  jobResume: () => import("@/app/api/jobs/[id]/resume/route"),
};

function req(path: string, init: RequestInit & { json?: unknown; origin?: string | null } = {}) {
  const headers = new Headers(init.headers);
  if (init.origin !== null) headers.set("origin", init.origin ?? APP);
  headers.set("x-forwarded-for", "10.0.0.1");
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.json);
  }
  return new Request(APP + path, { ...init, headers, body });
}

async function signIn(email: string, uid = `uid-${email}`) {
  cookieJar.clear();
  setRateLimitStore(new MemoryRateLimitStore()); // each helper sign-in starts a fresh window; the limit itself is tested below
  const { POST } = await routes.google();
  const res = await POST(req("/api/auth/google", { method: "POST", json: { idToken: await firebaseToken({ email }, { uid }) } }));
  expect(res.status).toBe(200);
  return cookieJar.get(SESSION_COOKIE)!;
}

const recent = new Date(Date.now() - 2 * 86400000).toISOString();

/** Public ATS boards answer with one APM role per company; every other source is down. */
function fakeJobBoards() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    const m = url.match(/boards-api\.greenhouse\.io\/v1\/boards\/([^/]+)\/jobs/);
    if (!m) return new Response("nope", { status: 404 });
    const token = m[1]!;
    return Response.json({
      jobs: [{ id: 1, title: "Associate Product Manager", location: { name: "Gurugram, India" }, absolute_url: `https://boards.greenhouse.io/${token}/jobs/1`, updated_at: recent, content: "Own the roadmap, SQL, stakeholder management" }],
    });
  });
}

/** Scripted multi-agent "brain": deterministic answers per agent, with one rate limit and one checker miss. */
function fakeAgents() {
  const prompts: string[] = [];
  let rateLimitedOnce = false;
  let checks = 0;
  const truthful = { text: "Launched a seller onboarding portal for 12,000 sellers and cut onboarding time by 35%", sourceLines: [2] };
  const invented = { text: "Grew GMV by 300% at Google", sourceLines: [4] };
  setLlmForTests({
    name: "fake",
    async generateJson(r: LlmRequest) {
      prompts.push(r.system + r.user);
      if (r.system.includes("Resume Analyst")) return { skills: ["SQL", "Tableau"], domains: ["e-commerce"], seniorityEstimate: "associate", strengths: [] };
      if (r.system.includes("Search Strategist")) return { keywords: ["Associate Product Manager"], locations: ["Delhi"], adzunaCountry: "in" };
      if (r.system.includes("Match Analyst")) {
        if (!rateLimitedOnce) {
          rateLimitedOnce = true;
          throw new LlmRateLimited(1000);
        }
        const n = (r.user.match(/^\d+ \|/gm) ?? []).length;
        return { matches: Array.from({ length: n }, (_, i) => ({ i, score: 95 - i, reasons: ["Seller platform launch matches the role"], gaps: [] })) };
      }
      if (r.system.includes("Resume Tailor")) return { summary: "Program manager with seller platform launches.", bullets: [truthful, invented], coverNote: "" };
      if (r.system.includes("Fact Checker")) {
        checks++;
        // The first audit "misses" the invented bullet so the server's own check must catch it.
        const bullets = checks === 1 ? [truthful, invented] : [truthful];
        return { passed: checks !== 1, issues: checks === 1 ? [] : ["Bullet 2 invents a metric"], corrected: { summary: "Program manager with seller platform launches.", bullets, coverNote: "" } };
      }
      throw new Error("unexpected agent");
    },
  });
  return prompts;
}

describe.skipIf(!mongoUri)("API end-to-end", () => {
  let searchId = "";
  let filterA = "";
  let jobIds: string[] = [];
  let userA = "";

  beforeAll(async () => {
    process.env.MONGODB_URI = mongoUri;
    resetEnvCache();
    setRateLimitStore(new MemoryRateLimitStore());
    setFirebaseKeysForTests((await firebaseTestKeys()).jwks);
  });
  afterAll(async () => {
    await closeDb();
    await stopMemory?.();
  });

  it("signs in with Google, reuses the account on repeat sign-in, and blocks cross-site requests", async () => {
    userA = await signIn("varun@example.com", "uid-varun");
    const again = await signIn("varun@example.com", "uid-varun");
    expect(again).toBeTruthy();
    const { getDb } = await import("@/lib/db");
    expect(await (await getDb()).collection("users").countDocuments()).toBe(1);
    const { POST } = await routes.google();
    const csrf = await POST(req("/api/auth/google", { method: "POST", origin: "https://evil.example", json: { idToken: await firebaseToken() } }));
    expect(csrf.status).toBe(403);
    userA = again;
  });

  it("rejects forged, wrong-project, non-Google, unverified and stale tokens", async () => {
    const { POST } = await routes.google();
    const call = async (idToken: string) => (await POST(req("/api/auth/google", { method: "POST", json: { idToken } }))).status;
    const good = await firebaseToken();
    expect(await call(good.slice(0, -6) + "AAAAAA")).toBe(401);
    expect(await call(await firebaseToken({}, { project: "someone-else" }))).toBe(401);
    expect(await call(await firebaseToken({ firebase: { sign_in_provider: "password" } }))).toBe(401);
    expect(await call(await firebaseToken({ email_verified: false }))).toBe(401);
    expect(await call(await firebaseToken({}, { authAgeSec: 3600 }))).toBe(401);
    expect(await call("x".repeat(20))).toBe(400);
  });

  it("rate-limits repeated sign-in attempts from one IP", async () => {
    setRateLimitStore(new MemoryRateLimitStore());
    const { POST } = await routes.google();
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await POST(req("/api/auth/google", { method: "POST", json: { idToken: "x".repeat(200) } }))).status);
    expect(statuses.slice(0, 8).every((s) => s === 400 || s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    setRateLimitStore(new MemoryRateLimitStore());
  });

  it("rejects unauthenticated and forged sessions", async () => {
    const { GET } = await routes.me();
    cookieJar.clear();
    expect((await GET()).status).toBe(401);
    cookieJar.set(SESSION_COOKIE, userA.slice(0, -4) + "AAAA");
    expect((await GET()).status).toBe(401);
    cookieJar.set(SESSION_COOKIE, userA);
    expect((await GET()).status).toBe(200);
  });

  it("refuses to search before a resume and a filter exist", async () => {
    const { POST } = await routes.searches();
    const r = await POST(req("/api/searches", { method: "POST", json: { all: true } }));
    expect(r.status).toBe(400);
  });

  it("uploads a resume, stores it encrypted, and returns fact lines", async () => {
    const { POST, GET } = await routes.resume();
    const fd = new FormData();
    fd.append("resume", fileFrom(await makePdf()));
    const r = await POST(req("/api/resume", { method: "POST", body: fd }));
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.lines.join(" ")).toContain("12,000 sellers");

    const { getDb } = await import("@/lib/db");
    const doc = await (await getDb()).collection("resumes").findOne({});
    expect(JSON.stringify(doc)).not.toContain("seller onboarding"); // nothing in plaintext
    const user = await (await getDb()).collection("users").findOne({});
    expect(JSON.stringify(user)).not.toContain("varun@example.com");

    const dl = await GET();
    expect(dl.headers.get("content-type")).toBe("application/pdf");
  });

  it("rejects a non-PDF upload", async () => {
    const { POST } = await routes.resume();
    const fd = new FormData();
    fd.append("resume", fileFrom(Buffer.from("<html>hi</html> %%EOF"), "resume.pdf"));
    expect((await POST(req("/api/resume", { method: "POST", body: fd }))).status).toBe(415);
  });

  it("saves named search filters with validation", async () => {
    const { POST, GET } = await routes.filters();
    const bad = await POST(req("/api/filters", { method: "POST", json: { name: "x", jobType: "full-time", function: "", locations: [], remote: "any" } }));
    expect(bad.status).toBe(400);
    const ok = await POST(req("/api/filters", { method: "POST", json: { name: "APM Delhi", jobType: "full-time", function: "Product Management", locations: ["Delhi"], remote: "any", brief: "APM in fintech" } }));
    expect(ok.status).toBe(201);
    filterA = (await ok.json()).filter.id;
    const dup = await POST(req("/api/filters", { method: "POST", json: { name: "apm delhi", jobType: "full-time", function: "Product Management", locations: ["Delhi"], remote: "any" } }));
    expect(dup.status).toBe(409);
    const list = (await (await GET()).json()).filters;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: "APM Delhi", brief: "APM in fintech", dailyAutoSearch: true });
    const { getDb } = await import("@/lib/db");
    expect(JSON.stringify(await (await getDb()).collection("filters").findOne({}))).not.toContain("APM in fintech"); // brief is encrypted
  });

  it("starts a search for a filter and refuses a second concurrent one for the same filter", async () => {
    const { POST } = await routes.searches();
    expect((await POST(req("/api/searches", { method: "POST", json: { filterId: "0".repeat(24) } }))).status).toBe(404);
    const r = await POST(req("/api/searches", { method: "POST", json: { filterId: filterA } }));
    expect(r.status).toBe(202);
    searchId = (await r.json()).searchId;
    expect((await POST(req("/api/searches", { method: "POST", json: { filterId: filterA } }))).status).toBe(409);
    expect((await POST(req("/api/searches", { method: "POST", json: { all: true } }))).status).toBe(409);
  });

  it("runs the agent pipeline in steps, waits out a rate limit, and fact-checks tailoring", async () => {
    const fetchSpy = fakeJobBoards();
    const prompts = fakeAgents();
    const { POST } = await routes.step();
    const step = async () => (await (await POST(req(`/api/searches/${searchId}/step`, { method: "POST" }), { params: Promise.resolve({ id: searchId }) })).json()).search;
    const { getDb } = await import("@/lib/db");
    const db = await getDb();
    const { ObjectId } = await import("mongodb");
    try {
      let s = await step();
      // Match Analyst hit the free-tier limit: the search waits instead of failing.
      expect(s).toMatchObject({ status: "running", stage: "rank" });
      expect(s.nextRunAt).toBeTruthy();
      expect((await step()).advanced).toBe(false);
      await db.collection("searches").updateOne({ _id: new ObjectId(searchId) }, { $set: { nextRunAt: new Date(0) } });
      for (let i = 0; i < 20 && s.status === "running"; i++) s = await step();
      expect(s.status, JSON.stringify(s)).toBe("completed");
      expect(s.stats.stored, JSON.stringify(s.stats)).toBeGreaterThanOrEqual(5);
      expect(s.stats.tailored).toBe(6);
      expect(s.stats.flagged).toBe(1);
      expect(s.stats.rateLimitWaits).toBe(1);
      // nothing personal leaves the app: no email in agent prompts or outbound requests
      expect(prompts.join("\n")).not.toContain("varun@example.com");
      for (const [, init] of fetchSpy.mock.calls) expect(String((init as RequestInit | undefined)?.body ?? "")).not.toContain("varun@example.com");
      expect(fetchSpy.mock.calls.every(([u]) => String(u).startsWith("https://"))).toBe(true);
      expect(await db.collection("search_candidates").countDocuments({ searchId: new ObjectId(searchId) })).toBe(0);
    } finally {
      fetchSpy.mockRestore();
      setLlmForTests(null);
    }

    const { GET } = await routes.jobs();
    const res = await (await GET(req("/api/jobs?status=new"))).json();
    const list = res.jobs;
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(res.counts.new).toBe(list.length);
    expect(list[0]).toMatchObject({ filterId: filterA, filterName: "APM Delhi", firstSearchId: searchId, searchIds: [searchId] });
    expect((await (await GET(req(`/api/jobs?status=new&searchId=${searchId}`))).json()).jobs).toHaveLength(list.length);
    expect(list[0].score).toBeGreaterThanOrEqual(list[1].score);
    jobIds = list.map((j: { id: string }) => j.id);
    expect(list.filter((j: { tailoredFlags: number }) => j.tailoredFlags > 0)).toHaveLength(1);

    const { GET: detail } = await routes.job();
    const clean = list.find((j: { hasTailored: boolean; tailoredFlags: number }) => j.hasTailored && j.tailoredFlags === 0);
    const d = (await (await detail(req(`/api/jobs/${clean.id}`), { params: Promise.resolve({ id: clean.id }) })).json()).job;
    expect(d.tailored.bullets).toHaveLength(1);
    expect(d.tailored.bullets[0].original).toBe(SAMPLE_RESUME_LINES[2]);
    expect(d.tailored.bullets[0].diff.some((p: { added?: boolean }) => p.added)).toBe(true);
    expect(d.tailored.serverFactCheck).toEqual([]);
  });

  it("runs without an AI key using heuristics only, and step is scoped to the owner", async () => {
    const fetchSpy = fakeJobBoards();
    setLlmForTests(null);
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const { getDb } = await import("@/lib/db");
      const { ObjectId } = await import("mongodb");
      const { createSearch } = await import("@/lib/repo");
      const { advanceSearch } = await import("@/lib/pipeline");
      const db = await getDb();
      const owner = ((await db.collection("resumes").findOne({}))!.userId as InstanceType<typeof ObjectId>).toHexString();
      const id = await createSearch(owner, filterA);
      await expect(advanceSearch(id, { userId: new ObjectId().toHexString() })).rejects.toMatchObject({ status: 404 });
      const r = await advanceSearch(id, { userId: owner, budgetMs: 30_000 });
      expect(r.status).toBe("completed");
      expect(r.stats.ai).toBe(0);
      expect(r.stats.tailored ?? 0).toBe(0);
      expect(r.stats.stored, JSON.stringify(r.stats)).toBeGreaterThan(0);
      expect(r.stats.newJobs).toBe(0); // same filter, same jobs: nothing new, and no duplicates
      const job = await db.collection("jobs").findOne({ filterId: new ObjectId(filterA) });
      expect(job!.searchIds.map(String)).toContain(id);
      expect(await db.collection("jobs").countDocuments({})).toBe(r.stats.stored);
    } finally {
      fetchSpy.mockRestore();
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
    }
  });

  it("keeps each filter's jobs separate, clears stale matches on edit, and deletes a filter's matches", async () => {
    const fetchSpy = fakeJobBoards();
    setLlmForTests(null);
    try {
      const { POST } = await routes.filters();
      const b = (await (await POST(req("/api/filters", { method: "POST", json: { name: "Gurugram PM", jobType: "full-time", function: "Product Management", locations: ["Gurugram"], remote: "any", dailyAutoSearch: false } }))).json()).filter;
      const { advanceSearch } = await import("@/lib/pipeline");
      const { POST: start } = await routes.searches();
      const sid = (await (await start(req("/api/searches", { method: "POST", json: { filterId: b.id } }))).json()).searchId;
      const done = await advanceSearch(sid, { budgetMs: 30_000 });
      expect(done.status).toBe("completed");
      expect(done.stats.newJobs).toBeGreaterThan(0);

      const { GET } = await routes.jobs();
      const onlyB = (await (await GET(req(`/api/jobs?filterId=${b.id}`))).json()).jobs as { filterId: string; filterName: string }[];
      expect(onlyB.length).toBe(done.stats.stored);
      expect(onlyB.every((j) => j.filterId === b.id && j.filterName === "Gurugram PM")).toBe(true);
      const onlyA = (await (await GET(req(`/api/jobs?filterId=${filterA}`))).json()).jobs as { filterId: string }[];
      expect(onlyA.every((j) => j.filterId === filterA)).toBe(true);
      expect((await (await GET(req(`/api/jobs?filterId=${b.id}&q=zzz-no-match`))).json()).jobs).toHaveLength(0);

      // bulk shortlist one, then change the criteria: untouched matches go, the shortlisted one stays
      const { PATCH } = await routes.jobs();
      const ids = (onlyB as unknown as { id: string }[]).map((j) => j.id);
      expect((await (await PATCH(req("/api/jobs", { method: "PATCH", json: { jobIds: [ids[0]], status: "shortlisted" } }))).json()).updated).toBe(1);
      const { PUT, DELETE } = await routes.filter();
      const ctx = { params: Promise.resolve({ id: b.id }) };
      const renamed = await (await PUT(req(`/api/filters/${b.id}`, { method: "PUT", json: { ...b, name: "Gurugram PM 2" } }), ctx)).json();
      expect(renamed).toMatchObject({ criteriaChanged: false, cleared: 0 });
      const edited = await (await PUT(req(`/api/filters/${b.id}`, { method: "PUT", json: { ...b, name: "Gurugram PM 2", seniority: "mid" } }), { params: Promise.resolve({ id: b.id }) })).json();
      expect(edited).toMatchObject({ criteriaChanged: true, cleared: ids.length - 1 });
      expect((await (await GET(req(`/api/jobs?filterId=${b.id}`))).json()).jobs).toHaveLength(1);

      const { POST: clear } = await routes.filterClear();
      expect(await (await clear(req(`/api/filters/${b.id}/clear`, { method: "POST" }), { params: Promise.resolve({ id: b.id }) })).json()).toEqual({ cleared: 0 });

      const { getDb } = await import("@/lib/db");
      expect((await DELETE(req(`/api/filters/${b.id}`, { method: "DELETE" }), { params: Promise.resolve({ id: b.id }) })).status).toBe(200);
      expect(await (await getDb()).collection("jobs").countDocuments({ filterId: new (await import("mongodb")).ObjectId(b.id) })).toBe(0);
      expect(await (await getDb()).collection("searches").countDocuments({ _id: new (await import("mongodb")).ObjectId(sid) })).toBe(0);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("searches the filter's target companies, groups jobs by run with pages, and drops jobs that break the filter", async () => {
    const { getDb } = await import("@/lib/db");
    const { ObjectId } = await import("mongodb");
    const db = await getDb();
    const owner = (await db.collection("resumes").findOne({}))!.userId as InstanceType<typeof ObjectId>;
    // A leftover from older matching rules: remote, but US only. It must not survive the next run.
    await db.collection("jobs").insertOne({ userId: owner, filterId: new ObjectId(filterA), fingerprint: "stale-us", title: "Product Manager", company: "Old Co", location: "Remote - United States", remote: "remote", description: "", status: "new", score: 99, url: "https://x", createdAt: new Date() });
    const amazonJobs = Array.from({ length: 12 }, (_, i) => ({ id_icims: String(3000 + i), title: `Product Manager, Amazon Pay Team ${i + 10}`, normalized_location: "Gurugram, Haryana, IND", job_path: `/en/jobs/${3000 + i}/pm`, posted_date: "December 1, 2026", description: "SQL roadmap" }));
    amazonJobs.push({ id_icims: "4000", title: "Product Manager, Ads", normalized_location: "Seattle, Washington, USA", job_path: "/en/jobs/4000/pm", posted_date: "December 1, 2026", description: "" });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("https://www.amazon.jobs/en/search.json")) return Response.json({ hits: amazonJobs.length, jobs: amazonJobs });
      return new Response("nope", { status: 404 });
    });
    setLlmForTests(null);
    try {
      await db.collection("filters").updateOne({ _id: new ObjectId(filterA) }, { $set: { targetCompanies: ["Amazon"] } });
      const { createSearch } = await import("@/lib/repo");
      const { advanceSearch } = await import("@/lib/pipeline");
      const id = await createSearch(owner.toHexString(), filterA);
      const r = await advanceSearch(id, { budgetMs: 30_000 });
      expect(r.status).toBe("completed");
      expect(r.targets).toEqual([{ name: "Amazon", via: "its careers site", found: true }]);
      expect(r.stats.removedStale).toBeGreaterThanOrEqual(1);
      expect(await db.collection("jobs").findOne({ fingerprint: "stale-us" })).toBeNull();
      const amazon = await db.collection("jobs").find({ filterId: new ObjectId(filterA), company: "Amazon" }).toArray();
      expect(amazon.length).toBe(12); // the Seattle role is left out
      expect(amazon.every((j) => j.matchReasons.includes("Target company"))).toBe(true);

      const { GET: runsGet } = await routes.jobRuns();
      const grouped = await (await runsGet(req(`/api/jobs/runs?filterId=${filterA}&status=new`))).json();
      expect(grouped.runs[0]).toMatchObject({ id, count: 12 });
      const { GET } = await routes.jobs();
      const p1 = await (await GET(req(`/api/jobs?filterId=${filterA}&status=new&run=${id}&page=1&pageSize=5`))).json();
      const p3 = await (await GET(req(`/api/jobs?filterId=${filterA}&status=new&run=${id}&page=3&pageSize=5`))).json();
      expect(p1.total).toBe(12);
      expect(p1.jobs).toHaveLength(5);
      expect(p3.jobs).toHaveLength(2);
      expect(p1.counts.new).toBeGreaterThanOrEqual(12);
    } finally {
      fetchSpy.mockRestore();
      await db.collection("filters").updateOne({ _id: new ObjectId(filterA) }, { $set: { targetCompanies: [] } });
    }
  });

  it("protects the cron route with CRON_SECRET", async () => {
    const { GET } = await routes.cron();
    process.env.CRON_SECRET = "cron-secret-0123456789abcdef";
    resetEnvCache();
    try {
      expect((await GET(new Request(APP + "/api/cron/advance"))).status).toBe(401);
      expect((await GET(new Request(APP + "/api/cron/advance", { headers: { authorization: "Bearer wrong-secret-0123456789" } }))).status).toBe(401);
      const ok = await GET(new Request(APP + "/api/cron/advance", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
      expect(ok.status).toBe(200);
      expect(await ok.json()).toMatchObject({ advanced: 0, started: 0 });

      // Daily auto-search: starts for opted-in users with no search in the last 20 hours, then runs it.
      const { getDb } = await import("@/lib/db");
      const db = await getDb();
      await db.collection("searches").updateMany({}, { $set: { createdAt: new Date(Date.now() - 2 * 86400000) } });
      await db.collection("filters").updateMany({}, { $set: { lastRunAt: new Date(Date.now() - 2 * 86400000) } });
      const fetchSpy = fakeJobBoards();
      setLlmForTests(null);
      try {
        const auth = { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } };
        const daily = await (await GET(new Request(APP + "/api/cron/advance?start=1", auth))).json();
        expect(daily.started).toBe(1);
        expect(daily.pending).toBe(0);
        expect(await db.collection("searches").countDocuments({ trigger: "daily", status: "completed" })).toBe(1);
        // not started twice the same day
        expect((await (await GET(new Request(APP + "/api/cron/advance?start=1", auth))).json()).started).toBe(0);
        // opting out stops it
        await db.collection("searches").updateMany({}, { $set: { createdAt: new Date(Date.now() - 2 * 86400000) } });
        await db.collection("filters").updateMany({}, { $set: { lastRunAt: new Date(Date.now() - 2 * 86400000) } });
        await db.collection("filters").updateMany({}, { $set: { dailyAutoSearch: false } });
        expect((await (await GET(new Request(APP + "/api/cron/advance?start=1", auth))).json()).started).toBe(0);
        await db.collection("filters").updateMany({}, { $unset: { dailyAutoSearch: "" } });
      } finally {
        fetchSpy.mockRestore();
      }
    } finally {
      delete process.env.CRON_SECRET;
      resetEnvCache();
    }
  });

  it("enforces the per-user daily approval cap", async () => {
    const { POST } = await routes.approve();
    const over = await POST(req("/api/applications/approve", { method: "POST", json: { jobIds: jobIds.slice(0, 4) } }));
    expect(over.status).toBe(429);
    const ok = await POST(req("/api/applications/approve", { method: "POST", json: { jobIds: jobIds.slice(0, 2) } }));
    expect(await ok.json()).toMatchObject({ approved: 2, remainingToday: 1 });
    const { PATCH } = await routes.job();
    const bypass = await PATCH(req(`/api/jobs/${jobIds[3]}`, { method: "PATCH", json: { status: "approved" } }), { params: Promise.resolve({ id: jobIds[3]! }) });
    expect(bypass.status).toBe(400);
  });

  it("has no approval limit when DAILY_APPROVAL_CAP is 0", async () => {
    process.env.DAILY_APPROVAL_CAP = "0";
    resetEnvCache();
    try {
      const { POST } = await routes.approve();
      const r = await POST(req("/api/applications/approve", { method: "POST", json: { jobIds: jobIds.slice(2) } }));
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ remainingToday: null });
    } finally {
      process.env.DAILY_APPROVAL_CAP = "3";
      resetEnvCache();
    }
  });

  it("pairs the extension with a token and serves the apply queue, pack and tailored PDF", async () => {
    const { PUT } = await routes.applicant();
    expect((await PUT(req("/api/applicant-profile", { method: "PUT", json: { phone: "+91 98100 00000", linkedin: "javascript:x" } }))).status).toBe(400);
    expect((await PUT(req("/api/applicant-profile", { method: "PUT", json: { phone: "+91 98100 00000", linkedin: "https://linkedin.com/in/varun", city: "New Delhi" } }))).status).toBe(200);

    const tok = await routes.extToken();
    expect((await tok.POST(req("/api/extension/token", { method: "POST", origin: "https://evil.example" }))).status).toBe(403);
    const token = (await (await tok.POST(req("/api/extension/token", { method: "POST" }))).json()).token as string;
    expect(token).toMatch(/^jpx_/);
    const { getDb } = await import("@/lib/db");
    const stored = await (await getDb()).collection("ext_tokens").findOne({});
    expect(JSON.stringify(stored)).not.toContain(token); // only the hash is stored

    const ext = (path: string, t = token, init: RequestInit = {}) => new Request(APP + path, { ...init, headers: { authorization: `Bearer ${t}` } });
    const { GET: queue } = await routes.extQueue();
    expect((await queue(ext("/api/ext/queue", "jpx_" + "x".repeat(43)))).status).toBe(401);
    expect((await queue(new Request(APP + "/api/ext/queue"))).status).toBe(401);
    const q = (await (await queue(ext("/api/ext/queue"))).json()).jobs as { id: string; applyUrl: string }[];
    expect(q.length).toBeGreaterThan(0); // the jobs approved above

    const { GET: pack } = await routes.extPack();
    const p = await (await pack(ext(`/api/ext/jobs/${q[0]!.id}/pack`), { params: Promise.resolve({ id: q[0]!.id }) })).json();
    expect(p.applicant).toMatchObject({ email: "varun@example.com", phone: "+91 98100 00000", city: "New Delhi" });
    expect(Buffer.from(p.resume.base64, "base64").subarray(0, 5).toString()).toBe("%PDF-");

    const { POST: applied } = await routes.extApplied();
    expect((await applied(ext(`/api/ext/jobs/${q[0]!.id}/applied`, token, { method: "POST" }), { params: Promise.resolve({ id: q[0]!.id }) })).status).toBe(200);
    expect(((await (await queue(ext("/api/ext/queue"))).json()).jobs as { id: string }[]).some((j) => j.id === q[0]!.id)).toBe(false);

    const { GET: pdf } = await routes.jobResume();
    const r = await pdf(req(`/api/jobs/${q[0]!.id}/resume`), { params: Promise.resolve({ id: q[0]!.id }) });
    expect(r.headers.get("content-type")).toBe("application/pdf");

    // a new token revokes the old one
    await tok.POST(req("/api/extension/token", { method: "POST" }));
    expect((await queue(ext("/api/ext/queue"))).status).toBe(401);
  });

  it("exports jobs to Excel", async () => {
    const { GET } = await routes.exportX();
    const r = await GET(req(`/api/jobs/export?filterId=${filterA}`));
    expect(r.headers.get("content-type")).toContain("spreadsheetml");
    expect((await r.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });

  it("prevents one user from reading another user's jobs (IDOR)", async () => {
    await signIn("other@example.com");
    const { GET } = await routes.job();
    const r = await GET(req(`/api/jobs/${jobIds[0]}`), { params: Promise.resolve({ id: jobIds[0]! }) });
    expect(r.status).toBe(404);
    const { GET: list } = await routes.jobs();
    expect((await (await list(req("/api/jobs"))).json()).jobs).toHaveLength(0);
    expect((await (await list(req(`/api/jobs?filterId=${filterA}`))).json()).jobs).toHaveLength(0);
    const { GET: getFilter, DELETE: delFilter } = await routes.filter();
    expect((await getFilter(req(`/api/filters/${filterA}`), { params: Promise.resolve({ id: filterA }) })).status).toBe(404);
    expect((await delFilter(req(`/api/filters/${filterA}`, { method: "DELETE" }), { params: Promise.resolve({ id: filterA }) })).status).toBe(404);
    const { PATCH: bulk } = await routes.jobs();
    expect((await (await bulk(req("/api/jobs", { method: "PATCH", json: { jobIds: [jobIds[0]], status: "dismissed" } }))).json()).updated).toBe(0);
    const { GET: pack } = await routes.extPack();
    const otherToken = (await (await (await routes.extToken()).POST(req("/api/extension/token", { method: "POST" }))).json()).token;
    const leak = await pack(new Request(APP + `/api/ext/jobs/${jobIds[0]}/pack`, { headers: { authorization: `Bearer ${otherToken}` } }), { params: Promise.resolve({ id: jobIds[0]! }) });
    expect(leak.status).toBe(404);
  });

  it("moves a pre-filter account's preferences and jobs into a filter named My search", async () => {
    await signIn("legacy@example.com", "uid-legacy");
    const { getDb } = await import("@/lib/db");
    const { blindIndex, encryptString } = await import("@/lib/crypto");
    const db = await getDb();
    const user = await db.collection("users").findOne({ uidIndex: blindIndex("google:uid-legacy") });
    const { ObjectId } = await import("mongodb");
    const oldSearch = new ObjectId();
    await db.collection("preferences").insertOne({ userId: user!._id, jobType: "full-time", function: "Product Management", seniority: "associate", locations: ["Noida"], remote: "any", industries: [], targetCompanies: [], excludeKeywords: [], briefEnc: encryptString("old brief") });
    await db.collection("searches").insertOne({ _id: oldSearch, userId: user!._id, status: "completed", stats: { stored: 1 }, createdAt: new Date() });
    await db.collection("jobs").insertOne({ userId: user!._id, fingerprint: "legacy-fp", searchId: oldSearch, title: "APM", company: "Old Co", status: "approved", score: 70, url: "https://x", createdAt: new Date() });
    const { GET } = await routes.filters();
    const filters = (await (await GET()).json()).filters;
    expect(filters).toHaveLength(1);
    expect(filters[0]).toMatchObject({ name: "My search", locations: ["Noida"], brief: "old brief", lastSearchId: oldSearch.toHexString() });
    const job = await db.collection("jobs").findOne({ fingerprint: "legacy-fp" });
    expect(String(job!.filterId)).toBe(filters[0].id);
    expect(job!.searchIds.map(String)).toEqual([oldSearch.toHexString()]);
    expect(await db.collection("preferences").countDocuments({ userId: user!._id })).toBe(0);
    expect((await (await GET()).json()).filters).toHaveLength(1); // runs once
  });

  it("logout revokes the session server-side", async () => {
    cookieJar.set(SESSION_COOKIE, userA);
    const stolen = userA;
    const { POST } = await routes.logout();
    await POST(req("/api/auth/logout", { method: "POST" }));
    cookieJar.set(SESSION_COOKIE, stolen);
    const { GET } = await routes.me();
    expect((await GET()).status).toBe(401);
  });

  it("deletes the account and all its data", async () => {
    await signIn("delete-me@example.com", "uid-delete");
    const { DELETE } = await routes.me();
    expect((await DELETE(req("/api/me", { method: "DELETE" }))).status).toBe(200);
    const { getDb } = await import("@/lib/db");
    const { blindIndex } = await import("@/lib/crypto");
    expect(await (await getDb()).collection("users").findOne({ uidIndex: blindIndex("google:uid-delete") })).toBeNull();
  });
});
