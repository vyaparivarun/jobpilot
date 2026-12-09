import { z } from "zod";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    // strip control chars (keeps newlines/tabs)
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""));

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
  dailyAutoSearch: z.boolean().default(true),
});
export type Preferences = z.infer<typeof preferencesSchema>;

/** A named, saved set of preferences. Each filter runs its own searches and keeps its own job list. */
export const filterSchema = preferencesSchema.extend({
  name: text(60).pipe(z.string().min(2, "Give the filter a name").regex(/^[\p{L}\p{N} &+\-_.,()/'#]+$/u, "Use letters, numbers and simple punctuation")),
});

export const bulkStatusSchema = z.object({
  jobIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(500),
  status: z.enum(["new", "shortlisted", "dismissed", "applied"]),
});

const objectId = z.string().regex(/^[a-f0-9]{24}$/, "invalid id");
export const jobQuerySchema = z.object({
  status: z.enum(["new", "shortlisted", "approved", "applied", "rejected", "dismissed"]).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  filterId: objectId.optional(),
  searchId: objectId.optional(),
  q: z.string().trim().max(80).optional(),
  sort: z.enum(["score", "newest"]).optional(),
  run: objectId.or(z.literal("earlier")).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  pageSize: z.coerce.number().int().min(5).max(100).optional(),
});

export const approveSchema = z.object({
  jobIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(500),
});

export const jobStatusSchema = z.object({
  status: z.enum(["new", "shortlisted", "approved", "applied", "rejected", "dismissed"]),
});

// ----- jobs produced by the agent pipeline (validated before storage) -----
const tailoredBullet = z.object({
  text: text(600).pipe(z.string().min(3)),
  sourceLines: z.array(z.number().int().min(0).max(2000)).min(1).max(6),
});

export const pipelineJobSchema = z.object({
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
export type PipelineJob = z.infer<typeof pipelineJobSchema>;


// ----- applicant profile (used by the autofill extension; stored encrypted) -----
const optUrl = z
  .string()
  .trim()
  .max(300)
  .refine((u) => u === "" || /^https:\/\/[^\s]+$/.test(u), "must be an https:// link")
  .default("");
export const applicantProfileSchema = z.object({
  phone: text(30).pipe(z.string().regex(/^[+0-9 ()-]*$/, "digits, spaces, + ( ) - only")).default(""),
  linkedin: optUrl,
  github: optUrl,
  portfolio: optUrl,
  city: text(80).default(""),
  country: text(80).default(""),
  currentCompany: text(120).default(""),
  currentTitle: text(120).default(""),
  yearsExperience: text(10).default(""),
  noticePeriod: text(60).default(""),
  workAuthorization: text(200).default(""),
  expectedSalary: text(60).default(""),
});
export type ApplicantProfile = z.infer<typeof applicantProfileSchema>;
