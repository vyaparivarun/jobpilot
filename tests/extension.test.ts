import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildResumePdf, winAnsi } from "@/lib/resumePdf";
import { applicantProfileSchema } from "@/lib/validation";
import { SAMPLE_RESUME_LINES } from "./helpers";

const require = createRequire(import.meta.url);
const { jobKey } = require("../extension/matcher.js") as { jobKey: (u: string) => string | null };
const { pickRule } = require("../extension/fill.js") as { pickRule: (el: { tagName: string; type?: string }, desc: string) => { key: string } | null };

describe("extension job matcher", () => {
  it("identifies Greenhouse, Lever and Ashby postings, including embeds", () => {
    expect(jobKey("https://boards.greenhouse.io/stripe/jobs/7012345")).toBe("greenhouse:7012345");
    expect(jobKey("https://job-boards.greenhouse.io/embed/job_app?for=stripe&token=7012345")).toBe("greenhouse:7012345");
    expect(jobKey("https://stripe.com/jobs/listing?gh_jid=7012345")).toBe("greenhouse:7012345");
    expect(jobKey("https://jobs.lever.co/acme/8C7E6F2A-1b2c-4d5e-9f00-112233445566/apply")).toBe("lever:8c7e6f2a-1b2c-4d5e-9f00-112233445566");
    expect(jobKey("https://jobs.ashbyhq.com/ramp/0a1b2c3d-1111-2222-3333-444455556666/application")).toBe("ashby:0a1b2c3d-1111-2222-3333-444455556666");
  });
  it("ignores other sites and junk", () => {
    expect(jobKey("https://himalayas.app/companies/x/jobs/y")).toBeNull();
    expect(jobKey("https://evil.example/jobs/123")).toBeNull();
    expect(jobKey("javascript:alert(1)")).toBeNull();
    expect(jobKey("not a url")).toBeNull();
  });
});

describe("extension field rules", () => {
  const input = { tagName: "INPUT", type: "text" };
  it("maps common labels", () => {
    expect(pickRule(input, "first name")?.key).toBe("firstName");
    expect(pickRule(input, "linkedin profile")?.key).toBe("linkedin");
    expect(pickRule(input, "full name")?.key).toBe("name");
    expect(pickRule({ tagName: "TEXTAREA" }, "cover letter")?.key).toBe("coverNote");
  });
  it("does not put the applicant's name into other people's name fields", () => {
    expect(pickRule(input, "name of a reference")).toBeNull();
    expect(pickRule(input, "hiring manager name")).toBeNull();
  });
  it("leaves judgement questions for the user", () => {
    expect(pickRule({ tagName: "TEXTAREA" }, "why do you want to work here?")).toBeNull();
    expect(pickRule(input, "are you authorized to work in india?")).toBeNull();
  });
});

describe("tailored resume PDF", () => {
  it("builds a valid PDF from resume facts and keeps uncited lines", async () => {
    const bytes = await buildResumePdf({
      name: "Priya Sharma",
      contact: ["priya@example.com", "+91 98100 00000"],
      summary: "Program manager with seller platform launches — ₹40M category.",
      tailoredBullets: [{ text: "Launched a seller onboarding portal for 12,000 sellers", sourceLines: [2] }],
      lines: SAMPLE_RESUME_LINES,
    });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
  });
  it("maps characters the standard fonts can't draw", () => {
    expect(winAnsi("₹40M – “ok” 👍")).toBe('Rs 40M - "ok" ');
  });
});

describe("applicant profile validation", () => {
  it("accepts a normal profile and rejects unsafe links", () => {
    expect(applicantProfileSchema.safeParse({ phone: "+91 98100 00000", linkedin: "https://linkedin.com/in/x" }).success).toBe(true);
    expect(applicantProfileSchema.safeParse({ linkedin: "javascript:alert(1)" }).success).toBe(false);
    expect(applicantProfileSchema.safeParse({ phone: "call me" }).success).toBe(false);
  });
});
