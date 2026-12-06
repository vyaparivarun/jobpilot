import { requireSession } from "@/lib/auth";
import { listJobs } from "@/lib/repo";
import { handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { z } from "zod";

export const runtime = "nodejs";

const q = z.object({
  status: z.enum(["new", "shortlisted", "approved", "applied", "rejected", "dismissed"]).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
});

export const GET = handler(async (req: Request) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const params = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  return json({ jobs: await listJobs(s.userId, params) });
});
