import { describe, expect, it } from "vitest";
import registry from "@/lib/jobs/companies.json";
import * as logic from "@/lib/jobs/logic.js";

const L = logic as unknown as Record<string, (...a: any[]) => any>;
const prefs = { function: "Product Management", seniority: "associate", locations: ["Delhi"], remote: "any", targetCompanies: ["Groww"], industries: ["fintech"], excludeKeywords: ["night shift"] };
const recent = new Date(Date.now() - 2 * 86400000).toISOString();

describe("source normalisers", () => {
  it("Greenhouse", () => {
    const [j] = L.normalizeGreenhouse!({ jobs: [{ id: 1, title: "Associate Product Manager", location: { name: "Gurugram, India" }, absolute_url: "https://boards.greenhouse.io/x/jobs/1", updated_at: recent, content: "&lt;p&gt;Own the roadmap&lt;/p&gt;" }] }, "Acme");
    expect(j).toMatchObject({ source: "greenhouse", company: "Acme", title: "Associate Product Manager", description: "Own the roadmap" });
  });
  it("Lever with workplaceType and lists", () => {
    const [j] = L.normalizeLever!([{ id: "a", text: "APM", categories: { location: "Remote - India" }, workplaceType: "remote", hostedUrl: "https://jobs.lever.co/x/a", applyUrl: "https://jobs.lever.co/x/a/apply", createdAt: Date.now(), descriptionPlain: "About", lists: [{ text: "You will", content: "<li>Ship</li>" }] }], "X");
    expect(j.remote).toBe("remote");
    expect(j.applyUrl).toContain("/apply");
    expect(j.description).toContain("Ship");
  });
  it("Ashby, Remotive, RemoteOK, Adzuna, Jooble", () => {
    expect(L.normalizeAshby!({ jobs: [{ id: "1", title: "PM", isRemote: true, jobUrl: "https://jobs.ashbyhq.com/x/1", descriptionPlain: "d" }] }, "X")[0].remote).toBe("remote");
    expect(L.normalizeRemotive!({ jobs: [{ id: 2, title: "PM", company_name: "R", url: "https://remotive.com/2", description: "<b>x</b>" }] })[0].company).toBe("R");
    expect(L.normalizeRemoteOK!([{ legal: "notice" }, { id: 3, position: "PM", company: "Q", url: "https://remoteok.com/3" }])).toHaveLength(1);
    expect(L.normalizeAdzuna!({ results: [{ id: "4", title: "PM", company: { display_name: "A" }, location: { display_name: "New Delhi" }, redirect_url: "https://adzuna.in/4" }] })[0].location).toBe("New Delhi");
    expect(L.normalizeJooble!({ jobs: [{ id: 5, title: "PM", company: "J", location: "Noida", link: "https://jooble.org/5", snippet: "s" }] })[0].url).toBe("https://jooble.org/5");
  });
  it("upgrades http links and drops non-web links", () => {
    expect(L.normalizeRemotive!({ jobs: [{ id: 1, title: "t", company_name: "c", url: "http://x.com" }] })[0].url).toBe("https://x.com");
    expect(L.normalizeRemotive!({ jobs: [{ id: 1, title: "t", company_name: "c", url: "javascript:alert(1)" }] })[0].url).toBeUndefined();
  });
  it("tolerates empty or error bodies", () => {
    expect(L.normalizeGreenhouse!(null, "x")).toEqual([]);
    expect(L.normalizeLever!({ ok: false }, "x")).toEqual([]);
  });
});

describe("dedupe and ranking", () => {
  const ats = { source: "greenhouse", title: "Associate Product Manager", company: "Acme", location: "Gurugram", url: "https://a", description: "short" };
  const agg = { ...ats, source: "jooble", url: "https://b", description: "a much longer aggregator description" };
  it("prefers the direct ATS posting over an aggregator copy", () => {
    const out = L.dedupe!([agg, ats]);
    expect(out).toHaveLength(1);
    expect(out[0].source).toBe("greenhouse");
  });
  it("drops jobs without a usable url", () => {
    expect(L.dedupe!([{ ...ats, url: undefined }])).toHaveLength(0);
  });
  it("ranks an APM role in Delhi NCR above a senior US role", () => {
    const good = { ...ats, location: "Gurugram, Haryana", remote: "onsite", postedAt: recent, description: "SQL, roadmaps, stakeholder management, A/B experiments" };
    const bad = { ...ats, title: "Director of Product", location: "San Francisco", remote: "onsite", company: "Other" };
    const a = L.heuristicScore!(good, prefs, ["SQL", "roadmaps", "experiments"]);
    const b = L.heuristicScore!(bad, prefs, ["SQL"]);
    expect(a.score).toBeGreaterThan(60);
    expect(b.score).toBeLessThan(30);
    expect(a.reasons.join(" ")).toMatch(/In your city/);
  });
  it("respects remote-only preference and exclusions", () => {
    const onsite = { ...ats, remote: "onsite", location: "Delhi" };
    expect(L.heuristicScore!(onsite, { ...prefs, remote: "remote" }, []).score).toBeLessThan(L.heuristicScore!({ ...onsite, remote: "remote" }, { ...prefs, remote: "remote" }, []).score);
    expect(L.heuristicScore!({ ...ats, description: "Night shift required" }, prefs, []).score).toBeLessThanOrEqual(5);
  });
  it("drops the wrong jobs found on the live app (Dec 8)", () => {
    const noida = { function: "Product Management", seniority: "associate", locations: ["Noida"], remote: "any", jobType: "full-time" };
    const base = { company: "X", url: "https://x", description: "SQL roadmap", postedAt: recent };
    const score = (title: string, location: string, remote = "unknown") => L.heuristicScore!({ ...base, title, location, remote }, noida, ["SQL"]);
    // "pm" must not match inside "development"
    expect(score("Software Development Engineer in Test II", "Bengaluru, Karnataka, India").excluded).toBe(true);
    expect(score("Account Development Representative II - Toronto", "Toronto").excluded).toBe(true);
    // remote roles limited to other countries are not "location fits" for someone in India
    expect(score("Product Manager II", "Remote US", "remote").excluded).toBe(true);
    expect(score("Product Manager", "-REMOTE, USA-", "remote").excluded).toBe(true);
    expect(score("Product Manager", "Canada Only", "remote").excluded).toBe(true);
    expect(score("Product Manager", "Remote (EMEA)", "remote").excluded).toBe(true);
    // but worldwide, India and APAC remote roles stay
    expect(score("Product Manager", "Anywhere in the World", "remote").excluded).toBe(false);
    expect(score("Product Manager", "Remote - India", "remote").excluded).toBe(false);
    expect(score("Product Manager", "Remote - APAC", "remote").excluded).toBe(false);
    // Noida covers the whole NCR; the same city beats another Indian city, which beats nothing
    const ncr = score("Associate Product Manager", "Gurugram, Haryana, India");
    const blr = score("Associate Product Manager", "Bengaluru, India");
    expect(ncr.score).toBeGreaterThan(blr.score);
    expect(blr.excluded).toBe(false);
    // seniority far above "associate" ranks well below an APM role
    expect(score("Senior Product Manager", "Noida").score).toBeLessThan(ncr.score - 30);
    expect(score("Group Product Manager", "Noida").score).toBeLessThan(ncr.score - 30);
  });

  it("collapses the same role posted for several places or feeds", () => {
    const remote = { function: "Product Management", seniority: "associate", locations: ["Delhi"], remote: "any" };
    const out = L.rankJobs!([
      { ...ats, title: "IT Product Manager", company: "Affirm", location: "Anywhere in the World", remote: "remote", url: "https://a/1", source: "weworkremotely" },
      { ...ats, title: "IT Product Manager", company: "Affirm", location: "Remote - India", remote: "remote", url: "https://a/2" },
    ], remote, [], 10);
    expect(out).toHaveLength(1);
  });

  it("rankJobs filters low scores, dedupes and caps", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ ...ats, company: `Co${i}`, url: `https://x/${i}`, remote: "remote", postedAt: recent }));
    const out = L.rankJobs!(many, prefs, [], 20);
    expect(out).toHaveLength(20);
    expect(out.every((j: { heuristic: number }) => j.heuristic >= 30)).toBe(true);
  });
});

describe("company selection", () => {
  it("puts user target companies first, then industry matches", () => {
    const picked = L.selectCompanies!(registry, prefs, 5);
    expect(picked[0].name).toBe("Groww");
    expect(picked.slice(1).some((c: { industries: string[] }) => c.industries.includes("fintech"))).toBe(true);
  });
  it("registry entries are well formed", () => {
    for (const c of registry) {
      expect(["greenhouse", "lever", "ashby"]).toContain(c.ats);
      expect(c.token).toMatch(/^[a-z0-9-]+$/);
    }
  });
  it("builds fallback queries", () => {
    expect(L.defaultQueries!(prefs).keywords[0]).toBe("Product Management");
  });
});
