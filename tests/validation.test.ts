import { describe, expect, it } from "vitest";
import { callbackSchema, preferencesSchema, signupSchema } from "@/lib/validation";

describe("signup validation", () => {
  it("normalises email and accepts strong passwords", () => {
    const r = signupSchema.parse({ name: " Varun ", email: "VARUN@Example.com", password: "Str0ngPassword!" });
    expect(r.email).toBe("varun@example.com");
    expect(r.name).toBe("Varun");
  });
  it.each(["short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHereAtAll"])("rejects weak password %s", (password) => {
    expect(signupSchema.safeParse({ name: "A", email: "a@b.co", password }).success).toBe(false);
  });
  it("strips control characters from names", () => {
    expect(signupSchema.parse({ name: "Va\u0000run", email: "a@b.co", password: "Str0ngPassword!" }).name).toBe("Varun");
  });
});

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
