import { describe, expect, it } from "vitest";
import { extractNumbers, factCheckBullets } from "@/lib/factCheck";
import { SAMPLE_RESUME_LINES as L } from "./helpers";

describe("tailoring fact-check (anti-hallucination)", () => {
  it("passes a faithful rephrase that cites its source", () => {
    const issues = factCheckBullets(L, [
      { text: "Spearheaded the seller onboarding portal launch for 12,000 sellers, reducing onboarding time by 35%", sourceLines: [2] },
      { text: "Partnered with engineering to build SQL dashboards in Tableau while managing 8 analysts", sourceLines: [3] },
    ]);
    expect(issues).toEqual([]);
  });
  it("flags invented numbers", () => {
    const issues = factCheckBullets(L, [{ text: "Launched seller onboarding portal used by 50,000 sellers", sourceLines: [2] }]);
    expect(issues.map((i) => i.kind)).toContain("unsupported-number");
  });
  it("flags numbers borrowed from a line that was not cited", () => {
    const issues = factCheckBullets(L, [{ text: "Improved checkout conversion by 35%", sourceLines: [5] }]);
    expect(issues.some((i) => i.kind === "unsupported-number" && i.detail.includes("35%"))).toBe(true);
  });
  it("flags tools or employers that are not in the resume", () => {
    const issues = factCheckBullets(L, [{ text: "Built SQL dashboards in Looker for Google stakeholders", sourceLines: [3] }]);
    const terms = issues.filter((i) => i.kind === "unsupported-term").map((i) => i.detail);
    expect(terms.join(" ")).toMatch(/Looker/);
    expect(terms.join(" ")).toMatch(/Google/);
  });
  it("flags bullets with no valid source citation", () => {
    expect(factCheckBullets(L, [{ text: "Led things", sourceLines: [99] }])[0]?.kind).toBe("missing-source");
  });
  it("flags bullets that add mostly new claims", () => {
    const issues = factCheckBullets(L, [{ text: "Architected machine learning recommendation engine forecasting inventory demand globally", sourceLines: [4] }]);
    expect(issues.some((i) => i.kind === "low-overlap")).toBe(true);
  });
  it("normalises numbers, currency and percentages", () => {
    expect(extractNumbers("$40M, 12,000 users, 4.2% and 35 %")).toEqual(["40m", "12000", "4.2%", "35%"]);
  });
});
