import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { ObjectId } from "mongodb";
import { env } from "./env";
import { getDb } from "./db";
import { HttpError } from "./http";

export const SESSION_COOKIE = "jp_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 7;
const BCRYPT_COST = 12;

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, BCRYPT_COST);
}
export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

// Used to keep login timing constant when the email does not exist.
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(pw: string) {
  dummyHash ??= bcrypt.hash("jobpilot-timing-equaliser", BCRYPT_COST);
  await bcrypt.compare(pw, await dummyHash).catch(() => false);
}

function secret() {
  return Buffer.from(env().SESSION_SECRET, "base64");
}

export interface Session {
  userId: string;
  sessionVersion: number;
}

export async function createSessionToken(s: Session): Promise<string> {
  return new SignJWT({ sv: s.sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(s.userId)
    .setIssuedAt()
    .setIssuer("jobpilot")
    .setAudience("jobpilot-web")
    .setExpirationTime(`${SESSION_TTL_SEC}s`)
    .sign(secret());
}

export async function verifySessionToken(token: string): Promise<Session | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { issuer: "jobpilot", audience: "jobpilot-web", algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) return null;
    return { userId: payload.sub, sessionVersion: Number(payload.sv ?? 0) };
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env().NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SEC,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * Returns the session if the cookie is valid AND matches the user's current sessionVersion
 * (bumping sessionVersion revokes every outstanding session, e.g. on logout-everywhere or account deletion).
 */
export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await verifySessionToken(token);
  if (!s) return null;
  const db = await getDb();
  const user = await db.collection("users").findOne({ _id: new ObjectId(s.userId) }, { projection: { sessionVersion: 1 } });
  if (!user || (user.sessionVersion ?? 0) !== s.sessionVersion) return null;
  return s;
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new HttpError(401, "Please sign in");
  return s;
}
