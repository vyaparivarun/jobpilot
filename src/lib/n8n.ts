import { env } from "./env";
import { getDb } from "./db";
import { hmacSha256Hex, safeEqual } from "./crypto";
import { HttpError } from "./http";
import type { Preferences } from "./validation";

export const SIGNATURE_HEADER = "x-jobpilot-signature";
export const TIMESTAMP_HEADER = "x-jobpilot-timestamp";
const MAX_SKEW_SEC = 300;

export interface SearchTriggerPayload {
  searchId: string;
  userRef: string; // opaque hashed user reference, never the email
  preferences: Preferences;
  resume: { lines: string[] };
  callbackUrl: string;
  limits: { maxJobs: number; maxTailored: number };
}

export function signBody(secret: string, timestamp: string, body: string) {
  return hmacSha256Hex(secret, `${timestamp}.${body}`);
}

/** Fire-and-forget trigger of the n8n workflow. n8n replies 200 immediately and calls back when done. */
export async function triggerN8nSearch(payload: SearchTriggerPayload): Promise<void> {
  const { N8N_WEBHOOK_URL, N8N_WEBHOOK_TOKEN, N8N_CALLBACK_SECRET } = env();
  if (!N8N_WEBHOOK_URL || !N8N_WEBHOOK_TOKEN) throw new HttpError(503, "Job search engine is not configured yet");
  const body = JSON.stringify(payload);
  const ts = String(Math.floor(Date.now() / 1000));
  const res = await fetch(N8N_WEBHOOK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${N8N_WEBHOOK_TOKEN}`,
      [TIMESTAMP_HEADER]: ts,
      [SIGNATURE_HEADER]: signBody(N8N_CALLBACK_SECRET, ts, body),
    },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new HttpError(502, `Job search engine rejected the request (${res.status})`);
}

/**
 * Verifies an n8n callback: HMAC-SHA256 over `${timestamp}.${rawBody}`, 5-minute window, single use.
 * Returns nothing on success; throws 401 otherwise.
 */
export async function verifyN8nCallback(rawBody: string, headers: Headers, now = Date.now()): Promise<void> {
  const ts = headers.get(TIMESTAMP_HEADER) ?? "";
  const sig = (headers.get(SIGNATURE_HEADER) ?? "").toLowerCase();
  if (!/^\d{9,11}$/.test(ts) || !/^[a-f0-9]{64}$/.test(sig)) throw new HttpError(401, "Unsigned request");
  if (Math.abs(now / 1000 - Number(ts)) > MAX_SKEW_SEC) throw new HttpError(401, "Stale request");
  const expected = signBody(env().N8N_CALLBACK_SECRET, ts, rawBody);
  if (!safeEqual(expected, sig)) throw new HttpError(401, "Bad signature");
  const db = await getDb();
  try {
    await db.collection<{ _id: string; expiresAt: Date }>("webhook_nonces").insertOne({ _id: sig, expiresAt: new Date(now + 2 * MAX_SKEW_SEC * 1000) });
  } catch (e: unknown) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, "Replay detected");
    throw e;
  }
}
