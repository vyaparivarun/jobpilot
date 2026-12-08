# Security

| Area | Control |
|---|---|
| Authentication | Google sign-in only (Firebase Auth). The server verifies the Firebase ID token against Google's public keys: RS256 signature, issuer/audience = our Firebase project, `sign_in_provider = google.com`, verified email, sign-in within 10 minutes. It then issues its own HS256 JWT in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie (7 days) and signs the browser out of Firebase. Server-side revocation via `sessionVersion`. No passwords are stored. |
| Authorization | Every query is scoped by the session's `userId`; ids are validated as ObjectIds (no operator injection). IDOR covered by tests. |
| CSRF | `SameSite=Lax` plus strict `Origin` check against `APP_URL` on every state-changing route. |
| Rate limiting | MongoDB-backed fixed windows (works across serverless instances): sign-in per IP, upload, search (6/day), general API. `Retry-After` returned. |
| Uploads | PDF only; size cap before and after read (5 MB); extension, MIME and magic bytes must agree; `%%EOF` required; PDFs with JavaScript, launch actions, embedded files, RichMedia or XFA are rejected; max 10 pages; filename sanitised and never used as a path. |
| PII | Name, email, resume file, resume text, fact lines, brief and tailored resumes are encrypted field-by-field with AES-256-GCM (random IV, auth tag). Accounts are looked up by an HMAC blind index of the Google uid. Contact details are redacted from resume facts before they reach any LLM; the user's email and name are never sent to the LLM or job sources. The intermediate AI profile and tailoring drafts stored between steps are encrypted too. |
| Background work | Search steps require the owner's session and same-origin request, and are lock-protected so concurrent calls can't double-run. The cron route requires `Authorization: Bearer $CRON_SECRET` (constant-time compare). Outbound fetches go only to a fixed list of job API hosts built server-side, with timeouts and a 15 MB response cap. LLM output is schema-validated and treated as untrusted; job descriptions are tagged as data in prompts (prompt-injection guard). |
| Browser extension | Host permissions limited to the JobPilot domain; content scripts only on Greenhouse/Lever/Ashby. Pairing token is random 256-bit, shown once, stored as SHA-256, revocable, and replaced on re-pairing; it lives in the extension's background worker and is never exposed to pages. Extension routes use Bearer auth only (no cookies, so no CSRF surface) and are scoped to the token's user (IDOR tested). The extension fills fields but never submits. |
| Output safety | Excel export neutralises formula injection. React escapes all rendered text; job descriptions are stripped of HTML before storage. |
| Headers | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, permissions policy, COOP. `X-Powered-By` removed. |
| Secrets | All secrets in environment variables, validated at startup (`src/lib/env.ts`). Nothing secret is committed. API keys for job sources are never stored in the database. |
| Privacy | Users can download their resume and delete their account, which removes every stored document. |
| Abuse prevention | Human approval for every application batch, optional daily approval cap, single concurrent search per user. |

Known limits: CSP allows inline scripts (required by Next.js without nonces); moving to nonce-based CSP is a follow-up. Report issues privately to the repository owner.
