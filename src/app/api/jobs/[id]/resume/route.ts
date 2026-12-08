import { requireSession } from "@/lib/auth";
import { handler } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { tailoredResumePdf } from "@/lib/applyPack";

export const runtime = "nodejs";

/** Download the tailored resume PDF for one job. */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { id } = await ctx.params;
  const { bytes, fileName } = await tailoredResumePdf(s.userId, id);
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
});
