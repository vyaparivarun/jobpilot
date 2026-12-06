# Architecture

## Request flow
1. User signs up, uploads a PDF resume (`POST /api/resume`). The server validates it, extracts text, splits it into numbered **fact lines** (contact details redacted) and stores the file, text and lines encrypted.
2. User saves preferences (`PUT /api/preferences`).
3. `POST /api/searches` creates a search record and calls the n8n webhook with preferences, fact lines, an opaque user ref, and the callback URL.
4. n8n runs five agents plus deterministic code (see the workflow's sticky notes) and posts results to `POST /api/webhooks/n8n` with an HMAC signature.
5. The app verifies the signature, validates the payload with zod, re-runs its own fact check on every tailored bullet, stores jobs (tailoring encrypted) and marks the search complete.
6. The dashboard lists jobs by status. The job drawer shows match reasons, gaps, the tailored resume with a word-level diff against the cited resume lines, and fact-check flags.
7. `POST /api/applications/approve` moves a batch to Approved (daily cap). Approved jobs show an Apply link to the employer's page; the user marks them Applied.
8. `GET /api/jobs/export` downloads an Excel workbook; n8n also appends every result to Google Sheets.

## Agents (n8n, Claude via the Anthropic node)
| Agent | Input | Output |
|---|---|---|
| Resume Analyst | numbered resume lines, goal | skills, domains, seniority, cited strengths |
| Search Strategist | profile, preferences | ≤4 role-title keywords, ≤3 locations, country |
| Match Analyst | profile, up to 40 pre-ranked jobs | 0-100 score, reasons, honest gaps per job |
| Resume Tailor | resume lines, one JD | summary, 6-10 bullets each citing source lines, cover note |
| Fact Checker | resume lines, tailored draft | pass/fail, issues, corrected draft |

Final score = 65% Match Analyst + 35% transparent heuristic (title/function, seniority, location/remote, skill overlap, recency). If any agent fails, the workflow degrades to heuristics instead of failing the run.

## Data model (MongoDB)
`users` (emailIndex unique, emailEnc, nameEnc, passwordHash, sessionVersion) · `resumes` (fileEnc, textEnc, linesEnc, sha256) · `preferences` · `searches` · `jobs` (unique per user+fingerprint, tailoredEnc) · `audit` · `rate_limits` (TTL) · `webhook_nonces` (TTL) · `job_pool` (written by n8n, public postings only).
