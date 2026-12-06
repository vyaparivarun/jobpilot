# JobPilot

AI job search copilot. A user uploads a resume and says what they want (job type, function, seniority, locations, remote preference, target industries and companies, plus a one-line brief). A multi-agent **n8n** workflow finds matching roles from official and public job sources, scores them, and writes a tailored resume for the best matches that only rephrases and reorders real resume facts. The user reviews each match with a line-by-line diff and approves a batch; approved jobs link straight to the employer's application page.

- **Frontend + API:** Next.js 16 (App Router) on Vercel, Microsoft **Fluent 2** design system (`@fluentui/react-components` v9)
- **Auth:** Google sign-in only, via Firebase Authentication (Spark/free plan); the server verifies Firebase ID tokens itself and issues its own HttpOnly session
- **Brain:** n8n workflow, triggered by webhook, five AI agents. The LLM is swappable: `n8n/jobpilot-multi-agent.json` uses **Google Gemini (free tier)**, `.groq.json` uses **Groq (free tier)**, `.claude.json` uses the paid Anthropic API
- **Data:** MongoDB Atlas (app data, encrypted PII) + Google Sheets log + Excel export

## Architecture

```
Browser ──► Next.js (Vercel) ──► MongoDB Atlas
              │  ▲                (users, resumes*, preferences, searches, jobs*, audit, rate_limits)   * = AES-256-GCM encrypted fields
   Bearer +   │  │ HMAC-signed callback (timestamp + replay protection)
   HMAC       ▼  │
            n8n workflow
              ├─ Resume Analyst Agent ─► Search Strategist Agent
              ├─ Plan Source Requests (Greenhouse / Lever / Ashby boards, Remotive, RemoteOK, Adzuna, Jooble)
              ├─ Fetch (batched, retried, polite UA) ─► Normalize, Dedupe & Rank (unit-tested code)
              ├─ Match Analyst Agent ─► top N ─► Resume Tailor Agent ─► Fact Checker Agent
              └─► Google Sheet log · MongoDB job_pool · signed callback to the app (app re-runs its own fact check)
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/SOURCES.md`](docs/SOURCES.md) and [`SECURITY.md`](SECURITY.md).

## Design choices worth knowing

- **Sources that allow it.** Company career APIs (Greenhouse, Lever, Ashby) and job APIs (Adzuna, Jooble, Remotive, RemoteOK). LinkedIn and Naukri prohibit scraping and automated applying in their terms, so the app links out to them instead of scraping.
- **No invented experience.** Tailoring cites the resume line behind every bullet. An LLM fact-checker audits it in n8n, then the app independently re-checks numbers, proper nouns, and overlap (`src/lib/factCheck.ts`) and flags anything unsupported in the UI.
- **Human approval for every application.** Approvals are batched and capped per day (`DAILY_APPROVAL_CAP`, default 25). Nothing is auto-submitted.
- **No guarantees.** The product improves reach and quality of applications; it does not promise interviews.

## Local development

```bash
cp .env.example .env.local   # fill in values; generate keys with the command in the file
npm install
npm run dev
```

## Tests

```bash
npm test                 # unit + n8n pipeline simulation; DB suite runs when MongoDB is reachable
MONGODB_TEST_URI=mongodb://localhost:27017 npm test   # full end-to-end API scenarios
npm run validate:n8n     # rebuilds and validates the n8n workflow JSON
```

CI (`.github/workflows/ci.yml`) runs typecheck, all tests against a MongoDB service container, n8n validation, a production build and `npm audit`.

## n8n setup

1. Import `n8n/jobpilot-multi-agent.json`.
2. Create credentials: **Header Auth** (`Authorization` = `Bearer <N8N_WEBHOOK_TOKEN>`), your LLM key (**Google Gemini** from aistudio.google.com, or **Groq** from console.groq.com), **Google Sheets OAuth2**, **MongoDB**; select them on the nodes marked `REPLACE_…`. If the Gemini model id has been retired, pick a current free-tier model in each "… Model" node.
3. Set n8n env vars: `JOBPILOT_APP_URL`, `JOBPILOT_CALLBACK_SECRET` (same as the app's `N8N_CALLBACK_SECRET`), optional `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `JOOBLE_API_KEY`, and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`.
4. Create a Google Sheet with a tab named `Jobs` and paste its ID into **Log to Google Sheet**.
5. Activate the workflow and put its production webhook URL in the app's `N8N_WEBHOOK_URL`.

Edit agent prompts in `n8n/prompts.mjs` and job logic in `n8n/lib/`, then run `node scripts/build-n8n.mjs`.

## Running at zero cost

| Piece | Free option | Limits to know |
|---|---|---|
| Hosting | Vercel Hobby | Personal, non-commercial use only. |
| Database | MongoDB Atlas M0 | 512 MB storage. |
| Sign-in | Firebase Auth (Spark) | Google sign-in is free. |
| LLM | Gemini API free tier or Groq free tier | Per-minute and per-day request caps; the workflow tailors at most 6 resumes per search and waits/retries on rate limits. On Gemini's free tier Google may use prompts to improve its products; contact details are redacted from resume facts before they are sent. |
| n8n | Self-hosted Community Edition | n8n Cloud has no free plan. |
| Job APIs | Greenhouse, Lever, Ashby, Remotive, RemoteOK (no key); Adzuna, Jooble (free keys) | Light, polite usage. |
