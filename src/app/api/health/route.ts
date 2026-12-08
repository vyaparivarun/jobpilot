import { getDb } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return json({ ok: true, db: "up" });
  } catch (e) {
    // Report only variable names for config problems, never values.
    const msg = e instanceof Error ? e.message : "";
    const config = msg.startsWith("Invalid environment configuration") ? msg.match(/[A-Z_]{3,}(?=:)/g) ?? [] : undefined;
    return json({ ok: false, db: "down", ...(config ? { misconfigured: config } : {}) }, { status: 503 });
  }
}
