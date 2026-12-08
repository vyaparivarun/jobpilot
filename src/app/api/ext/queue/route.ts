import { handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { requireExtensionUser } from "@/lib/extension";
import { applyQueue } from "@/lib/applyPack";

export const runtime = "nodejs";

/** Extension: the user's approved jobs, best first. Bearer-token auth (no cookies, so no CSRF surface). */
export const GET = handler(async (req: Request) => {
  const userId = await requireExtensionUser(req);
  await rateLimit("api", userId);
  return json({ jobs: await applyQueue(userId) });
});
