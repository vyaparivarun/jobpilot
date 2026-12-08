import { requireSession } from "@/lib/auth";
import { assertSameOrigin, handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { createExtensionToken, extensionStatus, revokeExtensionToken } from "@/lib/extension";

export const runtime = "nodejs";

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  return json(await extensionStatus(s.userId));
});

/** Creates a new pairing token (shown once) and revokes any previous one. */
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("upload", s.userId);
  return json({ token: await createExtensionToken(s.userId) }, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await revokeExtensionToken(s.userId);
  return json({ ok: true });
});
