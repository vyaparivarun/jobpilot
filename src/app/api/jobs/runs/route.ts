import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { jobRuns } from "@/lib/repo";
import { handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

const q = z.object({
  filterId: z.string().regex(/^[a-f0-9]{24}$/),
  status: z.enum(["new", "shortlisted", "approved", "applied", "rejected", "dismissed"]).default("new"),
});

/** The runs of a filter that hold jobs in a status, newest first: the Jobs page shows one section per run. */
export const GET = handler(async (req: Request) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { filterId, status } = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  return json(await jobRuns(s.userId, filterId, status));
});
