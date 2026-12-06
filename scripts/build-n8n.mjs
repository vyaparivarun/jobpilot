// Builds n8n/jobpilot-multi-agent.json from source so the Code nodes ship the exact, unit-tested logic.
// Usage: node scripts/build-n8n.mjs   (writes one workflow per LLM provider)
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { PROMPTS } from "../n8n/prompts.mjs";

const root = path.resolve(import.meta.dirname, "..");
const JOBLOGIC = readFileSync(path.join(root, "n8n/lib/jobLogic.js"), "utf8");
const COMPANIES = JSON.stringify(JSON.parse(readFileSync(path.join(root, "n8n/lib/companies.json"), "utf8")));
// Swappable LLM "brain". Gemini is the default because its API has a free tier.
const PROVIDERS = {
  gemini: {
    file: "jobpilot-multi-agent.json",
    label: "Google Gemini (free tier)",
    node: (pos) => ({
      type: "@n8n/n8n-nodes-langchain.lmChatGoogleGemini", typeVersion: 1, position: pos,
      parameters: { modelName: "models/gemini-3-flash-preview", options: { maxOutputTokens: 8192, temperature: 0.2 } },
      credentials: { googlePalmApi: { id: "REPLACE_GEMINI_CREDENTIAL", name: "Google Gemini (AI Studio key)" } },
    }),
  },
  groq: {
    file: "jobpilot-multi-agent.groq.json",
    label: "Groq (free tier)",
    node: (pos) => ({
      type: "@n8n/n8n-nodes-langchain.lmChatGroq", typeVersion: 1, position: pos,
      parameters: { model: "llama-3.3-70b-versatile", options: { maxTokensToSample: 8192, temperature: 0.2 } },
      credentials: { groqApi: { id: "REPLACE_GROQ_CREDENTIAL", name: "Groq account" } },
    }),
  },
  anthropic: {
    file: "jobpilot-multi-agent.claude.json",
    label: "Anthropic Claude (paid API)",
    node: (pos) => ({
      type: "@n8n/n8n-nodes-langchain.lmChatAnthropic", typeVersion: 1.3, position: pos,
      parameters: { model: { __rl: true, mode: "id", value: "claude-opus-5-5" }, options: { maxTokensToSample: 8192 } },
      credentials: { anthropicApi: { id: "REPLACE_ANTHROPIC_CREDENTIAL", name: "Anthropic account" } },
    }),
  },
};

function build(providerKey) {
const PROVIDER = PROVIDERS[providerKey];

const id = (name) => {
  const h = createHash("sha1").update("jobpilot:" + name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const ENV = `const E = (() => { try { return $env; } catch (e) { return {}; } })();`;

const code = {
  verify: `${ENV}
const body = ($input.first().json.body) || {};
const fail = (m) => { throw new Error('JobPilot payload rejected: ' + m); };
if (!/^[a-f0-9]{24}$/.test(String(body.searchId || ''))) fail('searchId');
if (!body.preferences || typeof body.preferences.function !== 'string') fail('preferences');
if (!body.resume || !Array.isArray(body.resume.lines) || body.resume.lines.length === 0) fail('resume');
const appUrl = String(E.JOBPILOT_APP_URL || '').replace(/\\/$/, '');
// SSRF guard: only ever call back to our own app.
if (!appUrl || String(body.callbackUrl || '') !== appUrl + '/api/webhooks/n8n') fail('callbackUrl not allowed');
const lines = body.resume.lines.slice(0, 400).map((l) => String(l).slice(0, 500));
const limits = body.limits || {};
return [{ json: {
  searchId: body.searchId,
  userRef: String(body.userRef || '').slice(0, 32),
  preferences: body.preferences,
  lines,
  numbered: lines.map((l, i) => '[' + i + '] ' + l).join('\\n'),
  callbackUrl: body.callbackUrl,
  limits: { maxJobs: Math.min(Number(limits.maxJobs) || 60, 100), maxTailored: Math.min(Number(limits.maxTailored) || 12, 20) },
} }];`,

  plan: `${JOBLOGIC}
${ENV}
const REGISTRY = ${COMPANIES};
const ctx = $('Verify & Prepare').first().json;
const strat = $input.first().json.output || {};
const fallback = defaultQueries(ctx.preferences);
const keywords = (strat.keywords && strat.keywords.length ? strat.keywords : fallback.keywords).slice(0, 3);
const locations = (strat.locations && strat.locations.length ? strat.locations : fallback.locations).slice(0, 2);
const country = /^[a-z]{2}$/.test(strat.adzunaCountry || '') ? strat.adzunaCountry : 'in';
const enc = encodeURIComponent;
const out = [];
for (const c of selectCompanies(REGISTRY, ctx.preferences, 40)) {
  const url = c.ats === 'greenhouse' ? 'https://boards-api.greenhouse.io/v1/boards/' + c.token + '/jobs?content=true'
    : c.ats === 'lever' ? 'https://api.lever.co/v0/postings/' + c.token + '?mode=json'
    : 'https://api.ashbyhq.com/posting-api/job-board/' + c.token + '?includeCompensation=true';
  out.push({ json: { source: c.ats, company: c.name, method: 'GET', url, body: {} } });
}
if (ctx.preferences.remote !== 'onsite') {
  for (const k of keywords) out.push({ json: { source: 'remotive', method: 'GET', url: 'https://remotive.com/api/remote-jobs?limit=100&search=' + enc(k), body: {} } });
  out.push({ json: { source: 'remoteok', method: 'GET', url: 'https://remoteok.com/api', body: {} } });
}
if (E.ADZUNA_APP_ID && E.ADZUNA_APP_KEY) {
  for (const k of keywords) for (const l of locations) {
    out.push({ json: { source: 'adzuna', method: 'GET', url: 'https://api.adzuna.com/v1/api/jobs/' + country + '/search/1?app_id=' + enc(E.ADZUNA_APP_ID) + '&app_key=' + enc(E.ADZUNA_APP_KEY) + '&results_per_page=50&max_days_old=30&what=' + enc(k) + '&where=' + enc(l), body: {} } });
  }
}
if (E.JOOBLE_API_KEY) {
  for (const k of keywords) for (const l of locations) out.push({ json: { source: 'jooble', method: 'POST', url: 'https://jooble.org/api/' + enc(E.JOOBLE_API_KEY), body: { keywords: k, location: l } } });
}
return out;`,

  normalize: `${JOBLOGIC}
const ctx = $('Verify & Prepare').first().json;
const plans = $('Plan Source Requests').all();
const profile = $('Resume Analyst Agent').first().json.output || {};
const stats = { requests: plans.length, failed: 0, fetched: 0 };
const all = [];
$input.all().forEach((item, idx) => {
  const pi = item.pairedItem;
  const pIdx = (Array.isArray(pi) ? (pi[0] && pi[0].item) : (pi && pi.item));
  const plan = (plans[pIdx != null ? pIdx : idx] || {}).json || {};
  if (item.json.error || item.json.data == null) { stats.failed++; return; }
  let body;
  try { body = typeof item.json.data === 'string' ? JSON.parse(item.json.data) : item.json.data; } catch (e) { stats.failed++; return; }
  let jobs = [];
  switch (plan.source) {
    case 'greenhouse': jobs = normalizeGreenhouse(body, plan.company); break;
    case 'lever': jobs = normalizeLever(body, plan.company); break;
    case 'ashby': jobs = normalizeAshby(body, plan.company); break;
    case 'remotive': jobs = normalizeRemotive(body); break;
    case 'remoteok': jobs = normalizeRemoteOK(body); break;
    case 'adzuna': jobs = normalizeAdzuna(body); break;
    case 'jooble': jobs = normalizeJooble(body); break;
  }
  stats.fetched += jobs.length;
  for (const j of jobs) all.push(j);
});
const keywords = (profile.skills && profile.skills.length) ? profile.skills : [];
const ranked = rankJobs(all, ctx.preferences, keywords, Math.min(ctx.limits.maxJobs, 40));
stats.ranked = ranked.length;
const matchBrief = ranked.map((j, i) => i + ' | ' + j.title + ' | ' + j.company + ' | ' + (j.location || j.remote) + ' | ' + j.description.slice(0, 500).replace(/\\s+/g, ' ')).join('\\n');
const profileBrief = JSON.stringify({ skills: profile.skills || [], domains: profile.domains || [], seniority: profile.seniorityEstimate, years: profile.yearsExperience, strengths: (profile.strengths || []).map((s) => s.text) });
return [{ json: { ranked, stats, matchBrief, profileBrief } }];`,

  merge: `const ctx = $('Verify & Prepare').first().json;
const ranked = $('Normalize, Dedupe & Rank').first().json.ranked || [];
const res = ($input.first().json.output && $input.first().json.output.matches) || [];
const byI = new Map(res.map((m) => [m.i, m]));
const jobs = ranked.map((j, i) => {
  const m = byI.get(i);
  const score = m ? Math.round(0.65 * m.score + 0.35 * j.heuristic) : j.heuristic;
  return Object.assign({}, j, {
    score,
    matchReasons: (m && m.reasons && m.reasons.length ? m.reasons : j.heuristicReasons).slice(0, 4),
    gaps: (m && m.gaps) || [],
  });
}).sort((a, b) => b.score - a.score);
return jobs.map((j, i) => ({ json: Object.assign({}, j, {
  tailor: i < ctx.limits.maxTailored && j.score >= 55,
  jdExcerpt: j.description.slice(0, 3500),
}) }));`,

  attach: `const job = $('Worth Tailoring?').item.json;
const draft = ($('Resume Tailor Agent').item.json.output) || null;
const audit = $json.output || null;
let tailored;
if (draft && audit && audit.corrected && Array.isArray(audit.corrected.bullets) && audit.corrected.bullets.length) {
  tailored = { summary: audit.corrected.summary || '', bullets: audit.corrected.bullets, coverNote: audit.corrected.coverNote || '', factCheck: { passed: !!audit.passed, issues: (audit.issues || []).slice(0, 30) } };
} else if (draft && Array.isArray(draft.bullets)) {
  tailored = { summary: draft.summary || '', bullets: draft.bullets, coverNote: draft.coverNote || '', factCheck: { passed: false, issues: ['Independent fact check did not complete; review carefully.'] } };
}
const lineCount = $('Verify & Prepare').first().json.lines.length;
if (tailored) {
  tailored.bullets = tailored.bullets
    .map((b) => ({ text: String(b.text || '').slice(0, 600), sourceLines: (b.sourceLines || []).filter((n) => Number.isInteger(n) && n >= 0 && n < lineCount).slice(0, 6) }))
    .filter((b) => b.text.length >= 3 && b.sourceLines.length > 0)
    .slice(0, 30);
  if (!tailored.bullets.length) tailored = undefined;
}
return { json: Object.assign({}, job, { tailored }) };`,

  callback: `const ctx = $('Verify & Prepare').first().json;
const stats = $('Normalize, Dedupe & Rank').first().json.stats || {};
const seen = new Set();
const jobs = [];
for (const it of $input.all()) {
  const j = it.json;
  if (!j.url || !j.title || !j.company || seen.has(j.fingerprint)) continue;
  seen.add(j.fingerprint);
  jobs.push({
    source: j.source, sourceId: String(j.sourceId || '').slice(0, 200), title: j.title.slice(0, 200), company: j.company.slice(0, 200),
    location: (j.location || '').slice(0, 200), remote: j.remote || 'unknown', url: j.url, applyUrl: j.applyUrl || j.url,
    postedAt: j.postedAt, description: (j.description || '').slice(0, 8000), salary: j.salary ? String(j.salary).slice(0, 120) : undefined,
    score: Math.max(0, Math.min(100, Number(j.score) || 0)), matchReasons: (j.matchReasons || []).slice(0, 8), gaps: (j.gaps || []).slice(0, 8),
    tailored: j.tailored,
  });
}
jobs.sort((a, b) => b.score - a.score);
const payload = { searchId: ctx.searchId, status: 'completed', stats: Object.assign({}, stats, { returned: jobs.length, tailored: jobs.filter((j) => j.tailored).length }), jobs: jobs.slice(0, ctx.limits.maxJobs) };
return [{ json: { payloadString: JSON.stringify(payload), ts: String(Math.floor(Date.now() / 1000)), callbackUrl: ctx.callbackUrl } }];`,

  sheetRows: `const ctx = $('Verify & Prepare').first().json;
const now = new Date().toISOString();
return $input.all().map((it) => ({ json: {
  'Logged At': now, 'User Ref': ctx.userRef, 'Search ID': ctx.searchId, Score: it.json.score, Title: it.json.title, Company: it.json.company,
  Location: it.json.location, 'Work Mode': it.json.remote, Source: it.json.source, 'Tailored': it.json.tailored ? (it.json.tailored.factCheck && it.json.tailored.factCheck.passed ? 'Ready' : 'Review') : '',
  'Why It Matches': (it.json.matchReasons || []).join('; '), 'Apply URL': it.json.applyUrl || it.json.url, 'Posted': it.json.postedAt || '',
} }));`,

  pool: `const now = new Date().toISOString();
return $input.all().map((it) => ({ json: {
  fingerprint: it.json.fingerprint, source: it.json.source, title: it.json.title, company: it.json.company, location: it.json.location,
  remote: it.json.remote, url: it.json.url, postedAt: it.json.postedAt || null, lastSeenAt: now,
} }));`,
};

const nodes = [];
const connections = {};
const conn = (from, to, type = "main", fromIndex = 0, toIndex = 0) => {
  connections[from] ??= {};
  connections[from][type] ??= [];
  while (connections[from][type].length <= fromIndex) connections[from][type].push([]);
  connections[from][type][fromIndex].push({ node: to, type, index: toIndex });
};
const node = (name, type, typeVersion, position, parameters, extra = {}) => {
  nodes.push({ id: id(name), name, type, typeVersion, position, parameters, ...extra });
  return name;
};
const codeNode = (name, position, jsCode, mode = "runOnceForAllItems") =>
  node(name, "n8n-nodes-base.code", 2, position, { mode, jsCode });

const agent = (name, position, prompt) => {
  node(name, "@n8n/n8n-nodes-langchain.agent", 1.9, position, {
    promptType: "define",
    text: prompt.text,
    hasOutputParser: true,
    options: { systemMessage: prompt.system, maxIterations: 3 },
  }, { retryOnFail: true, maxTries: 3, waitBetweenTries: 20000, onError: "continueRegularOutput" }); // long waits ride out free-tier rate limits
  const mName = `${name} Model`;
  const spec = PROVIDER.node([position[0] - 80, position[1] + 220]);
  nodes.push({ id: id(mName), name: mName, ...spec });
  const m = mName;
  const p = node(`${name} Output`, "@n8n/n8n-nodes-langchain.outputParserStructured", 1.2, [position[0] + 120, position[1] + 220], {
    schemaType: "manual",
    inputSchema: JSON.stringify(prompt.schema, null, 2),
  });
  conn(m, name, "ai_languageModel");
  conn(p, name, "ai_outputParser");
  return name;
};

const sticky = (name, position, content, width = 420, height = 260, color = 7) =>
  node(name, "n8n-nodes-base.stickyNote", 1, position, { content, width, height, color });

// ---- Graph ----
sticky("About", [-660, -420], `## JobPilot multi-agent job search (LLM: ${PROVIDER.label})
Triggered by the JobPilot web app (webhook, Bearer token). Returns 200 immediately, then:
1. **Resume Analyst Agent** builds a factual profile from numbered resume lines.
2. **Search Strategist Agent** plans precise queries.
3. **Plan Source Requests** targets official/public sources only: Greenhouse, Lever, Ashby career APIs for selected companies, Remotive, RemoteOK, Adzuna, Jooble. LinkedIn/Naukri are not scraped (their terms forbid it).
4. **Normalize, Dedupe & Rank** (tested code) + **Match Analyst Agent** score fit.
5. **Resume Tailor Agent** rephrases/reorders real resume facts for top matches; **Fact Checker Agent** audits every claim. The app re-checks again.
6. Results go to Google Sheets, a MongoDB job pool, and back to the app (HMAC-signed). Nothing is ever submitted to employers from here.`, 560, 360, 4);
sticky("Setup", [-660, -30], `### Setup
Credentials: Header Auth (Authorization: Bearer <N8N_WEBHOOK_TOKEN>), ${PROVIDER.label} key, Google Sheets OAuth2, MongoDB.
n8n env: JOBPILOT_APP_URL, JOBPILOT_CALLBACK_SECRET, optional ADZUNA_APP_ID, ADZUNA_APP_KEY, JOOBLE_API_KEY. Set N8N_BLOCK_ENV_ACCESS_IN_NODE=false.
Google Sheet: set the document ID in "Log to Google Sheet"; sheet tab "Jobs".`, 560, 220, 6);

const W = node("JobPilot Search Webhook", "n8n-nodes-base.webhook", 2, [0, 0], {
  httpMethod: "POST",
  path: "jobpilot-search",
  authentication: "headerAuth",
  responseMode: "onReceived",
  options: { responseCode: 202 },
}, { webhookId: id("webhook-id"), credentials: { httpHeaderAuth: { id: "REPLACE_HEADER_AUTH_CREDENTIAL", name: "JobPilot Webhook Token" } } });
const V = codeNode("Verify & Prepare", [220, 0], code.verify);
const RA = agent("Resume Analyst Agent", [460, 0], PROMPTS.resumeAnalyst);
const SS = agent("Search Strategist Agent", [800, 0], PROMPTS.searchStrategist);
const P = codeNode("Plan Source Requests", [1120, 0], code.plan);
const F = node("Fetch Job Sources", "n8n-nodes-base.httpRequest", 4.2, [1340, 0], {
  method: "={{ $json.method }}",
  url: "={{ $json.url }}",
  sendHeaders: true,
  headerParameters: { parameters: [{ name: "Accept", value: "application/json" }, { name: "User-Agent", value: "JobPilot/1.0 (job matching; respects robots and API terms)" }] },
  sendBody: "={{ $json.method === 'POST' }}",
  specifyBody: "json",
  jsonBody: "={{ JSON.stringify($json.body) }}",
  options: {
    timeout: 20000,
    batching: { batch: { batchSize: 4, batchInterval: 1500 } },
    response: { response: { responseFormat: "text", outputPropertyName: "data" } },
  },
}, { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: "continueRegularOutput", alwaysOutputData: true });
const N = codeNode("Normalize, Dedupe & Rank", [1560, 0], code.normalize);
const MA = agent("Match Analyst Agent", [1800, 0], PROMPTS.matchAnalyst);
const M = codeNode("Merge Scores & Select", [2120, 0], code.merge);
const IF = node("Worth Tailoring?", "n8n-nodes-base.if", 2.2, [2340, 0], {
  conditions: {
    options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
    conditions: [{ id: id("cond-tailor"), leftValue: "={{ $json.tailor }}", rightValue: true, operator: { type: "boolean", operation: "true", singleValue: true } }],
    combinator: "and",
  },
  options: {},
});
const T = agent("Resume Tailor Agent", [2580, -200], PROMPTS.tailor);
const FC = agent("Fact Checker Agent", [2920, -200], PROMPTS.factChecker);
const A = codeNode("Attach Verified Tailoring", [3240, -200], code.attach, "runOnceForEachItem");
const C = node("Combine Results", "n8n-nodes-base.merge", 3.1, [3460, 0], { numberInputs: 2 });
const B = codeNode("Build Callback Payload", [3680, 0], code.callback);
const S = node("Sign Callback (HMAC)", "n8n-nodes-base.crypto", 1, [3900, 0], {
  action: "hmac",
  type: "SHA256",
  value: "={{ $json.ts }}.{{ $json.payloadString }}",
  dataPropertyName: "signature",
  secret: "={{ $env.JOBPILOT_CALLBACK_SECRET }}",
  encoding: "hex",
});
const CB = node("Send Results to JobPilot", "n8n-nodes-base.httpRequest", 4.2, [4120, 0], {
  method: "POST",
  url: "={{ $json.callbackUrl }}",
  sendHeaders: true,
  headerParameters: { parameters: [{ name: "x-jobpilot-timestamp", value: "={{ $json.ts }}" }, { name: "x-jobpilot-signature", value: "={{ $json.signature }}" }] },
  sendBody: true,
  contentType: "raw",
  rawContentType: "application/json",
  body: "={{ $json.payloadString }}",
  options: { timeout: 60000 },
}, { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 });
const SR = codeNode("Prepare Sheet Rows", [3680, 260], code.sheetRows);
const GS = node("Log to Google Sheet", "n8n-nodes-base.googleSheets", 4.5, [3900, 260], {
  operation: "append",
  documentId: { __rl: true, mode: "id", value: "REPLACE_WITH_GOOGLE_SHEET_ID" },
  sheetName: { __rl: true, mode: "name", value: "Jobs" },
  columns: { mappingMode: "autoMapInputData", value: {}, matchingColumns: [], schema: [] },
  options: {},
}, { onError: "continueRegularOutput", credentials: { googleSheetsOAuth2Api: { id: "REPLACE_GOOGLE_CREDENTIAL", name: "Google Sheets account" } } });
const PP = codeNode("Prepare Job Pool Docs", [3680, 460], code.pool);
const MG = node("Upsert MongoDB Job Pool", "n8n-nodes-base.mongoDb", 1.1, [3900, 460], {
  operation: "update",
  collection: "job_pool",
  updateKey: "fingerprint",
  fields: "fingerprint,source,title,company,location,remote,url,postedAt,lastSeenAt",
  upsert: true,
  options: {},
}, { onError: "continueRegularOutput", credentials: { mongoDb: { id: "REPLACE_MONGODB_CREDENTIAL", name: "MongoDB Atlas" } } });

conn(W, V); conn(V, RA); conn(RA, SS); conn(SS, P); conn(P, F); conn(F, N); conn(N, MA); conn(MA, M); conn(M, IF);
conn(IF, T, "main", 0); conn(T, FC); conn(FC, A); conn(A, C, "main", 0, 0); conn(IF, C, "main", 1, 1);
conn(C, B); conn(B, S); conn(S, CB);
conn(C, SR); conn(SR, GS);
conn(C, PP); conn(PP, MG);

const workflow = {
  name: `JobPilot · Multi-agent job search (${PROVIDER.label})`,
  nodes,
  connections,
  settings: { executionOrder: "v1", saveManualExecutions: true, saveDataErrorExecution: "all", saveDataSuccessExecution: "none", executionTimeout: 1800, callerPolicy: "workflowsFromSameOwner" },
  pinData: {},
  meta: { templateCredsSetupCompleted: false },
  tags: [],
};

writeFileSync(path.join(root, "n8n", PROVIDER.file), JSON.stringify(workflow, null, 2) + "\n");
console.log(`Wrote n8n/${PROVIDER.file} with ${nodes.length} nodes`);
}

for (const k of Object.keys(PROVIDERS)) build(k);
