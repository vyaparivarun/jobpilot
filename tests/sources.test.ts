import { describe, expect, it } from "vitest";
import { normalizeHimalayas, normalizeWeWorkRemotely, wwrFeedFor, job } from "@/lib/jobs/logic.js";
import { planRequests } from "@/lib/jobs/sources";
import type { Preferences } from "@/lib/validation";

const prefs: Preferences = { jobType: "full-time", function: "Product Management", seniority: "associate", locations: ["Delhi"], remote: "any", industries: [], targetCompanies: [], brief: "", excludeKeywords: [], dailyAutoSearch: true };

describe("Himalayas", () => {
  it("normalises jobs and keeps the Himalayas apply link", () => {
    const [j] = normalizeHimalayas({
      jobs: [{ guid: "g1", title: "Associate Product Manager", companyName: "Acme", locationRestrictions: ["India"], applicationLink: "https://himalayas.app/companies/acme/jobs/apm", pubDate: 1796700000, description: "<p>Own roadmap</p>", minSalary: 1000000, maxSalary: 1500000, currency: "INR", salaryPeriod: "annual" }],
    });
    expect(j).toMatchObject({ source: "himalayas", company: "Acme", location: "India", remote: "remote", url: "https://himalayas.app/companies/acme/jobs/apm", description: "Own roadmap", salary: "1000000-1500000 INR/annual" });
    expect(j.postedAt).toMatch(/^2026-/);
  });
  it("treats empty location restrictions as worldwide", () => {
    expect(normalizeHimalayas({ jobs: [{ title: "PM", companyName: "B", locationRestrictions: [], applicationLink: "https://himalayas.app/x" }] })[0].location).toBe("Worldwide");
  });
});

describe("We Work Remotely RSS", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Acme Inc: Senior Product Manager]]></title><region>Anywhere in the World</region>
      <link>https://weworkremotely.com/remote-jobs/acme-pm</link><guid>https://weworkremotely.com/remote-jobs/acme-pm</guid>
      <pubDate>Mon, 07 Dec 2026 10:00:00 +0000</pubDate><description>&lt;p&gt;Lead &amp;amp; ship&lt;/p&gt;</description></item>
    <item><title>Bad date: Role</title><link>https://weworkremotely.com/x</link><pubDate>not a date</pubDate></item>
  </channel></rss>`;
  it("splits company and role, decodes HTML and survives bad dates", () => {
    const jobs = normalizeWeWorkRemotely(xml);
    expect(jobs[0]!).toMatchObject({ company: "Acme Inc", title: "Senior Product Manager", location: "Anywhere in the World", remote: "remote", url: "https://weworkremotely.com/remote-jobs/acme-pm" });
    expect(jobs[0]!.description).toContain("Lead");
    expect(jobs[1]!.postedAt).toBeUndefined();
  });
  it("picks the category feed from the function", () => {
    expect(wwrFeedFor("Product Management")).toContain("remote-product-jobs");
    expect(wwrFeedFor("Astronaut")).toBe("https://weworkremotely.com/remote-jobs.rss");
  });
  it("job() never throws on an invalid date", () => {
    expect(() => job({ source: "x", title: "t", company: "c", url: "https://a.b", postedAt: "garbage" })).not.toThrow();
  });
});

describe("planRequests", () => {
  it("adds Himalayas (worldwide + country) and WWR for non-onsite searches, keeping keys out of URLs", () => {
    const reqs = planRequests({ ...prefs }, { keywords: ["Associate Product Manager"], locations: ["Delhi"], adzunaCountry: "in" }, { himalayasKey: "secret-key" });
    const him = reqs.filter((r) => r.source === "himalayas");
    expect(him).toHaveLength(2);
    expect(him[1]!.url).toContain("country=IN");
    expect(him.every((r) => !r.url.includes("secret-key") && r.auth === "Bearer secret-key")).toBe(true);
    expect(reqs.some((r) => r.source === "weworkremotely")).toBe(true);
    expect(reqs.every((r) => r.url.startsWith("https://"))).toBe(true);
  });
  it("skips remote-only boards for onsite searches", () => {
    const reqs = planRequests({ ...prefs, remote: "onsite" }, { keywords: ["APM"], locations: [] }, {});
    expect(reqs.some((r) => ["himalayas", "weworkremotely", "remotive", "remoteok"].includes(r.source))).toBe(false);
  });
});
