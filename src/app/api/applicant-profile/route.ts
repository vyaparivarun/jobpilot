import { requireSession } from "@/lib/auth";
import { assertSameOrigin, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { getApplicantProfile, saveApplicantProfile } from "@/lib/extension";
import { applicantProfileSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  return json({ profile: await getApplicantProfile(s.userId) });
});

export const PUT = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const p = applicantProfileSchema.parse(await readJson(req, 8_000));
  await saveApplicantProfile(s.userId, p);
  return json({ ok: true, profile: p });
});
