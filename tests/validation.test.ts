import { describe, expect, it } from "vitest";
import { pipelineJobSchema, preferencesSchema } from "@/lib/validation";

describe("preferences validation", () => {
  const base = { jobType: "full-time", function: "Product Management", locations: ["Delhi"], remote: "any" };
  it("applies defaults", () => {
    const p = preferencesSchema.parse(base);
    expect(p.seniority).toBe("associate");
    expect(p.industries).toEqual([]);
  });
  it("requires at least one location and caps lists", () => {
    expect(preferencesSchema.safeParse({ ...base, locations: [] }).success).toBe(false);
    expect(preferencesSchema.safeParse({ ...base, targetCompanies: Array(26).fill("Acme") }).success).toBe(false);
  });
  it("strips control characters from free text", () => {
    expect(preferencesSchema.parse({ ...base, brief: "AP\u0000M role" }).brief).toBe("APM role");
  });
  it("rejects unknown enum values", () => {
    expect(preferencesSchema.safeParse({ ...base, remote: "mars" }).success).toBe(false);
  });
});

describe("pipeline job validation", () => {
  const job = { source: "lever", sourceId: "1", title: "APM", company: "Acme", url: "https://jobs.lever.co/acme/1", score: 80 };
  it("accepts a well-formed job", () => {
    expect(pipelineJobSchema.safeParse(job).success).toBe(true);
  });
  it("rejects non-https and javascript: URLs", () => {
    for (const url of ["http://x.com/a", "javascript:alert(1)"]) {
      expect(pipelineJobSchema.safeParse({ ...job, url }).success).toBe(false);
    }
  });
  it("rejects tailored bullets without source citations", () => {
    const bad = { ...job, tailored: { bullets: [{ text: "Did things", sourceLines: [] }] } };
    expect(pipelineJobSchema.safeParse(bad).success).toBe(false);
  });
  it("rejects out-of-range scores", () => {
    expect(pipelineJobSchema.safeParse({ ...job, score: 101 }).success).toBe(false);
  });
});

describe("pipeline candidate round-trip", () => {
  it("drops nulls that MongoDB writes for undefined fields, so optional fields validate", async () => {
    const { compact } = await import("@/lib/pipeline");
    const fromDb = { source: "greenhouse", sourceId: "1", title: "APM", company: "Acme", url: "https://x.com/1", salary: null, postedAt: null, score: 70 };
    expect(pipelineJobSchema.safeParse(fromDb).success).toBe(false);
    expect(pipelineJobSchema.safeParse(compact(fromDb)).success).toBe(true);
  });
});
