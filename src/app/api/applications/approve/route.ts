import { requireSession } from "@/lib/auth";
import { approveJobs } from "@/lib/repo";
import { assertSameOrigin, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { approveSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { jobIds } = approveSchema.parse(await readJson(req));
  return json(await approveJobs(s.userId, jobIds));
});
