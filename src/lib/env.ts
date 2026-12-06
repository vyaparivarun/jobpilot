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
  N8N_WEBHOOK_URL: z.url().optional().or(z.literal("")),
  N8N_WEBHOOK_TOKEN: z.string().min(24).optional().or(z.literal("")),
  N8N_CALLBACK_SECRET: z.string().min(24),
  APP_URL: z.url(),
  FIREBASE_PROJECT_ID: z.string().regex(/^[a-z0-9-]{4,40}$/, "Firebase project id"),
  DAILY_APPROVAL_CAP: z.coerce.number().int().min(1).max(100).default(25),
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
