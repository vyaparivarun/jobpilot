import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { verifyFirebaseIdToken } from "@/lib/firebaseAuth";
import { upsertGoogleUser } from "@/lib/repo";
import { assertSameOrigin, clientIp, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { z } from "zod";

export const runtime = "nodejs";

const body = z.object({ idToken: z.string().min(100).max(4096) });

/** Exchanges a fresh Firebase (Google) ID token for a JobPilot session cookie. */
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  await rateLimit("login", clientIp(req));
  const { idToken } = body.parse(await readJson(req, 8 * 1024));
  const identity = await verifyFirebaseIdToken(idToken);
  const user = await upsertGoogleUser(identity);
  await setSessionCookie(await createSessionToken({ userId: user.id, sessionVersion: user.sessionVersion }));
  return json({ ok: true, isNew: user.isNew });
});
