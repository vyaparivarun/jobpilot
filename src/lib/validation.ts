import { z } from "zod";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    // strip control chars (keeps newlines/tabs)
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""));

export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(128)
  .refine((p) => /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p), "Use upper and lower case letters and a number");

export const signupSchema = z.object({
  name: text(80).pipe(z.string().min(1, "Name is required")),
  email: z.email().max(254).transform((e) => e.toLowerCase()),
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: z.email().max(254).transform((e) => e.toLowerCase()),
  password: z.string().min(1).max(128),
});

export const JOB_TYPES = ["full-time", "part-time", "contract", "internship"] as const;
export const REMOTE_PREFS = ["remote", "hybrid", "onsite", "any"] as const;
export const SENIORITY = ["entry", "associate", "mid", "senior", "lead"] as const;

export const preferencesSchema = z.object({
  jobType: z.enum(JOB_TYPES),
  function: text(80).pipe(z.string().min(2, "Function is required")),
  seniority: z.enum(SENIORITY).default("associate"),
  locations: z.array(text(80).pipe(z.string().min(2))).min(1, "Add at least one location").max(5),
  remote: z.enum(REMOTE_PREFS),
  industries: z.array(text(60).pipe(z.string().min(2))).max(10).default([]),
  targetCompanies: z.array(text(80).pipe(z.string().min(2))).max(25).default([]),
  brief: text(500).default(""), // the "single comment" of what job they want
  excludeKeywords: z.array(text(40).pipe(z.string().min(2))).max(20).default([]),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const approveSchema = z.object({
  jobIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(25),
});

export const jobStatusSchema = z.object({
  status: z.enum(["new", "shortlisted", "approved", "applied", "rejected", "dismissed"]),
});

// ----- n8n callback payload -----
const tailoredBullet = z.object({
  text: text(600).pipe(z.string().min(3)),
  sourceLines: z.array(z.number().int().min(0).max(2000)).min(1).max(6),
});

export const callbackJobSchema = z.object({
  source: z.string().max(40),
  sourceId: z.string().max(200),
  title: text(200).pipe(z.string().min(1)),
  company: text(200).pipe(z.string().min(1)),
  location: text(200).default(""),
  remote: z.enum(["remote", "hybrid", "onsite", "unknown"]).default("unknown"),
  url: z.url().max(2000).refine((u) => /^https:\/\//.test(u), "https only"),
  applyUrl: z.url().max(2000).refine((u) => /^https:\/\//.test(u), "https only").optional(),
  postedAt: z.string().max(40).optional(),
  description: text(20_000).default(""),
  salary: text(120).optional(),
  score: z.number().min(0).max(100),
  matchReasons: z.array(text(300)).max(8).default([]),
  gaps: z.array(text(300)).max(8).default([]),
  tailored: z
    .object({
      summary: text(1200).default(""),
      bullets: z.array(tailoredBullet).max(30),
      coverNote: text(2500).default(""),
      factCheck: z.object({ passed: z.boolean(), issues: z.array(text(400)).max(30).default([]) }).optional(),
    })
    .optional(),
});
export type CallbackJob = z.infer<typeof callbackJobSchema>;

export const callbackSchema = z.object({
  searchId: z.string().regex(/^[a-f0-9]{24}$/),
  status: z.enum(["running", "completed", "failed"]),
  stats: z.record(z.string().max(40), z.number().int().min(0)).optional(),
  error: text(500).optional(),
  jobs: z.array(callbackJobSchema).max(200).default([]),
});
export type CallbackPayload = z.infer<typeof callbackSchema>;
