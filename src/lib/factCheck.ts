/**
 * Deterministic anti-hallucination guard for tailored resumes.
 * The LLM agents in n8n are instructed to only rephrase; this re-verifies independently on the server:
 *  1. Every tailored bullet must cite at least one real source line.
 *  2. Every number/percent/currency figure must appear in the cited source lines.
 *  3. Every capitalised term / tool / proper noun must appear somewhere in the original resume.
 *  4. Bullets that introduce many new content words relative to their sources are flagged.
 */
export interface TailoredBullet {
  text: string;
  sourceLines: number[];
}
export interface FactIssue {
  bullet: number;
  kind: "missing-source" | "unsupported-number" | "unsupported-term" | "low-overlap";
  detail: string;
}

const STOP = new Set(
  "a an and the of to in for on with by at from as is are was were be been this that these those into over under via per across within using use used led lead drove drive own owned built build helped help worked work made make my our their its it i we".split(
    " ",
  ),
);

// Verbs and connective words that a rephrase may legitimately introduce.
const REPHRASE_ALLOWED = new Set(
  "managed delivered spearheaded launched improved increased reduced streamlined partnered collaborated coordinated oversaw directed designed developed implemented optimized optimised analysed analyzed enabled established created executed championed facilitated orchestrated scaled resolved handled supported achieved accelerated cut grew boosted ensured mentored trained guided owned driving leading managing delivering resulting result results while through across cross-functional stakeholders team teams end-to-end".split(
    " ",
  ),
);

function normalise(s: string) {
  return s.toLowerCase().replace(/[’']/g, "'");
}

export function extractNumbers(s: string): string[] {
  const out = s.match(/[$₹€£]?\d[\d,]*(?:\.\d+)?\s*(?:%|k|m|mn|bn|b|cr|crore|lakh|l|x|\+)?/gi) ?? [];
  return out.map((n) => n.toLowerCase().replace(/[\s,]/g, "").replace(/[$₹€£]/g, ""));
}

function numberSupported(n: string, sourceNums: Set<string>) {
  if (sourceNums.has(n)) return true;
  const bare = n.replace(/[^\d.]/g, "");
  for (const s of sourceNums) if (s.replace(/[^\d.]/g, "") === bare) return true;
  return false;
}

function capitalisedTerms(s: string): string[] {
  // Words that start upper-case mid-sentence, acronyms, and tech tokens like "SQL", "AWS", "Node.js", "C++"
  const tokens = s.match(/\b[A-Z][A-Za-z0-9+#.&-]{1,}\b/g) ?? [];
  const first = s.trim().split(/\s+/)[0];
  return tokens.filter((t, i) => !(i === 0 && t === first)).map((t) => t.replace(/[.,]$/, ""));
}

function contentWords(s: string) {
  return normalise(s)
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export function factCheckBullets(sourceLines: string[], bullets: TailoredBullet[]): FactIssue[] {
  const issues: FactIssue[] = [];
  const whole = normalise(sourceLines.join(" \n "));
  bullets.forEach((b, idx) => {
    const cited = b.sourceLines.map((i) => sourceLines[i]).filter((l): l is string => typeof l === "string");
    if (cited.length === 0) {
      issues.push({ bullet: idx, kind: "missing-source", detail: "Bullet does not cite any line from your resume" });
      return;
    }
    const citedText = cited.join(" ");
    const srcNums = new Set(extractNumbers(citedText));
    for (const n of extractNumbers(b.text)) {
      if (!numberSupported(n, srcNums)) issues.push({ bullet: idx, kind: "unsupported-number", detail: `"${n}" is not in the cited resume lines` });
    }
    for (const t of capitalisedTerms(b.text)) {
      if (!whole.includes(normalise(t)) && !REPHRASE_ALLOWED.has(normalise(t))) {
        issues.push({ bullet: idx, kind: "unsupported-term", detail: `"${t}" does not appear in your resume` });
      }
    }
    const src = new Set(contentWords(citedText));
    const words = contentWords(b.text);
    const novel = words.filter((w) => !src.has(w) && !REPHRASE_ALLOWED.has(w) && !whole.includes(w));
    if (words.length >= 6 && novel.length / words.length > 0.45) {
      issues.push({ bullet: idx, kind: "low-overlap", detail: `Introduces new claims not found in your resume: ${novel.slice(0, 5).join(", ")}` });
    }
  });
  return issues;
}
