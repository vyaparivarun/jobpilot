import { requireSession } from "@/lib/auth";
import { savePreferences } from "@/lib/repo";
import { assertSameOrigin, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { preferencesSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const PUT = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const prefs = preferencesSchema.parse(await readJson(req));
  await savePreferences(s.userId, prefs);
  return json({ ok: true, preferences: prefs });
});
