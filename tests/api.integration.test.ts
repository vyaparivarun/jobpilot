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
import { signBody, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "@/lib/n8n";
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
  prefs: () => import("@/app/api/preferences/route"),
  searches: () => import("@/app/api/searches/route"),
  jobs: () => import("@/app/api/jobs/route"),
  job: () => import("@/app/api/jobs/[id]/route"),
  exportX: () => import("@/app/api/jobs/export/route"),
  approve: () => import("@/app/api/applications/approve/route"),
  webhook: () => import("@/app/api/webhooks/n8n/route"),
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

function signedCallback(payload: unknown, ts = Math.floor(Date.now() / 1000)) {
  const raw = JSON.stringify(payload);
  const headers = { [TIMESTAMP_HEADER]: String(ts), [SIGNATURE_HEADER]: signBody(process.env.N8N_CALLBACK_SECRET!, String(ts), raw) };
  return req("/api/webhooks/n8n", { method: "POST", body: raw, headers, origin: null });
}

describe.skipIf(!mongoUri)("API end-to-end", () => {
  let searchId = "";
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

  it("refuses to search before resume and preferences exist", async () => {
    const { POST } = await routes.searches();
    const r = await POST(req("/api/searches", { method: "POST" }));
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

  it("saves preferences with validation", async () => {
    const { PUT } = await routes.prefs();
    const bad = await PUT(req("/api/preferences", { method: "PUT", json: { jobType: "full-time", function: "", locations: [], remote: "any" } }));
    expect(bad.status).toBe(400);
    const ok = await PUT(req("/api/preferences", { method: "PUT", json: { jobType: "full-time", function: "Product Management", locations: ["Delhi"], remote: "any", brief: "APM in fintech" } }));
    expect(ok.status).toBe(200);
  });

  it("starts a search by calling n8n with a signed payload and no email", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const { POST } = await routes.searches();
    const r = await POST(req("/api/searches", { method: "POST" }));
    expect(r.status).toBe(202);
    searchId = (await r.json()).searchId;
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toBe(process.env.N8N_WEBHOOK_URL);
    const sent = String((init as RequestInit).body);
    expect(sent).not.toContain("varun@example.com");
    expect(JSON.parse(sent).resume.lines.length).toBeGreaterThan(3);
    expect((init as RequestInit).headers).toMatchObject({ Authorization: `Bearer ${process.env.N8N_WEBHOOK_TOKEN}` });
    // a second concurrent search is refused
    expect((await POST(req("/api/searches", { method: "POST" }))).status).toBe(409);
    fetchSpy.mockRestore();
  });

  it("rejects unsigned, stale, and replayed callbacks", async () => {
    const { POST } = await routes.webhook();
    const payload = { searchId, status: "running", jobs: [] };
    const unsigned = req("/api/webhooks/n8n", { method: "POST", json: payload, origin: null });
    expect((await POST(unsigned)).status).toBe(401);
    expect((await POST(signedCallback(payload, Math.floor(Date.now() / 1000) - 3600))).status).toBe(401);
    const good = signedCallback(payload);
    const again = good.clone();
    expect((await POST(good)).status).toBe(200);
    expect((await POST(again)).status).toBe(409);
  });

  it("stores matched jobs and independently fact-checks tailored bullets", async () => {
    const { POST } = await routes.webhook();
    const mk = (i: number, extra = {}) => ({
      source: "greenhouse", sourceId: String(i), title: `Associate Product Manager ${i}`, company: `Co${i}`, location: "Gurugram",
      remote: "hybrid", url: `https://boards.greenhouse.io/co/jobs/${i}`, description: "Own roadmap", score: 90 - i, matchReasons: ["Title matches"], ...extra,
    });
    const jobs = [
      mk(1, { tailored: { summary: "PM with seller platform experience", bullets: [{ text: "Spearheaded seller onboarding portal launch for 12,000 sellers, reducing onboarding time by 35%", sourceLines: [2] }], coverNote: "" } }),
      mk(2, { tailored: { summary: "", bullets: [{ text: "Grew GMV by 300% at Google", sourceLines: [4] }], coverNote: "" } }),
      mk(3), mk(4), mk(5),
    ];
    const r = await POST(signedCallback({ searchId, status: "completed", stats: { fetched: 400 }, jobs }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ stored: 5, flagged: 1 });
    // finalised searches can't be overwritten
    expect((await POST(signedCallback({ searchId, status: "completed", jobs }))).status).toBe(409);

    const { GET } = await routes.jobs();
    const list = (await (await GET(req("/api/jobs?status=new"))).json()).jobs;
    expect(list).toHaveLength(5);
    expect(list[0].score).toBeGreaterThanOrEqual(list[1].score);
    jobIds = list.map((j: { id: string }) => j.id);
    const flagged = list.find((j: { title: string }) => j.title.endsWith(" 2"));
    expect(flagged.tailoredFlags).toBeGreaterThan(0);

    const { GET: detail } = await routes.job();
    const d = (await (await detail(req(`/api/jobs/${list[0].id}`), { params: Promise.resolve({ id: list[0].id }) })).json()).job;
    expect(d.tailored.bullets[0].original).toBe(SAMPLE_RESUME_LINES[2]);
    expect(d.tailored.bullets[0].diff.some((p: { added?: boolean }) => p.added)).toBe(true);
    expect(d.tailored.serverFactCheck).toEqual([]);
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

  it("exports jobs to Excel", async () => {
    const { GET } = await routes.exportX();
    const r = await GET();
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
