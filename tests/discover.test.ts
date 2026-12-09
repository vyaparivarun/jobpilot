import { afterEach, describe, expect, it, vi } from "vitest";
import * as logic from "@/lib/jobs/logic.js";
import { discoverOne, looksLikeBoard, slugCandidates } from "@/lib/jobs/discover";
import { careerSiteFor, planRequests } from "@/lib/jobs/sources";
import type { Preferences } from "@/lib/validation";

const L = logic as unknown as Record<string, (...a: any[]) => any>;
const prefs: Preferences = { jobType: "full-time", function: "Product Management", seniority: "associate", locations: ["Noida"], remote: "any", industries: [], targetCompanies: [], brief: "", excludeKeywords: [], dailyAutoSearch: true };

afterEach(() => vi.restoreAllMocks());

describe("target company discovery", () => {
  it("builds likely board names from any company name", () => {
    expect(slugCandidates("Acme Labs Pvt Ltd")).toEqual(expect.arrayContaining(["acme", "acmelabspvtltd"]));
    expect(slugCandidates("Zomato")).toContain("zomato");
    expect(slugCandidates("../etc")).toEqual(["etc"]);
  });

  it("finds a company on whichever public job board answers with jobs", async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "https://api.lever.co/v0/postings/acmepay?mode=json&limit=1") return Response.json([{ id: "1", text: "APM" }]);
      if (url.startsWith("https://boards-api.greenhouse.io/v1/boards/acmepay/")) return Response.json({ jobs: [] }); // empty board: not counted
      return new Response("not found", { status: 404 });
    });
    const r = await discoverOne("AcmePay");
    expect(r.boards).toEqual([{ ats: "lever", token: "acmepay" }]);
    expect(r.via).toBe("Lever");
    expect(calls.every((u) => u.startsWith("https://"))).toBe(true);
    expect(calls.some((u) => u.includes("smartrecruiters"))).toBe(true);
    expect(calls.some((u) => u.includes("workable"))).toBe(true);
  });

  it("reports companies with no public board instead of guessing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("no", { status: 404 }));
    const r = await discoverOne("Some Private Co");
    expect(r.boards).toEqual([]);
  });

  it("uses a company's own careers site when it has a public search", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect(careerSiteFor("Amazon")).toBe("amazon.jobs");
    expect(careerSiteFor("amazon web services")).toBe("amazon.jobs");
    const r = await discoverOne("amazon");
    expect(r.boards[0]).toEqual({ ats: "careersite", token: "amazon.jobs" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("validates board responses", () => {
    expect(looksLikeBoard("greenhouse", { jobs: [{}] })).toBe(true);
    expect(looksLikeBoard("greenhouse", { jobs: [] })).toBe(false);
    expect(looksLikeBoard("lever", [])).toBe(false);
    expect(looksLikeBoard("smartrecruiters", { content: [{}], totalFound: 1 })).toBe(true);
    expect(looksLikeBoard("recruitee", { offers: [{}] })).toBe(true);
    expect(looksLikeBoard("workable", "<html>")).toBe(false);
  });

  it("queries target companies first, with the user's location and country", () => {
    const reqs = planRequests(
      { ...prefs, targetCompanies: ["Amazon", "AcmePay"] },
      { keywords: ["Product Management", "Associate Product Manager"], locations: ["Noida"] },
      {},
      5,
      [{ name: "Amazon", boards: [{ ats: "careersite", token: "amazon.jobs" }] }, { name: "AcmePay", boards: [{ ats: "lever", token: "acmepay" }] }],
    );
    const amazon = reqs.filter((r) => r.source === "amazon.jobs");
    expect(amazon.length).toBeGreaterThan(0);
    expect(amazon[0]!.url).toContain("base_query=Product%20Management");
    expect(amazon[0]!.url).toContain("loc_query=Noida");
    expect(amazon.some((r) => r.url.includes("country=IND"))).toBe(true);
    expect(reqs.findIndex((r) => r.source === "lever" && r.company === "AcmePay")).toBeLessThan(reqs.findIndex((r) => r.source === "remotive"));
  });
});

describe("career site and board normalisers", () => {
  it("amazon.jobs", () => {
    const [j] = L.normalizeAmazon!({ jobs: [{ id_icims: "3012345", title: "Product Manager, Amazon Pay", normalized_location: "Gurugram, Haryana, IND", job_path: "/en/jobs/3012345/product-manager", url_next_step: "https://account.amazon.jobs/jobs/3012345/apply", posted_date: "December  2, 2026", description: "Own the roadmap", basic_qualifications: "- 3+ years PM" }] });
    expect(j).toMatchObject({ source: "amazon.jobs", company: "Amazon", title: "Product Manager, Amazon Pay", url: "https://www.amazon.jobs/en/jobs/3012345/product-manager", applyUrl: "https://account.amazon.jobs/jobs/3012345/apply" });
    expect(j.postedAt).toMatch(/^2026-12-0/);
    expect(j.description).toContain("3+ years PM");
    // and it counts as a Noida/NCR match
    expect(L.locationFit!({ location: j.location, remote: j.remote }, prefs)).toBe("city");
    expect(L.locationFit!({ location: "Bengaluru, Karnataka, IND", remote: "unknown" }, prefs)).toBe("country");
  });
  it("SmartRecruiters, Workable, Recruitee", () => {
    expect(L.normalizeSmartRecruiters!({ content: [{ id: "9", name: "APM", ref: "x", company: { identifier: "Acme", name: "Acme" }, location: { city: "Noida", country: "in" }, releasedDate: "2026-12-01T00:00:00Z" }] }, "Acme")[0]).toMatchObject({ title: "APM", url: "https://jobs.smartrecruiters.com/Acme/9", location: "Noida, in" });
    expect(L.normalizeWorkable!({ name: "Acme", jobs: [{ shortcode: "AB1", title: "APM", city: "Noida", country: "India", url: "https://apply.workable.com/acme/j/AB1/" }] }, "Acme")[0]).toMatchObject({ title: "APM", location: "Noida, India" });
    expect(L.normalizeRecruitee!({ offers: [{ id: 1, title: "APM", location: "Gurugram", careers_url: "https://acme.recruitee.com/o/apm", remote: true }] }, "Acme")[0]).toMatchObject({ remote: "remote", url: "https://acme.recruitee.com/o/apm" });
  });
});
