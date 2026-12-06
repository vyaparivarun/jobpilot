import { requireSession } from "@/lib/auth";
import { getResumeFile, saveResume } from "@/lib/repo";
import { assertSameOrigin, handler, HttpError, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { extractPdfText, MAX_RESUME_BYTES, toFactLines, validateResumeFile } from "@/lib/upload";

export const runtime = "nodejs";
export const maxDuration = 30;

export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("upload", s.userId);
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_RESUME_BYTES + 64 * 1024) throw new HttpError(413, "Resume must be 5 MB or smaller");
  const form = await req.formData();
  const { bytes, fileName } = await validateResumeFile(form.get("resume") as File | null);
  const text = await extractPdfText(bytes);
  const lines = toFactLines(text);
  await saveResume(s.userId, { fileName, bytes, text, lines });
  return json({ ok: true, fileName, lineCount: lines.length, lines }, { status: 201 });
});

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const f = await getResumeFile(s.userId);
  if (!f) throw new HttpError(404, "No resume uploaded");
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${f.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
