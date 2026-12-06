import { applyCallback } from "@/lib/repo";
import { clientIp, handler, HttpError, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { verifyN8nCallback } from "@/lib/n8n";
import { callbackSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_BYTES = 4 * 1024 * 1024;

/** Machine-to-machine callback from n8n. Authenticated by HMAC signature, not cookies. */
export const POST = handler(async (req: Request) => {
  await rateLimit("webhook", clientIp(req));
  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BYTES) throw new HttpError(413, "Payload too large");
  await verifyN8nCallback(raw, req.headers);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Malformed JSON");
  }
  const payload = callbackSchema.parse(body);
  const result = await applyCallback(payload);
  return json({ ok: true, ...result });
});
