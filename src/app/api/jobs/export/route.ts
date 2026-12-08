import { requireSession } from "@/lib/auth";
import { listJobs } from "@/lib/repo";
import { handler } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { jobQuerySchema } from "@/lib/validation";
import { buildJobsWorkbook } from "@/lib/excel";

export const runtime = "nodejs";

export const GET = handler(async (req: Request) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const params = jobQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  const buf = await buildJobsWorkbook(await listJobs(s.userId, { ...params, limit: 1000 }));
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="jobpilot-jobs-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
