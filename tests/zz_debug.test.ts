import { it } from "vitest";
import { planRequests, fetchSource } from "@/lib/jobs/sources";
import { rankJobs } from "@/lib/jobs/logic.js";
import { pipelineJobSchema } from "@/lib/validation";
it("dbg", async () => {
  const prefs: any = { jobType: "full-time", function: "Product Management", locations: ["Delhi"], remote: "any", brief: "APM in fintech", seniority: "associate", industries: [], targetCompanies: [], excludeKeywords: [] };
  const reqs = planRequests(prefs, { keywords: ["Associate Product Manager"], locations: ["Delhi"] }, {});
  console.log(reqs.length, reqs.filter(r=>r.source==="greenhouse").length);
  const recent = new Date(Date.now() - 2 * 86400000).toISOString();
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    const m = url.match(/boards-api\.greenhouse\.io\/v1\/boards\/([^/]+)\/jobs/);
    if (!m) return new Response("nope", { status: 404 });
    return Response.json({ jobs: [{ id: 1, title: "Associate Product Manager", location: { name: "Gurugram, India" }, absolute_url: `https://boards.greenhouse.io/${m[1]}/jobs/1`, updated_at: recent, content: "Own the roadmap, SQL" }] });
  }) as any;
  const r = await fetchSource(reqs[0]!);
  console.log(JSON.stringify(r));
  const ranked = rankJobs(r ?? [], prefs, ["SQL"], 40);
  console.log(JSON.stringify(ranked));
  console.log(JSON.stringify(pipelineJobSchema.safeParse({ ...ranked[0], score: 80 })));
});
