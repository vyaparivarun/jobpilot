// Probes every candidate slug on Greenhouse, Lever and Ashby and writes the live boards to
// src/lib/jobs/companies.json (merging with existing entries). Run where those hosts are reachable:
//   node scripts/check-companies.mjs            (CI: .github/workflows/companies.yml)
import { readFileSync, writeFileSync } from "node:fs";
import candidates from "./company-candidates.mjs";

const FILE = new URL("../src/lib/jobs/companies.json", import.meta.url);
const existing = JSON.parse(readFileSync(FILE, "utf8"));
const probes = {
  greenhouse: (s) => [`https://boards-api.greenhouse.io/v1/boards/${s}/jobs`, (b) => b?.jobs?.length ?? 0],
  lever: (s) => [`https://api.lever.co/v0/postings/${s}?mode=json&limit=5`, (b) => (Array.isArray(b) ? b.length : 0)],
  ashby: (s) => [`https://api.ashbyhq.com/posting-api/job-board/${s}`, (b) => b?.jobs?.length ?? 0],
};

async function probe(ats, slug) {
  const [url, count] = probes[ats](encodeURIComponent(slug));
  try {
    const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "JobPilot registry check" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return 0;
    return count(await r.json());
  } catch {
    return 0;
  }
}

async function pool(items, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

// Re-verify existing entries too, so dead boards drop out.
const all = [
  ...existing.map((e) => ({ name: e.name, slugs: [e.token], industries: e.industries, regions: e.regions, only: e.ats })),
  ...candidates,
];
const seen = new Set();
const results = await pool(all, 8, async (c) => {
  for (const slug of c.slugs) {
    for (const ats of c.only ? [c.only] : ["greenhouse", "ashby", "lever"]) {
      const n = await probe(ats, slug);
      if (n > 0) return { name: c.name.replace(/ \((YC|YC-backed)\)$/, ""), ats, token: slug, industries: c.industries, regions: c.regions, jobs: n };
    }
  }
  console.log(`no board: ${c.name}`);
  return null;
});
const live = [];
for (const r of results) {
  if (!r) continue;
  const key = `${r.ats}:${r.token}`;
  if (seen.has(key)) continue;
  seen.add(key);
  const { jobs, ...entry } = r;
  live.push(entry);
  console.log(`ok ${r.ats.padEnd(10)} ${r.token.padEnd(24)} ${jobs} jobs  ${r.name}`);
}
writeFileSync(FILE, JSON.stringify(live, null, 1) + "\n");
console.log(`\n${live.length} live boards written (was ${existing.length}).`);
