/**
 * Executes the real Code-node source from the exported n8n workflow with a tiny n8n runtime shim,
 * feeding recorded-shape API responses, and checks the final callback validates against the app's schema.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { callbackSchema } from "@/lib/validation";
import { SAMPLE_RESUME_LINES } from "./helpers";

const wf = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "n8n", "jobpilot-multi-agent.json"), "utf8"));
const codeOf = (name: string) => wf.nodes.find((n: { name: string }) => n.name === name).parameters.jsCode as string;

type Item = { json: any; pairedItem?: { item: number } };
const outputs: Record<string, Item[]> = {};
const env: Record<string, string> = { JOBPILOT_APP_URL: "https://jobpilot.test", JOBPILOT_CALLBACK_SECRET: "x" };

async function run(name: string, input: Item[], extra: Record<string, unknown> = {}) {
  const $ = (n: string) => ({
    first: () => outputs[n]![0]!,
    all: () => outputs[n]!,
    item: (extra.itemOf as (n: string) => Item)?.(n),
  });
  const $input = { first: () => input[0]!, all: () => input };
  const fn = new Function("$input", "$", "$env", "$json", `return (async () => {${codeOf(name)}\n})()`);
  const out = await fn($input, $, env, extra.$json);
  const items = (Array.isArray(out) ? out : [out]) as Item[];
  outputs[name] = items;
  return items;
}

const prefs = { jobType: "full-time", function: "Product Management", seniority: "associate", locations: ["Delhi"], remote: "any", industries: ["fintech"], targetCompanies: ["Groww"], excludeKeywords: [], brief: "APM" };
const webhookBody = { searchId: "a".repeat(24), userRef: "u1", preferences: prefs, resume: { lines: SAMPLE_RESUME_LINES }, callbackUrl: "https://jobpilot.test/api/webhooks/n8n", limits: { maxJobs: 60, maxTailored: 2 } };

describe("n8n pipeline (Code nodes, end to end)", () => {
  it("rejects a callbackUrl pointing anywhere other than the app (SSRF guard)", async () => {
    await expect(run("Verify & Prepare", [{ json: { body: { ...webhookBody, callbackUrl: "https://evil.example/x" } } }])).rejects.toThrow(/callbackUrl/);
  });

  it("produces a valid, signed-ready callback payload", async () => {
    const [ctx] = await run("Verify & Prepare", [{ json: { body: webhookBody } }]);
    expect(ctx!.json.numbered).toContain("[2] Led launch");

    outputs["Resume Analyst Agent"] = [{ json: { output: { skills: ["SQL", "Tableau", "A/B experiments", "roadmaps"], domains: ["retail"], seniorityEstimate: "associate", strengths: [] } } }];
    const plan = await run("Plan Source Requests", [{ json: { output: { keywords: ["Associate Product Manager"], locations: ["Delhi"], adzunaCountry: "in" } } }]);
    expect(plan[0]!.json.company).toBe("Groww");
    expect(plan.every((p) => p.json.url.startsWith("https://"))).toBe(true);
    expect(plan.some((p) => p.json.source === "adzuna")).toBe(false); // no keys configured

    const recent = new Date(Date.now() - 86400000).toISOString();
    const responses: Item[] = plan.map((p, i) => {
      let data: unknown = { jobs: [] };
      if (p.json.company === "Groww") data = { jobs: [
        { id: 11, title: "Associate Product Manager", location: { name: "Gurugram, India" }, absolute_url: "https://boards.greenhouse.io/groww/jobs/11", updated_at: recent, content: "Own roadmaps, SQL, A/B experiments, stakeholder management" },
        { id: 12, title: "Director, Product", location: { name: "Bengaluru" }, absolute_url: "https://boards.greenhouse.io/groww/jobs/12", updated_at: recent, content: "Lead org" },
      ] };
      if (p.json.source === "remotive") data = { jobs: [{ id: 21, title: "Product Manager", company_name: "RemoteCo", url: "https://remotive.com/21", candidate_required_location: "Worldwide", description: "Tableau SQL roadmaps", publication_date: recent }] };
      if (p.json.source === "remoteok") return { json: { error: { message: "timeout" } }, pairedItem: { item: i } };
      return { json: { data: JSON.stringify(data) }, pairedItem: { item: i } };
    });
    const [norm] = await run("Normalize, Dedupe & Rank", responses);
    expect(norm!.json.stats.failed).toBe(1);
    expect(norm!.json.ranked.map((j: { title: string }) => j.title)).toContain("Associate Product Manager");
    expect(norm!.json.ranked.map((j: { title: string }) => j.title)).not.toContain("Director, Product");

    const selected = await run("Merge Scores & Select", [{ json: { output: { matches: [{ i: 0, score: 88, reasons: ["APM title, Delhi NCR"], gaps: [] }] } } }]);
    expect(selected[0]!.json.tailor).toBe(true);

    // Tailor + fact checker for the first job (one bullet invented by the "LLM", corrected by the checker)
    const job0 = selected[0]!;
    const [att] = await run("Attach Verified Tailoring", [], {
      $json: { output: { passed: false, issues: ["50,000 not in resume"], corrected: { summary: "PM with seller platform launches.", bullets: [{ text: "Led seller onboarding portal launch for 12,000 sellers, cutting onboarding time by 35%", sourceLines: [2] }, { text: "bad", sourceLines: [999] }], coverNote: "" } } },
      itemOf: (n: string) => (n === "Worth Tailoring?" ? job0 : { json: { output: { summary: "", bullets: [{ text: "x", sourceLines: [2] }], coverNote: "" } } }),
    });
    expect(att!.json.tailored.bullets).toHaveLength(1); // out-of-range citation dropped
    expect(att!.json.tailored.factCheck.passed).toBe(false);

    const [cb] = await run("Build Callback Payload", [att!, ...selected.slice(1)]);
    const payload = JSON.parse(cb!.json.payloadString);
    const parsed = callbackSchema.safeParse(payload);
    if (!parsed.success) console.error(parsed.error.issues);
    expect(parsed.success).toBe(true);
    expect(payload.jobs[0].score).toBeGreaterThanOrEqual(payload.jobs.at(-1).score);

    const rows = await run("Prepare Sheet Rows", [att!]);
    expect(rows[0]!.json).toMatchObject({ Company: "Groww", Tailored: "Review", "User Ref": "u1" });
    expect(JSON.stringify(rows)).not.toMatch(/@/); // no emails in the sheet
  });
});
