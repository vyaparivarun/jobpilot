// Job source normalisers, dedupe and transparent ranking. Pure functions, no I/O.

export function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export function detectRemote(text) {
  const t = String(text || "").toLowerCase();
  if (/\bhybrid\b/.test(t)) return "hybrid";
  if (/\bremote\b|work from home|wfh|anywhere/.test(t)) return "remote";
  if (/\bon-?site\b|in office|in-office/.test(t)) return "onsite";
  return "unknown";
}

export function httpsOnly(url) {
  if (!url) return undefined;
  const u = String(url).trim();
  if (u.startsWith("https://")) return u;
  if (u.startsWith("http://")) return "https://" + u.slice(7);
  return undefined;
}

function safeIso(v) {
  if (!v) return undefined;
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function job(fields) {
  const description = stripHtml(fields.description || "").slice(0, 20000);
  const remote = fields.remote && fields.remote !== "unknown" ? fields.remote : detectRemote([fields.location, fields.title, description.slice(0, 600)].join(" "));
  return {
    source: fields.source,
    sourceId: String(fields.sourceId || fields.url || ""),
    title: String(fields.title || "").trim(),
    company: String(fields.company || "").trim(),
    location: String(fields.location || "").trim(),
    remote,
    url: httpsOnly(fields.url),
    applyUrl: httpsOnly(fields.applyUrl || fields.url),
    postedAt: safeIso(fields.postedAt),
    description,
    salary: fields.salary || undefined,
  };
}

// ---------- Source normalisers (official / public endpoints only) ----------

// GET https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true
export function normalizeGreenhouse(body, company) {
  return (body && body.jobs ? body.jobs : []).map((j) =>
    job({
      source: "greenhouse",
      sourceId: j.id,
      title: j.title,
      company: company,
      location: j.location && j.location.name,
      url: j.absolute_url,
      postedAt: j.updated_at,
      description: j.content,
    }),
  );
}

// GET https://api.lever.co/v0/postings/{site}?mode=json
export function normalizeLever(body, company) {
  return (Array.isArray(body) ? body : []).map((j) =>
    job({
      source: "lever",
      sourceId: j.id,
      title: j.text,
      company: company,
      location: (j.categories && (j.categories.location || (j.categories.allLocations || []).join(", "))) || "",
      remote: j.workplaceType === "remote" ? "remote" : j.workplaceType === "hybrid" ? "hybrid" : j.workplaceType === "on-site" ? "onsite" : "unknown",
      url: j.hostedUrl,
      applyUrl: j.applyUrl,
      postedAt: j.createdAt,
      description: [j.descriptionPlain || j.description, ...(j.lists || []).map((l) => l.text + "\n" + stripHtml(l.content)), j.additionalPlain].filter(Boolean).join("\n"),
    }),
  );
}

// GET https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true
export function normalizeAshby(body, company) {
  return (body && body.jobs ? body.jobs : []).map((j) =>
    job({
      source: "ashby",
      sourceId: j.id || j.jobUrl,
      title: j.title,
      company: company,
      location: j.location || "",
      remote: j.isRemote ? "remote" : j.workplaceType === "Hybrid" ? "hybrid" : "unknown",
      url: j.jobUrl,
      applyUrl: j.applyUrl,
      postedAt: j.publishedAt,
      description: j.descriptionPlain || j.descriptionHtml,
      salary: j.compensation && j.compensation.compensationTierSummary,
    }),
  );
}

// GET https://remotive.com/api/remote-jobs?search=... (attribution + link back required by Remotive)
export function normalizeRemotive(body) {
  return (body && body.jobs ? body.jobs : []).map((j) =>
    job({
      source: "remotive",
      sourceId: j.id,
      title: j.title,
      company: j.company_name,
      location: j.candidate_required_location,
      remote: "remote",
      url: j.url,
      postedAt: j.publication_date,
      description: j.description,
      salary: j.salary,
    }),
  );
}

// GET https://remoteok.com/api (first element is a legal notice; attribution required)
export function normalizeRemoteOK(body) {
  return (Array.isArray(body) ? body : [])
    .filter((j) => j && j.id && j.position)
    .map((j) =>
      job({
        source: "remoteok",
        sourceId: j.id,
        title: j.position,
        company: j.company,
        location: j.location || "Remote",
        remote: "remote",
        url: j.url,
        applyUrl: j.apply_url,
        postedAt: j.date,
        description: j.description,
        salary: j.salary_min ? j.salary_min + "-" + j.salary_max + " USD" : undefined,
      }),
    );
}

// GET https://api.adzuna.com/v1/api/jobs/{country}/search/{page}?app_id&app_key&what&where
export function normalizeAdzuna(body) {
  return (body && body.results ? body.results : []).map((j) =>
    job({
      source: "adzuna",
      sourceId: j.id,
      title: j.title,
      company: j.company && j.company.display_name,
      location: j.location && j.location.display_name,
      url: j.redirect_url,
      postedAt: j.created,
      description: j.description,
      salary: j.salary_min ? Math.round(j.salary_min) + "-" + Math.round(j.salary_max || j.salary_min) : undefined,
    }),
  );
}

// POST https://jooble.org/api/{key} {keywords, location}
export function normalizeJooble(body) {
  return (body && body.jobs ? body.jobs : []).map((j) =>
    job({
      source: "jooble",
      sourceId: j.id,
      title: j.title,
      company: j.company,
      location: j.location,
      remote: j.type && /remote/i.test(j.type) ? "remote" : "unknown",
      url: j.link,
      postedAt: j.updated,
      description: j.snippet,
      salary: j.salary,
    }),
  );
}

// ---------- Matching ----------

export function normText(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9+#]+/g, " ").replace(/\s+/g, " ").trim();
}

export function fingerprint(j) {
  const title = normText(j.title).replace(/\b(sr|senior|jr|junior|i{1,3}|iv|1|2|3)\b/g, "").replace(/\s+/g, " ").trim();
  return normText(j.company) + "|" + title + "|" + normText(String(j.location || "").split(/[,;/]/)[0]);
}

export function dedupe(jobs) {
  const seen = new Map();
  const rank = { greenhouse: 5, lever: 5, ashby: 5, adzuna: 3, jooble: 2, remotive: 4, remoteok: 4, himalayas: 4, weworkremotely: 4 };
  for (const j of jobs) {
    if (!j || !j.title || !j.company || !j.url) continue;
    const fp = fingerprint(j);
    const prev = seen.get(fp);
    // Prefer direct ATS postings over aggregators; then the longer description.
    if (!prev || (rank[j.source] || 0) > (rank[prev.source] || 0) || ((rank[j.source] || 0) === (rank[prev.source] || 0) && j.description.length > prev.description.length)) {
      seen.set(fp, Object.assign({}, j, { fingerprint: fp }));
    }
  }
  return Array.from(seen.values());
}

export const FUNCTION_SYNONYMS = {
  "product management": ["product manager", "apm", "associate product manager", "product owner", "product lead", "pm "],
  "product": ["product manager", "apm", "associate product manager", "product owner", "product analyst"],
  "operations": ["operations", "ops ", "program manager", "business operations", "strategy & operations"],
  "program management": ["program manager", "tpm", "technical program manager", "project manager"],
  "data": ["data analyst", "data scientist", "analytics", "business intelligence", "bi "],
  "engineering": ["engineer", "developer", "sde", "software"],
  "marketing": ["marketing", "growth", "brand", "performance marketing"],
  "sales": ["sales", "account executive", "business development", "bdr", "sdr"],
  "customer success": ["customer success", "account manager", "customer experience", "support"],
};

export function functionTerms(fn) {
  const key = normText(fn);
  const terms = new Set([key]);
  for (const k of Object.keys(FUNCTION_SYNONYMS)) {
    if (key.includes(k) || k.includes(key)) FUNCTION_SYNONYMS[k].forEach((t) => terms.add(t.trim()));
  }
  return Array.from(terms).filter(Boolean);
}

const SENIORITY_WORDS = {
  entry: { good: ["associate", "junior", "entry", "graduate", "apm", " i "], bad: ["senior", "staff", "principal", "director", "head", "vp", "lead"] },
  associate: { good: ["associate", "apm", " ii ", "product manager"], bad: ["staff", "principal", "director", "head of", "vp", "vice president"] },
  mid: { good: ["manager", " ii ", " iii "], bad: ["intern", "director", "vp", "principal"] },
  senior: { good: ["senior", "sr", "lead"], bad: ["intern", "junior", "associate", "entry"] },
  lead: { good: ["lead", "principal", "staff", "head", "director"], bad: ["intern", "junior", "associate"] },
};

export function locationMatches(jobLoc, remote, prefs) {
  const jl = normText(jobLoc);
  if (prefs.remote === "remote") return remote === "remote";
  const locs = (prefs.locations || []).map(normText);
  const hit = locs.some((l) => l && (jl.includes(l) || (l === "delhi" && /gurgaon|gurugram|noida|ncr|new delhi/.test(jl)) || (l === "ncr" && /delhi|gurgaon|gurugram|noida/.test(jl))));
  if (prefs.remote === "onsite") return hit;
  if (prefs.remote === "hybrid") return hit && remote !== "remote" ? true : hit;
  return hit || remote === "remote";
}

/**
 * Transparent 0-100 heuristic used to pre-rank before the LLM Matcher agent.
 * Weights: function/title 35, seniority 15, location/remote 20, resume keyword overlap 20, recency 10.
 */
export function heuristicScore(j, prefs, resumeKeywords) {
  const title = " " + normText(j.title) + " ";
  const desc = normText(j.description);
  let score = 0;
  const reasons = [];

  const terms = functionTerms(prefs.function).concat((prefs.brief || "").length ? [] : []);
  if (terms.some((t) => title.includes(t))) { score += 35; reasons.push("Title matches " + prefs.function); }
  else if (terms.some((t) => desc.includes(t))) { score += 12; }

  const sw = SENIORITY_WORDS[prefs.seniority || "associate"];
  if (sw) {
    if (sw.bad.some((w) => title.includes(w))) score -= 15;
    else { score += sw.good.some((w) => title.includes(w)) ? 15 : 8; }
  }

  if (locationMatches(j.location, j.remote, prefs)) { score += 20; reasons.push("Location fits (" + (j.location || j.remote) + ")"); }
  else score -= 20;

  const kws = (resumeKeywords || []).map(normText).filter((k) => k.length > 2);
  if (kws.length) {
    const hits = kws.filter((k) => desc.includes(k));
    score += Math.round(20 * Math.min(1, hits.length / Math.max(6, kws.length * 0.35)));
    if (hits.length) reasons.push("Mentions your skills: " + hits.slice(0, 4).join(", "));
  }

  if (j.postedAt) {
    const days = (Date.now() - new Date(j.postedAt).getTime()) / 86400000;
    score += days <= 7 ? 10 : days <= 21 ? 6 : days <= 45 ? 3 : 0;
  }

  const ex = (prefs.excludeKeywords || []).map(normText).filter(Boolean);
  if (ex.some((k) => title.includes(k) || desc.includes(k))) score = Math.min(score, 5);

  const inds = (prefs.targetCompanies || []).map(normText);
  if (inds.includes(normText(j.company))) { score += 5; reasons.push("Target company"); }

  return { score: Math.max(0, Math.min(100, score)), reasons: reasons };
}

export function rankJobs(jobs, prefs, resumeKeywords, limit) {
  return dedupe(jobs)
    .map((j) => { const r = heuristicScore(j, prefs, resumeKeywords); return Object.assign({}, j, { heuristic: r.score, heuristicReasons: r.reasons }); })
    .filter((j) => j.heuristic >= 30)
    .sort((a, b) => b.heuristic - a.heuristic)
    .slice(0, limit || 60);
}

/** Fallback query plan if the Query Planner agent is unavailable. */
export function defaultQueries(prefs) {
  const base = [prefs.function].concat(functionTerms(prefs.function).slice(1, 3));
  const uniq = Array.from(new Set(base.map((s) => String(s).trim()).filter(Boolean))).slice(0, 3);
  return { keywords: uniq, locations: (prefs.locations || []).slice(0, 3) };
}

/** Selects companies from the registry for ATS polling: user targets first, then industry matches. */
export function selectCompanies(registry, prefs, max) {
  const targets = (prefs.targetCompanies || []).map(normText);
  const inds = (prefs.industries || []).map(normText);
  const scored = registry.map((c) => {
    let s = 0;
    if (targets.some((t) => normText(c.name).includes(t) || t.includes(normText(c.name)))) s += 100;
    if (inds.some((i) => (c.industries || []).map(normText).some((ci) => ci.includes(i) || i.includes(ci)))) s += 10;
    if ((c.regions || []).some((r) => (prefs.locations || []).map(normText).some((l) => normText(r).includes(l) || l.includes(normText(r))))) s += 5;
    return { c: c, s: s };
  });
  return scored.sort((a, b) => b.s - a.s).slice(0, max || 40).map((x) => x.c);
}

// Himalayas official API (https://himalayas.app/docs/remote-jobs-api). Apply must use applicationLink.
export function normalizeHimalayas(body) {
  return (body && body.jobs ? body.jobs : []).map((j) => {
    const sal = j.minSalary ? [j.minSalary, j.maxSalary || j.minSalary].map((n) => Math.round(n)).join("-") + " " + (j.currency || "") + (j.salaryPeriod ? "/" + j.salaryPeriod : "") : undefined;
    return job({
      source: "himalayas",
      sourceId: j.guid || j.applicationLink,
      title: j.title,
      company: j.companyName,
      location: (j.locationRestrictions || []).length ? j.locationRestrictions.join(", ") : "Worldwide",
      remote: "remote",
      url: j.applicationLink,
      postedAt: j.pubDate ? j.pubDate * 1000 : undefined,
      description: j.description || j.excerpt,
      salary: sal ? sal.trim() : undefined,
    });
  });
}

function xmlText(block, tag) {
  const m = block.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  if (!m) return "";
  const raw = m[1].trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) return cdata[1];
  return raw.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

// We Work Remotely public RSS (attribution: link back to WWR). Titles are "Company: Role".
export function normalizeWeWorkRemotely(xml) {
  const items = String(xml || "").match(/<item>[\s\S]*?<\/item>/gi) || [];
  return items.map((it) => {
    const full = xmlText(it, "title");
    const idx = full.indexOf(":");
    const company = idx > 0 ? full.slice(0, idx).trim() : "";
    const title = idx > 0 ? full.slice(idx + 1).trim() : full.trim();
    const link = xmlText(it, "link") || xmlText(it, "guid");
    return job({
      source: "weworkremotely",
      sourceId: xmlText(it, "guid") || link,
      title: title,
      company: company,
      location: xmlText(it, "region") || "Remote",
      remote: "remote",
      url: link,
      postedAt: xmlText(it, "pubDate") || undefined,
      description: xmlText(it, "description"),
    });
  });
}

const WWR_CATEGORIES = [
  [/product/, "remote-product-jobs"],
  [/design|ux|ui/, "remote-design-jobs"],
  [/sales|marketing|growth|business development/, "remote-sales-and-marketing-jobs"],
  [/devops|sre|infrastructure|platform/, "remote-devops-sysadmin-jobs"],
  [/engineer|developer|software|programming/, "remote-programming-jobs"],
  [/support|customer success/, "remote-customer-support-jobs"],
  [/finance|operations|program|project|management/, "remote-management-and-finance-jobs"],
];
export function wwrFeedFor(fn) {
  const f = normText(fn);
  for (const [re, slug] of WWR_CATEGORIES) if (re.test(f)) return "https://weworkremotely.com/categories/" + slug + ".rss";
  return "https://weworkremotely.com/remote-jobs.rss";
}
