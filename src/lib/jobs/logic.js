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

// GET https://api.smartrecruiters.com/v1/companies/{company}/postings  (public postings API)
export function normalizeSmartRecruiters(body, company) {
  return (body && Array.isArray(body.content) ? body.content : []).map((j) => {
    const loc = j.location || {};
    return job({
      source: "smartrecruiters",
      sourceId: j.id,
      title: j.name,
      company: company || (j.company && j.company.name),
      location: loc.fullLocation || [loc.city, loc.region, loc.country].filter(Boolean).join(", "),
      remote: loc.remote ? "remote" : loc.hybrid ? "hybrid" : "unknown",
      url: j.ref ? "https://jobs.smartrecruiters.com/" + encodeURIComponent((j.company && j.company.identifier) || "") + "/" + encodeURIComponent(j.id) : undefined,
      postedAt: j.releasedDate,
      description: [j.department && j.department.label, j.function && j.function.label, j.experienceLevel && j.experienceLevel.label].filter(Boolean).join(" · "),
    });
  });
}

// GET https://apply.workable.com/api/v1/widget/accounts/{account}  (public job widget feed)
export function normalizeWorkable(body, company) {
  return (body && Array.isArray(body.jobs) ? body.jobs : []).map((j) =>
    job({
      source: "workable",
      sourceId: j.shortcode || j.url,
      title: j.title,
      company: company || body.name,
      location: [j.city, j.state, j.country].filter(Boolean).join(", ") || (j.locations || []).map((l) => [l.city, l.country].filter(Boolean).join(", ")).join("; "),
      remote: j.telecommuting ? "remote" : "unknown",
      url: j.url || j.shortlink,
      applyUrl: j.application_url,
      postedAt: j.published_on || j.created_at,
      description: j.description || "",
    }),
  );
}

// GET https://{company}.recruitee.com/api/offers/  (public careers API)
export function normalizeRecruitee(body, company) {
  return (body && Array.isArray(body.offers) ? body.offers : []).map((j) =>
    job({
      source: "recruitee",
      sourceId: j.id,
      title: j.title,
      company: company || j.company_name,
      location: j.location || [j.city, j.country].filter(Boolean).join(", "),
      remote: j.remote ? "remote" : j.hybrid ? "hybrid" : "unknown",
      url: j.careers_url,
      applyUrl: j.careers_apply_url,
      postedAt: j.published_at || j.created_at,
      description: [j.description, j.requirements].filter(Boolean).join("\n"),
    }),
  );
}

// GET https://www.amazon.jobs/en/search.json  (the public search behind amazon.jobs)
export function normalizeAmazon(body) {
  return (body && Array.isArray(body.jobs) ? body.jobs : []).map((j) =>
    job({
      source: "amazon.jobs",
      sourceId: j.id_icims || j.id,
      title: j.title,
      company: "Amazon",
      location: j.normalized_location || j.location || "",
      url: j.job_path ? "https://www.amazon.jobs" + j.job_path : undefined,
      applyUrl: j.url_next_step,
      postedAt: j.posted_date ? String(j.posted_date).replace(/\s+/g, " ") : undefined,
      description: [j.description, j.basic_qualifications && "Basic qualifications:\n" + j.basic_qualifications, j.preferred_qualifications && "Preferred qualifications:\n" + j.preferred_qualifications].filter(Boolean).join("\n\n"),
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
  const rank = { greenhouse: 5, lever: 5, ashby: 5, smartrecruiters: 5, workable: 5, recruitee: 5, "amazon.jobs": 5, adzuna: 3, jooble: 2, remotive: 4, remoteok: 4, himalayas: 4, weworkremotely: 4 };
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
  "product management": ["product manager", "apm", "associate product manager", "product owner", "product lead", "product management", "pm"],
  "product": ["product manager", "apm", "associate product manager", "product owner", "product analyst"],
  "operations": ["operations", "ops", "program manager", "business operations", "strategy operations"],
  "program management": ["program manager", "tpm", "technical program manager", "project manager"],
  "data": ["data analyst", "data scientist", "analytics", "business intelligence", "bi"],
  "engineering": ["engineer", "developer", "sde", "software"],
  "marketing": ["marketing", "growth", "brand", "performance marketing"],
  "sales": ["sales", "account executive", "business development", "bdr", "sdr"],
  "customer success": ["customer success", "account manager", "customer experience", "support"],
};

export function functionTerms(fn) {
  const key = normText(fn);
  const terms = new Set([key]);
  for (const k of Object.keys(FUNCTION_SYNONYMS)) {
    if (key.includes(k) || k.includes(key)) FUNCTION_SYNONYMS[k].forEach((t) => terms.add(normText(t)));
  }
  return Array.from(terms).filter(Boolean);
}

/** Whole-word phrase match on normalised text ("pm" must not match "development"). */
export function hasPhrase(text, phrase) {
  const p = normText(phrase);
  if (!p) return false;
  return (" " + normText(text) + " ").includes(" " + p + " ");
}

const SENIORITY_WORDS = {
  entry: { good: ["associate", "junior", "jr", "entry level", "graduate", "apm", "intern", "i"], bad: ["senior", "sr", "staff", "principal", "director", "head", "vp", "vice president", "lead", "group", "chief", "manager ii", "ii", "iii"] },
  associate: { good: ["associate", "apm", "junior", "ii"], bad: ["senior", "sr", "staff", "principal", "director", "head", "vp", "vice president", "lead", "group", "chief", "iii", "iv"] },
  mid: { good: ["ii", "iii"], bad: ["intern", "director", "vp", "vice president", "principal", "chief", "head", "associate", "junior", "entry level"] },
  senior: { good: ["senior", "sr", "lead", "iii"], bad: ["intern", "junior", "jr", "associate", "entry level", "apm"] },
  lead: { good: ["lead", "principal", "staff", "head", "director", "group"], bad: ["intern", "junior", "jr", "associate", "entry level", "apm"] },
};

// ---------- Locations ----------
const METROS = [
  ["delhi", "new delhi", "delhi ncr", "ncr", "noida", "greater noida", "gurgaon", "gurugram", "ghaziabad", "faridabad"],
  ["mumbai", "navi mumbai", "thane", "bombay"],
  ["bangalore", "bengaluru"],
  ["hyderabad", "secunderabad"],
  ["chennai", "madras"],
  ["kolkata", "calcutta"],
  ["pune"],
  ["chandigarh", "mohali", "panchkula"],
];
const INDIA_CITIES = ["ahmedabad", "jaipur", "kochi", "cochin", "indore", "coimbatore", "thiruvananthapuram", "trivandrum", "lucknow", "bhubaneswar", "vadodara", "nagpur", "visakhapatnam", "surat", "mysore", "mysuru", "goa"].concat(...METROS);

/** Country -> words that identify it in a job location. Regions count as allowed for their members. */
const COUNTRIES = {
  india: { words: ["india", "in", "ind"].concat(INDIA_CITIES), regions: ["apac", "asia", "asia pacific", "south asia"] },
  us: { words: ["us", "usa", "united states", "united states of america", "america", "san francisco", "new york", "nyc", "seattle", "austin", "boston", "chicago", "los angeles", "phoenix", "denver", "atlanta"], regions: ["americas", "north america", "na"] },
  canada: { words: ["canada", "toronto", "vancouver", "montreal"], regions: ["americas", "north america", "na"] },
  uk: { words: ["uk", "united kingdom", "england", "london", "great britain", "gb", "scotland"], regions: ["europe", "emea", "eu"] },
  germany: { words: ["germany", "berlin", "munich"], regions: ["europe", "emea", "eu", "dach"] },
  france: { words: ["france", "paris"], regions: ["europe", "emea", "eu"] },
  spain: { words: ["spain", "madrid", "barcelona"], regions: ["europe", "emea", "eu"] },
  netherlands: { words: ["netherlands", "amsterdam"], regions: ["europe", "emea", "eu"] },
  ireland: { words: ["ireland", "dublin"], regions: ["europe", "emea", "eu"] },
  poland: { words: ["poland", "warsaw", "krakow"], regions: ["europe", "emea", "eu"] },
  portugal: { words: ["portugal", "lisbon"], regions: ["europe", "emea", "eu"] },
  brazil: { words: ["brazil", "sao paulo"], regions: ["latam", "latin america", "americas", "south america"] },
  mexico: { words: ["mexico"], regions: ["latam", "latin america", "americas"] },
  australia: { words: ["australia", "sydney", "melbourne"], regions: ["apac", "anz"] },
  singapore: { words: ["singapore"], regions: ["apac", "asia", "asia pacific", "sea"] },
  philippines: { words: ["philippines", "manila"], regions: ["apac", "asia", "sea"] },
  japan: { words: ["japan", "tokyo"], regions: ["apac", "asia"] },
  uae: { words: ["uae", "united arab emirates", "dubai", "abu dhabi"], regions: ["emea", "middle east", "mena"] },
  israel: { words: ["israel", "tel aviv"], regions: ["emea", "middle east"] },
};
const WORLDWIDE = ["anywhere", "worldwide", "global", "world", "anywhere in the world", "international", "earth"];
// Two-letter words that are too ambiguous to read as a country unless they stand alone.
const AMBIGUOUS = new Set(["in", "ind", "us", "na", "gb", "eu", "sea"]);

function countriesIn(jobLoc) {
  const parts = String(jobLoc || "")
    .toLowerCase()
    .split(/[,;()\-–/|·]+/)
    .map((s) => normText(s).replace(/\b(remote|only|based|eligible|hybrid|onsite|on site|office)\b/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const found = new Set();
  const regions = new Set();
  const all = normText(jobLoc);
  for (const [c, def] of Object.entries(COUNTRIES)) {
    for (const w of def.words) {
      if (AMBIGUOUS.has(w) ? parts.includes(w) : hasPhrase(all, w)) { found.add(c); break; }
    }
  }
  const regionWords = new Set(Object.values(COUNTRIES).flatMap((d) => d.regions));
  for (const r of regionWords) if (AMBIGUOUS.has(r) ? parts.includes(r) : hasPhrase(all, r)) regions.add(r);
  return { countries: found, regions, worldwide: WORLDWIDE.some((w) => hasPhrase(all, w)) };
}

/** Expands the user's locations: "Noida" also means Delhi NCR; the country is inferred when known. */
export function userGeo(prefs) {
  const locs = (prefs.locations || []).map(normText).filter(Boolean);
  const cities = new Set();
  const countries = new Set();
  for (const l of locs) {
    const metro = METROS.find((m) => m.some((c) => l === c || hasPhrase(l, c)));
    if (metro) metro.forEach((c) => cities.add(c));
    else if (!Object.keys(COUNTRIES).includes(l) && !Object.values(COUNTRIES).some((d) => d.words.includes(l) && l.length <= 3)) cities.add(l);
    for (const [c, def] of Object.entries(COUNTRIES)) {
      if (l === c || def.words.some((w) => !AMBIGUOUS.has(w) && (l === w || hasPhrase(l, w)))) countries.add(c);
    }
    if (l === "remote" || l === "anywhere") cities.delete(l);
  }
  for (const c of countries) cities.delete(c);
  return { cities: Array.from(cities), countries: Array.from(countries) };
}

/**
 * Where a job sits relative to the user.
 * city: in one of their cities (or the same metro), country: elsewhere in their country,
 * remote: remote and open to their country, none: anywhere else (including "Remote, US only").
 */
export function locationFit(job, prefs) {
  const geo = userGeo(prefs);
  const jl = String(job.location || "");
  const isRemote = job.remote === "remote" || /\b(remote|anywhere|worldwide|work from home|wfh|distributed)\b/i.test(jl);
  const cityHit = geo.cities.some((c) => hasPhrase(jl, c));
  const where = countriesIn(jl);
  const inCountry = geo.countries.some((c) => where.countries.has(c));
  const regionOk = geo.countries.some((c) => (COUNTRIES[c]?.regions || []).some((r) => where.regions.has(r)));
  const foreignOnly = where.countries.size > 0 && !inCountry && !regionOk;
  const remoteOpen = isRemote && !foreignOnly && (where.worldwide || inCountry || regionOk || where.countries.size === 0 && where.regions.size === 0 || geo.countries.length === 0);

  const mode = prefs.remote || "any";
  if (mode === "remote") return remoteOpen ? "remote" : "none";
  if (cityHit && !(mode === "onsite" && isRemote && !cityHit)) return "city";
  if (mode === "onsite") return inCountry && !isRemote ? "country" : "none";
  if (inCountry && !isRemote) return "country";
  if (remoteOpen) return "remote";
  return "none";
}

/** Kept for callers that only need yes/no. */
export function locationMatches(jobLoc, remote, prefs) {
  return locationFit({ location: jobLoc, remote }, prefs) !== "none";
}

const JOB_TYPE_WORDS = { internship: ["intern", "internship"], contract: ["contract", "contractor", "freelance", "temporary", "temp"], "part-time": ["part time", "part-time"] };

/**
 * Transparent 0-100 heuristic used when no AI is available and to pre-rank before the Match Analyst.
 * The title must match the function and the location must fit, otherwise the job is excluded.
 * Weights: title 40, seniority 15, location 25, resume overlap 12, recency 8, target company +10.
 */
export function heuristicScore(j, prefs, resumeKeywords) {
  const title = j.title || "";
  const desc = normText(j.description);
  const reasons = [];
  const out = (score, excluded) => ({ score: Math.max(0, Math.min(100, Math.round(score))), reasons, excluded: Boolean(excluded) });

  const terms = functionTerms(prefs.function);
  const titleHit = terms.find((t) => hasPhrase(title, t));
  if (!titleHit) return out(0, true);
  let score = 40;
  reasons.push("Title matches " + prefs.function);

  const sw = SENIORITY_WORDS[prefs.seniority || "associate"];
  if (sw) {
    const bad = sw.bad.find((w) => hasPhrase(title, w));
    if (bad) { score -= 25; reasons.push("Seniority looks different from " + (prefs.seniority || "associate")); }
    else score += sw.good.some((w) => hasPhrase(title, w)) ? 15 : 9;
  }

  const fit = locationFit(j, prefs);
  if (fit === "none") return out(0, true);
  if (fit === "city") { score += 25; reasons.push("In your city (" + (j.location || "").slice(0, 60) + ")"); }
  else if (fit === "remote") { score += 20; reasons.push("Remote, open to your location" + (j.location ? " (" + j.location.slice(0, 50) + ")" : "")); }
  else { score += 12; reasons.push("In your country, another city (" + (j.location || "").slice(0, 50) + ")"); }

  const kws = Array.from(new Set((resumeKeywords || []).map(normText).filter((k) => k.length > 1)));
  if (kws.length) {
    const hits = kws.filter((k) => hasPhrase(desc, k));
    score += Math.round(12 * Math.min(1, hits.length / Math.max(5, kws.length * 0.3)));
    if (hits.length) reasons.push("Mentions your skills: " + hits.slice(0, 5).join(", "));
  }

  if (j.postedAt) {
    const days = (Date.now() - new Date(j.postedAt).getTime()) / 86400000;
    score += days <= 7 ? 8 : days <= 21 ? 5 : days <= 45 ? 2 : 0;
  }

  const wantType = prefs.jobType || "full-time";
  for (const [type, words] of Object.entries(JOB_TYPE_WORDS)) {
    const says = words.some((w) => hasPhrase(title, w));
    if (says && type !== wantType) score -= 30;
  }

  if ((prefs.targetCompanies || []).map(normText).includes(normText(j.company))) { score += 10; reasons.push("Target company"); }

  const ex = (prefs.excludeKeywords || []).map(normText).filter(Boolean);
  if (ex.some((k) => hasPhrase(title, k) || hasPhrase(desc, k))) return out(Math.min(score, 5), true);

  return out(score, false);
}

/** Same role posted for several places or by several feeds: keep the best-scoring copy. */
function roleKey(j) {
  const t = normText(j.title).replace(/\b(sr|senior|remote|eligible|hybrid)\b/g, " ").replace(/\s+/g, " ").trim();
  return normText(j.company) + "|" + t;
}

export function rankJobs(jobs, prefs, resumeKeywords, limit) {
  const scored = dedupe(jobs)
    .map((j) => { const r = heuristicScore(j, prefs, resumeKeywords); return Object.assign({}, j, { heuristic: r.score, heuristicReasons: r.reasons, excluded: r.excluded }); })
    .filter((j) => !j.excluded && j.heuristic >= 30)
    .sort((a, b) => b.heuristic - a.heuristic);
  const seen = new Set();
  const out = [];
  for (const j of scored) {
    const k = roleKey(j);
    if (seen.has(k)) continue;
    seen.add(k);
    const { excluded, ...rest } = j;
    out.push(rest);
    if (out.length >= (limit || 60)) break;
  }
  return out;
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
