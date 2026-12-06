import { createUser } from "@/lib/repo";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { assertSameOrigin, clientIp, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { signupSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  await rateLimit("signup", clientIp(req));
  const input = signupSchema.parse(await readJson(req));
  const user = await createUser(input);
  await setSessionCookie(await createSessionToken({ userId: user.id, sessionVersion: user.sessionVersion }));
  return json({ ok: true }, { status: 201 });
});
