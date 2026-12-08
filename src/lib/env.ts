import { z } from "zod";

const b64Key = z
  .string()
  .min(1)
  .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded");

const schema = z.object({
  MONGODB_URI: z.string().startsWith("mongodb"),
  MONGODB_DB: z.string().min(1).default("jobpilot"),
  SESSION_SECRET: b64Key,
  ENCRYPTION_KEY: b64Key,
  // Optional: without an LLM key the search still runs, using transparent heuristics and no tailoring.
  LLM_PROVIDER: z.enum(["gemini", "groq"]).default("gemini"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3-flash-preview"),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("llama-3.3-70b-versatile"),
  // Optional free job-API keys; public ATS boards and remote job feeds work without them.
  ADZUNA_APP_ID: z.string().optional(),
  ADZUNA_APP_KEY: z.string().optional(),
  JOOBLE_API_KEY: z.string().optional(),
  HIMALAYAS_API_KEY: z.string().optional(),
  // Vercel sends this as a Bearer token to the cron route.
  CRON_SECRET: z.string().min(16).optional().or(z.literal("")),
  APP_URL: z.url(),
  // Optional so the rest of the app (and DB health) works before sign-in is configured.
  FIREBASE_PROJECT_ID: z.string().regex(/^[a-z0-9-]{4,40}$/, "Firebase project id").optional().or(z.literal("")),
  // 0 = unlimited (default). Set a positive number to cap approvals per user per 24h.
  DAILY_APPROVAL_CAP: z.coerce.number().int().min(0).max(10_000).default(0),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Validates env lazily so a misconfigured deploy fails loudly on first request, not silently. */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  cached = parsed.data;
  return cached;
}

/** Test helper: forget cached env after mutating process.env. */
export function resetEnvCache() {
  cached = null;
}
