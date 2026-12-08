# JobPilot

AI job search copilot. A user uploads a resume and says what they want (job type, function, seniority, locations, remote preference, target industries and companies, plus a one-line brief). A multi-agent pipeline built into the app finds matching roles from official and public job sources, scores them, and writes a tailored resume for the best matches that only rephrases and reorders real resume facts. The user reviews each match with a line-by-line diff and approves a batch; approved jobs link straight to the employer's application page.

- **Frontend + API:** Next.js 16 (App Router) on Vercel, Microsoft **Fluent 2** design system (`@fluentui/react-components` v9)
- **Auth:** Google sign-in only, via Firebase Authentication (Spark/free plan); the server verifies Firebase ID tokens itself and issues its own HttpOnly session
- **Brain:** five AI agents that run inside the app as short, resumable steps (`src/lib/pipeline.ts`), so no separate workflow server is needed. The LLM is swappable: **Google Gemini free tier** by default, **Groq free tier** as an alternative (`LLM_PROVIDER`). With no key, search still runs on transparent heuristics
- **Data:** MongoDB Atlas (app data, encrypted PII) + Excel export (opens in Google Sheets)

## Architecture

```
Browser ──► Next.js on Vercel ──► MongoDB Atlas
  │  POST /api/searches            (users, resumes*, preferences, searches, jobs*, audit, rate_limits)   * = AES-256-GCM encrypted fields
  │  POST /api/searches/:id/step   (repeated while the tab is open; daily cron resumes the rest)
  ▼
 Search state machine, one lock-protected slice per call (fits Vercel Hobby's 60 s limit)
  ├─ profile  Resume Analyst agent
  ├─ plan     Search Strategist agent
  ├─ fetch    Greenhouse / Lever / Ashby boards, Remotive, RemoteOK, Adzuna, Jooble (12 requests per slice)
  ├─ rank     normalise, dedupe, heuristic score ─► Match Analyst agent (65/35 blend)
  ├─ tailor   per top job: Resume Tailor agent ─► Fact Checker agent ─► server fact check
  └─ finalize
 Free-tier rate limit? The search records when to retry and continues; it never fails because of quota.
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/SOURCES.md`](docs/SOURCES.md) and [`SECURITY.md`](SECURITY.md).

## Design choices worth knowing

- **Sources that allow it.** Company career APIs (Greenhouse, Lever, Ashby) and job APIs (Adzuna, Jooble, Remotive, RemoteOK). LinkedIn and Naukri prohibit scraping and automated applying in their terms, so the app links out to them instead of scraping.
- **No invented experience.** Tailoring cites the resume line behind every bullet. An LLM Fact Checker agent audits it, then the app independently re-checks numbers, proper nouns, and overlap (`src/lib/factCheck.ts`) and flags anything unsupported in the UI.
- **Human approval for every application.** Approvals are batched; there is no daily limit unless `DAILY_APPROVAL_CAP` is set. Nothing is auto-submitted.
- **No guarantees.** The product improves reach and quality of applications; it does not promise interviews.

## Local development

```bash
cp .env.example .env.local   # fill in values; generate keys with the command in the file
npm install
npm run dev
```

## Tests

```bash
npm test                 # unit tests; the end-to-end suite (incl. the full agent pipeline with a scripted LLM) runs when MongoDB is reachable
MONGODB_TEST_URI=mongodb://localhost:27017 npm test   # full end-to-end API scenarios
```

CI (`.github/workflows/ci.yml`) runs typecheck, all tests against a MongoDB service container, a production build and `npm audit`.

## Autofill extension (free, Chrome)

`extension/` is a Manifest V3 Chrome extension, packed into `public/jobpilot-extension.zip` at build time and offered on the Profile tab. It runs only on Greenhouse, Lever and Ashby application pages. When the user clicks **Fill application** it fetches that job's apply pack (contact details, application details, cover note and a tailored resume PDF built from resume facts only), fills the matching fields, attaches the PDF, and highlights required questions it left for the user. It never clicks Submit. It pairs with the app through a revocable token (`jpx_…`, stored only as a hash). Install with "Load unpacked"; publishing to the Chrome Web Store costs a one-time $5 fee, so it isn't published.

## Daily automatic search

Opted-in users (Preferences → "Search for new jobs automatically every morning", on by default) get a fresh search each morning. The Vercel cron starts it at 07:00 IST and the free GitHub Actions workflow `Daily job search` drives it to completion. Both need the same `CRON_SECRET`: set it in Vercel (Sensitive) and as a GitHub Actions repository secret.

## Turning on the AI agents (free)

1. Create a free Gemini API key at https://aistudio.google.com/apikey.
2. In Vercel → Project → Settings → Environment Variables, add `GEMINI_API_KEY` (mark it Sensitive) and redeploy.
3. Optional: `GEMINI_MODEL` (default `gemini-3-flash-preview`); or `LLM_PROVIDER=groq` with `GROQ_API_KEY`; free `ADZUNA_APP_ID`/`ADZUNA_APP_KEY` and `JOOBLE_API_KEY` for more India listings; `CRON_SECRET` to enable the daily backstop cron.

Agent prompts live in `src/lib/agents/agents.ts`; job sources and scoring in `src/lib/jobs/`.

## Running at zero cost

| Piece | Free option | Limits to know |
|---|---|---|
| Hosting | Vercel Hobby | Personal, non-commercial use only. |
| Database | MongoDB Atlas M0 | 512 MB storage. |
| Sign-in | Firebase Auth (Spark) | Google sign-in is free. |
| LLM | Gemini API free tier or Groq free tier | Per-minute and per-day request caps; a search makes about 15 calls, tailors at most 6 resumes, and pauses and resumes on rate limits. On Gemini's free tier Google may use prompts to improve its products; contact details are redacted from resume facts before they are sent. |
| Background work | Browser-driven steps + one daily Vercel cron | Hobby cron runs once a day, so keep the tab open while a search runs (a few minutes). |
| Job APIs | Greenhouse, Lever, Ashby, Remotive, RemoteOK (no key); Adzuna, Jooble (free keys) | Light, polite usage. |
