import { describe, expect, it } from "vitest";
import { callbackSchema, preferencesSchema } from "@/lib/validation";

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

describe("n8n callback validation", () => {
  const job = { source: "lever", sourceId: "1", title: "APM", company: "Acme", url: "https://jobs.lever.co/acme/1", score: 80 };
  it("accepts a well-formed payload", () => {
    expect(callbackSchema.safeParse({ searchId: "a".repeat(24), status: "completed", jobs: [job] }).success).toBe(true);
  });
  it("rejects non-https and javascript: URLs", () => {
    for (const url of ["http://x.com/a", "javascript:alert(1)"]) {
      expect(callbackSchema.safeParse({ searchId: "a".repeat(24), status: "completed", jobs: [{ ...job, url }] }).success).toBe(false);
    }
  });
  it("rejects tailored bullets without source citations", () => {
    const bad = { ...job, tailored: { bullets: [{ text: "Did things", sourceLines: [] }] } };
    expect(callbackSchema.safeParse({ searchId: "a".repeat(24), status: "completed", jobs: [bad] }).success).toBe(false);
  });
  it("rejects malformed search ids (NoSQL injection guard)", () => {
    expect(callbackSchema.safeParse({ searchId: { $ne: null }, status: "completed" }).success).toBe(false);
  });
});
