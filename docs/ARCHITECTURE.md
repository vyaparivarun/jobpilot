# Architecture

## Request flow
1. User signs up, uploads a PDF resume (`POST /api/resume`). The server validates it, extracts text, splits it into numbered **fact lines** (contact details redacted) and stores the file, text and lines encrypted.
2. User saves one or more named search filters (`POST /api/filters`). Each filter is a set of preferences with its own searches and its own job list.
3. `POST /api/searches` creates a search in stage `profile`.
4. The dashboard calls `POST /api/searches/:id/step` until the search finishes. Each call takes a lock on the search document, runs a few short units of work (at most one LLM call each, 40 s timeout, inside Vercel Hobby's 60 s limit), saves progress and releases the lock. Stages: `profile` → `plan` → `fetch` → `rank` → `tailor` → `finalize`. Fetched jobs are pre-scored and parked in `search_candidates` (TTL) between steps. A daily cron (`/api/cron/advance`, `CRON_SECRET`) resumes searches whose tab was closed and times out anything older than a day.
5. Every job is validated with zod (https-only links) before storage; every tailored resume goes through the Fact Checker agent and then the server's own deterministic fact check before it is encrypted and saved.
6. The dashboard lists jobs by status. The job drawer shows match reasons, gaps, the tailored resume with a word-level diff against the cited resume lines, and fact-check flags.
7. `POST /api/applications/approve` moves a batch to Approved (daily cap). Approved jobs show an Apply link to the employer's page; the user marks them Applied.
8. `GET /api/jobs/export` downloads an Excel workbook (also opens in Google Sheets).

## Agents (in-app, Gemini free tier by default; Groq optional)
| Agent | Input | Output |
|---|---|---|
| Resume Analyst | numbered resume lines, goal | skills, domains, seniority, cited strengths |
| Search Strategist | profile, preferences | ≤4 role-title keywords, ≤3 locations, country |
| Match Analyst | profile, up to 40 pre-ranked jobs | 0-100 score, reasons, honest gaps per job |
| Resume Tailor | resume lines, one JD | summary, 6-10 bullets each citing source lines, cover note |
| Fact Checker | resume lines, tailored draft | pass/fail, issues, corrected draft |

Final score = 65% Match Analyst + 35% transparent heuristic (title/function, seniority, location/remote, skill overlap, recency). If an agent fails, that step falls back to heuristics instead of failing the run. If the free quota is exhausted, the search records `nextRunAt` and resumes; after repeated waits it finishes on heuristics. With no LLM key configured the whole search runs on heuristics and skips tailoring.

## Data model (MongoDB)
`users` (uidIndex unique, emailEnc, nameEnc, sessionVersion) · `resumes` (fileEnc, textEnc, linesEnc, sha256) · `filters` (named preferences, briefEnc, dailyAutoSearch, lastSearchId) · `searches` (filterId, stage, state, stats, lock, nextRunAt) · `search_candidates` (TTL, transient) · `jobs` (unique per user+filter+fingerprint, searchIds of every run that found it, tailoredEnc) · `audit` · `rate_limits` (TTL).

## Matching without AI

When no AI key is set, ranking is rule-based (`src/lib/jobs/logic.js`): the job title must contain the filter's function as a whole phrase, the location must fit (same city or metro, same country, or remote and open to the user's country; "Remote, US only" is excluded for a user in India), and titles above or below the chosen seniority are scored down. The same role posted for several places or by several feeds is shown once.
