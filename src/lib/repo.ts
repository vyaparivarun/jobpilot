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

// ---------------- preferences ----------------
export async function savePreferences(userId: string, p: Preferences) {
  const db = await getDb();
  const _id = oid(userId);
  const { brief, ...rest } = p;
  await db.collection("preferences").updateOne(
    { userId: _id },
    { $set: { userId: _id, ...rest, briefEnc: encryptString(brief), updatedAt: new Date() } },
    { upsert: true },
  );
}

export async function getPreferences(userId: string): Promise<Preferences | null> {
  const db = await getDb();
  const p = await db.collection("preferences").findOne({ userId: oid(userId) });
  if (!p) return null;
  return {
    jobType: p.jobType,
    function: p.function,
    seniority: p.seniority,
    locations: p.locations,
    remote: p.remote,
    industries: p.industries ?? [],
    targetCompanies: p.targetCompanies ?? [],
    excludeKeywords: p.excludeKeywords ?? [],
    brief: p.briefEnc ? decryptString(p.briefEnc) : "",
    dailyAutoSearch: p.dailyAutoSearch !== false,
  };
}

// ---------------- searches ----------------
const SEARCH_STALE_MS = 6 * 60 * 60_000;

/** Creates a search that the in-app agent pipeline advances step by step (see lib/pipeline.ts). */
export async function createSearch(userId: string, trigger: "user" | "daily" = "user") {
  const db = await getDb();
  const _id = oid(userId);
  const running = await db.collection("searches").findOne({ userId: _id, status: "running", createdAt: { $gt: new Date(Date.now() - SEARCH_STALE_MS) } });
  if (running) throw new HttpError(409, "A search is already running. Results will appear shortly.");
  const now = new Date();
  const r = await db.collection("searches").insertOne({
    userId: _id,
    status: "running",
    stage: "profile",
    state: { cursor: 0, tailorQueue: [], tailorIdx: 0 },
    stats: {},
    errorCount: 0,
    trigger,
    createdAt: now,
    updatedAt: now,
  });
  await audit(db, _id, "search.start", { searchId: r.insertedId, trigger });
  return r.insertedId.toHexString();
}

export async function markSearch(searchId: string, status: string, extra: Record<string, unknown> = {}) {
  const db = await getDb();
  await db.collection("searches").updateOne({ _id: oid(searchId) }, { $set: { status, ...extra, updatedAt: new Date() } });
}

export function searchView(s: Record<string, any>) {
  return {
    id: (s._id as ObjectId).toHexString(),
    status: s.status as string,
    stage: s.stage as string | undefined,
    createdAt: s.createdAt as Date,
    stats: (s.stats ?? {}) as Record<string, number>,
    error: s.error as string | undefined,
    nextRunAt: (s.nextRunAt ?? undefined) as Date | undefined,
  };
}

export async function listSearches(userId: string) {
  const db = await getDb();
  const rows = await db.collection("searches").find({ userId: oid(userId) }, { projection: { state: 0 } }).sort({ createdAt: -1 }).limit(10).toArray();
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

/** Upserts ranked jobs for a user. Keeps the user's status and any earlier tailoring on re-found jobs. */
export async function storeJobs(userId: ObjectId, searchId: ObjectId, jobs: PipelineJob[], lines: string[]) {
  const db = await getDb();
  const fingerprints: string[] = [];
  for (const j of jobs) {
    const doc = buildJobDoc(j, lines);
    const insertOnly: Record<string, unknown> = { userId, fingerprint: doc.fingerprint, status: "new", createdAt: new Date() };
    if (!("hasTailored" in doc.fields)) Object.assign(insertOnly, { hasTailored: false, tailoredFlags: 0 });
    await db.collection("jobs").updateOne(
      { userId, fingerprint: doc.fingerprint },
      { $set: { ...doc.fields, searchId, updatedAt: new Date() }, $setOnInsert: insertOnly },
      { upsert: true },
    );
    fingerprints.push(doc.fingerprint);
  }
  return fingerprints;
}

export async function findJobByFingerprint(userId: ObjectId, fingerprint: string) {
  const db = await getDb();
  return db.collection("jobs").findOne({ userId, fingerprint }, { projection: { title: 1, company: 1, location: 1, description: 1 } });
}

export async function attachTailored(userId: ObjectId, fingerprint: string, t: TailoredInput, lines: string[]) {
  const db = await getDb();
  const sealed = sealTailored(t, lines);
  await db.collection("jobs").updateOne(
    { userId, fingerprint },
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
}

export async function listJobs(userId: string, opts: { status?: string; minScore?: number; limit?: number } = {}): Promise<JobListItem[]> {
  const db = await getDb();
  const q: Record<string, unknown> = { userId: oid(userId) };
  if (opts.status) q.status = opts.status;
  if (opts.minScore) q.score = { $gte: opts.minScore };
  const rows = await db
    .collection("jobs")
    .find(q, { projection: { description: 0, tailoredEnc: 0 } })
    .sort({ score: -1, createdAt: -1 })
    .limit(Math.min(opts.limit ?? 200, 500))
    .toArray();
  return rows.map((r) => ({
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
  }));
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
