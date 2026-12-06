import { clearSessionCookie, getSession } from "@/lib/auth";
import { revokeSessions } from "@/lib/repo";
import { assertSameOrigin, handler, json } from "@/lib/http";

export const runtime = "nodejs";

export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await getSession();
  if (s) await revokeSessions(s.userId); // server-side revocation, not just cookie removal
  await clearSessionCookie();
  return json({ ok: true });
});
