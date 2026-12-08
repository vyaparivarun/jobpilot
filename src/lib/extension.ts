/**
 * Pairing for the JobPilot Chrome extension. The user creates a token in the dashboard and pastes it into
 * the extension once. Only a SHA-256 hash is stored; creating a new token revokes the old one.
 */
import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import { decryptString, encryptString, sha256 } from "./crypto";
import { HttpError } from "./http";
import { audit } from "./repo";
import { applicantProfileSchema, type ApplicantProfile } from "./validation";

const PREFIX = "jpx_";

export async function createExtensionToken(userId: string) {
  const db = await getDb();
  const token = PREFIX + randomBytes(32).toString("base64url");
  const uid = new ObjectId(userId);
  await db.collection("ext_tokens").updateOne(
    { userId: uid },
    { $set: { userId: uid, tokenHash: sha256(token), createdAt: new Date() }, $unset: { lastUsedAt: "" } },
    { upsert: true },
  );
  await audit(db, uid, "extension.token.create");
  return token;
}

export async function revokeExtensionToken(userId: string) {
  const db = await getDb();
  await db.collection("ext_tokens").deleteMany({ userId: new ObjectId(userId) });
}

export async function extensionStatus(userId: string) {
  const db = await getDb();
  const t = await db.collection("ext_tokens").findOne({ userId: new ObjectId(userId) }, { projection: { createdAt: 1, lastUsedAt: 1 } });
  return t ? { connected: true, createdAt: t.createdAt as Date, lastUsedAt: (t.lastUsedAt ?? null) as Date | null } : { connected: false };
}

/** Authenticates an extension request by its Bearer token. Returns the user id. */
export async function requireExtensionUser(req: Request): Promise<string> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token.startsWith(PREFIX) || token.length < 40 || token.length > 100) throw new HttpError(401, "Connect the extension from your JobPilot dashboard");
  const db = await getDb();
  const t = await db.collection("ext_tokens").findOneAndUpdate({ tokenHash: sha256(token) }, { $set: { lastUsedAt: new Date() } });
  if (!t) throw new HttpError(401, "This extension token was revoked. Create a new one in your dashboard.");
  return (t.userId as ObjectId).toHexString();
}

export async function getApplicantProfile(userId: string): Promise<ApplicantProfile> {
  const db = await getDb();
  const r = await db.collection("applicant_profiles").findOne({ userId: new ObjectId(userId) });
  return applicantProfileSchema.parse(r?.dataEnc ? JSON.parse(decryptString(r.dataEnc)) : {});
}

export async function saveApplicantProfile(userId: string, p: ApplicantProfile) {
  const db = await getDb();
  const uid = new ObjectId(userId);
  await db.collection("applicant_profiles").updateOne({ userId: uid }, { $set: { userId: uid, dataEnc: encryptString(JSON.stringify(p)), updatedAt: new Date() } }, { upsert: true });
}
