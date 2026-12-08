import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { env } from "./env";
import { HttpError } from "./http";

// Google's public keys for Firebase Auth ID tokens. Verifying with these needs no service account (free, Spark plan).
const JWKS_URL = new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksOverride: Parameters<typeof jwtVerify>[1] | null = null;

/** Test hook: verify against a local key set instead of Google's. */
export function setFirebaseKeysForTests(keys: Parameters<typeof jwtVerify>[1] | null) {
  jwksOverride = keys;
}

export interface GoogleIdentity {
  uid: string;
  email: string;
  name: string;
}

const MAX_AUTH_AGE_SEC = 10 * 60;

/** Verifies a Firebase ID token and requires that the user signed in with Google within the last 10 minutes. */
export async function verifyFirebaseIdToken(idToken: string, nowSec = Math.floor(Date.now() / 1000)): Promise<GoogleIdentity> {
  const projectId = env().FIREBASE_PROJECT_ID;
  if (!projectId) throw new HttpError(503, "Google sign-in is not configured yet");
  let payload: JWTPayload;
  try {
    jwks ??= createRemoteJWKSet(JWKS_URL, { cacheMaxAge: 6 * 3600_000 });
    ({ payload } = await jwtVerify(idToken, (jwksOverride ?? jwks) as never, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
      currentDate: new Date(nowSec * 1000),
    }));
  } catch {
    throw new HttpError(401, "Google sign-in could not be verified. Please try again.");
  }
  const firebase = payload.firebase as { sign_in_provider?: string } | undefined;
  if (firebase?.sign_in_provider !== "google.com") throw new HttpError(401, "Only Google sign-in is supported");
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) throw new HttpError(401, "Invalid account");
  if (payload.email_verified !== true || typeof payload.email !== "string") throw new HttpError(401, "Your Google email is not verified");
  const authTime = Number(payload.auth_time ?? 0);
  if (!authTime || nowSec - authTime > MAX_AUTH_AGE_SEC) throw new HttpError(401, "Sign-in expired. Please sign in again.");
  return { uid: payload.sub, email: payload.email.toLowerCase(), name: typeof payload.name === "string" ? payload.name.slice(0, 80) : payload.email.split("@")[0]! };
}
