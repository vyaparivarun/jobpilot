import { ObjectId } from "mongodb";
import { getDb } from "./db";
import { HttpError } from "./http";
import { getJobDetail, getProfile, getResumeLines } from "./repo";
import { getApplicantProfile } from "./extension";
import { buildResumePdf } from "./resumePdf";

function safeFilePart(s: string) {
  return s.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "Resume";
}

/** The tailored resume PDF for one of the user's jobs (falls back to all resume lines when not tailored). */
export async function tailoredResumePdf(userId: string, jobId: string) {
  const [job, me, profile, lines] = await Promise.all([getJobDetail(userId, jobId), getProfile(userId), getApplicantProfile(userId), getResumeLines(userId)]);
  if (!lines?.length) throw new HttpError(400, "Upload your resume first");
  // Bullets the server fact check flagged are left out of the PDF; the user can still see them in the app.
  const bullets = (job.tailored?.bullets ?? []).filter((b) => !b.flagged).map((b) => ({ text: b.text, sourceLines: b.sourceLines }));
  const bytes = await buildResumePdf({
    name: me.name,
    contact: [me.email, profile.phone, [profile.city, profile.country].filter(Boolean).join(", "), profile.linkedin, profile.github, profile.portfolio].filter(Boolean),
    summary: job.tailored?.summary,
    tailoredBullets: bullets,
    lines,
  });
  return { bytes, fileName: `${safeFilePart(me.name)}_${safeFilePart(job.company)}.pdf`, job, me, profile };
}

/** Everything the extension needs to fill one application form. */
export async function applyPack(userId: string, jobId: string) {
  const { bytes, fileName, job, me, profile } = await tailoredResumePdf(userId, jobId);
  const [firstName, ...rest] = me.name.trim().split(/\s+/);
  return {
    job: { id: job.id, title: job.title, company: job.company, applyUrl: job.applyUrl, url: job.url, status: job.status },
    applicant: { name: me.name, firstName: firstName ?? "", lastName: rest.join(" "), email: me.email, ...profile },
    coverNote: job.tailored?.coverNote ?? "",
    summary: job.tailored?.summary ?? "",
    tailored: Boolean(job.tailored),
    resume: { fileName, mimeType: "application/pdf", base64: Buffer.from(bytes).toString("base64") },
  };
}

/** Approved jobs waiting to be applied to. */
export async function applyQueue(userId: string) {
  const db = await getDb();
  const rows = await db
    .collection("jobs")
    .find({ userId: new ObjectId(userId), status: "approved" }, { projection: { title: 1, company: 1, url: 1, applyUrl: 1, score: 1, source: 1, hasTailored: 1 } })
    .sort({ score: -1 })
    .limit(500)
    .toArray();
  return rows.map((r) => ({ id: r._id.toHexString(), title: r.title, company: r.company, url: r.url, applyUrl: r.applyUrl ?? r.url, score: r.score, source: r.source, tailored: Boolean(r.hasTailored) }));
}
