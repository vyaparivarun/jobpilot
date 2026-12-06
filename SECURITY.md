# Security

| Area | Control |
|---|---|
| Authentication | Email + password (bcrypt cost 12, strong-password policy), HS256 JWT in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, 7-day expiry. Server-side revocation via `sessionVersion` (logout invalidates stolen tokens). Constant-time login path for unknown emails, generic error message. |
| Authorization | Every query is scoped by the session's `userId`; ids are validated as ObjectIds (no operator injection). IDOR covered by tests. |
| CSRF | `SameSite=Lax` plus strict `Origin` check against `APP_URL` on every state-changing route. |
| Rate limiting | MongoDB-backed fixed windows (works across serverless instances): login per IP and per account, signup, upload, search (6/day), general API, webhook. `Retry-After` returned. |
| Uploads | PDF only; size cap before and after read (5 MB); extension, MIME and magic bytes must agree; `%%EOF` required; PDFs with JavaScript, launch actions, embedded files, RichMedia or XFA are rejected; max 10 pages; filename sanitised and never used as a path. |
| PII | Name, email, resume file, resume text, fact lines, brief and tailored resumes are encrypted field-by-field with AES-256-GCM (random IV, auth tag). Email lookup uses an HMAC blind index. Contact details are redacted from resume facts before they reach n8n or any LLM. n8n receives an opaque user reference, never the email. |
| Webhooks | App → n8n: Bearer token over HTTPS plus HMAC signature. n8n → app: HMAC-SHA256 over `timestamp.body`, 5-minute window, single-use (replay store with TTL), zod-validated payload, https-only URLs. n8n only calls back to `JOBPILOT_APP_URL` (SSRF guard). |
| Output safety | Excel export neutralises formula injection. React escapes all rendered text; job descriptions are stripped of HTML before storage. |
| Headers | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, permissions policy, COOP. `X-Powered-By` removed. |
| Secrets | All secrets in environment variables, validated at startup (`src/lib/env.ts`). Nothing secret is committed; the n8n JSON is scanned for secrets in CI. |
| Privacy | Users can download their resume and delete their account, which removes every stored document. |
| Abuse prevention | Human approval for every application batch, daily approval cap, single concurrent search per user. |

Known limits: CSP allows inline scripts (required by Next.js without nonces); moving to nonce-based CSP is a follow-up. Report issues privately to the repository owner.
