import { burnPasswordCheck, createSessionToken, setSessionCookie, verifyPassword } from "@/lib/auth";
import { findUserForLogin } from "@/lib/repo";
import { assertSameOrigin, clientIp, handler, HttpError, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { loginSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const input = loginSchema.parse(await readJson(req));
  // Limit per IP and per account to slow credential stuffing without enabling trivial lockout of others.
  await rateLimit("login", clientIp(req));
  await rateLimit("login", `acct:${input.email}`);
  const user = await findUserForLogin(input.email);
  if (!user) {
    await burnPasswordCheck(input.password);
    throw new HttpError(401, "Email or password is incorrect");
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) throw new HttpError(401, "Email or password is incorrect");
  await setSessionCookie(await createSessionToken({ userId: user.id, sessionVersion: user.sessionVersion }));
  return json({ ok: true });
});
