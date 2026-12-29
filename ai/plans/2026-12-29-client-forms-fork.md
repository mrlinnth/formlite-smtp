# Client Forms Fork (SMTP, Uploads, Turnstile, Dokploy)
Branch: feature-client-forms-fork

## Goal
Adapt Formlite into a public, self-hosted Formspree replacement for team-managed client websites:
- Standard SMTP email via `nodemailer` (compatible with Resend `smtp.resend.com` and any SMTP provider).
- File uploads validated and attached to notification emails (5 MB/file, 10 MB total, 5 files max; images, PDF, Office/text docs).
- Server-side Cloudflare Turnstile verification via `TURNSTILE_SECRET_KEY`.
- Dokploy-ready Docker Compose deployment from GitHub with `.env.example` and clean `.gitignore`.

## Decisions
- Use `nodemailer@^8.0.11` and `@types/nodemailer@^8.0.2` (major v8 > 6 months old) instead of Mailgun or Resend SDK.
- Keep uploaded files in memory and attach them to notification emails only; record file metadata (`name`, `type`, `size`) in submission `data` JSON. Do not attach visitor files to auto-replies.
- Configure Cloudflare Turnstile globally via `TURNSTILE_SECRET_KEY` (no DB migration or per-form UI).
- Deploy via Docker Compose from GitHub behind Traefik/CloudFront (`expose` only, `/app/data` volume, Node `127.0.0.1` healthcheck).

## Assumptions
- `FROM_EMAIL` is the primary sender env var (with `SMTP_FROM_EMAIL` accepted as fallback).
- `SMTP_PORT` defaults to `465`; `SMTP_SECURE` defaults to `true` when port is `465`, else `false`.
- `BODY_SIZE_LIMIT=12M` in Docker/env allows 10 MB total uploads plus multipart framing under `@sveltejs/adapter-node`.
- When `TURNSTILE_SECRET_KEY` is unset, CAPTCHA checks are skipped so local dev and existing tests keep working.
- `XFF_DEPTH=2` in `.env.example` for CloudFront + Traefik.

## Phase 1: SMTP Email & Repo Hygiene [DONE]
### Tasks
- [ ] 1.1 Install `nodemailer@^8.0.11` in `dependencies` and `@types/nodemailer@^8.0.2` in `devDependencies`. Files: `package.json`, `package-lock.json`. Do: Run `npm install nodemailer@^8.0.11 && npm install -D @types/nodemailer@^8.0.2`.
- [ ] 1.2 Create pure SMTP config parser and header helper (no `$env` import so Node tests can import it directly). Files: `src/lib/smtp-config.ts`. Do: Export `SmtpConfig` (`host: string`, `port: number`, `secure: boolean`, `user?: string`, `pass?: string`, `fromEmail: string`), `parseSmtpConfig(envObj: Record<string, string | undefined>): SmtpConfig | null` (reads `SMTP_HOST`, `SMTP_PORT` default `465`, `SMTP_SECURE` `'true'`/`'false'` defaulting to `port === 465`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL` with fallback `SMTP_FROM_EMAIL`; returns `null` if `SMTP_HOST` or `fromEmail` is missing when `NODE_ENV !== 'production'`, throws descriptive `Error` in production), `buildFromHeader(fromEmail: string, fromName?: string): string`, and `extractEmailAddress(fromEmail: string): string`. Pattern: `src/lib/email-config.ts` and `src/lib/email.ts`.
- [ ] 1.3 Update `src/lib/email-config.ts` to use `parseSmtpConfig(env)`. Files: `src/lib/email-config.ts`. Do: Export `SmtpConfig`, `isDevelopment()`, `getSmtpConfig()`, `emailEnabled()`, `getFromEmailAddress()` (returns `extractEmailAddress(env.FROM_EMAIL || env.SMTP_FROM_EMAIL || '')`). Remove Mailgun types and env vars.
- [ ] 1.4 Replace Mailgun HTTP transport with `nodemailer` SMTP transport and attachment support in `src/lib/email.ts`. Files: `src/lib/email.ts`. Do: Add `EmailAttachment` (`filename: string`, `content: Buffer`, `contentType: string`) and optional `attachments?: EmailAttachment[]` to `EmailMessage`. Re-export `buildFromHeader` from `./smtp-config`. Lazily create and reuse a `nodemailer.Transporter` from `getSmtpConfig()` (passing `auth: { user, pass }` only when `user` or `pass` is set). Keep `logDevEmail` (also logging attachment count/names if present) and keep `sendEmail` and `sendToRecipients` signatures and return types compatible with all callers (`src/routes-app/s/[form_id]/+server.ts`, `src/lib/server/autoreply.ts`, `src/routes-app/(app)/workspaces/[workspaceId]/members/+page.server.ts`).
- [ ] 1.5 Replace `MAILGUN_FROM_EMAIL` in form settings server loader. Files: `src/routes-app/(app)/forms/[id]/+page.server.ts`. Do: Use `getFromEmailAddress()` from `$lib/email-config` instead of reading `env.MAILGUN_FROM_EMAIL`.
- [ ] 1.6 Add `.env.example` with placeholder values only. Files: `.env.example`. Do: Include `NODE_ENV`, `PORT`, `ORIGIN`, `DATABASE_PATH`, `BODY_SIZE_LIMIT`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL`, `TURNSTILE_SECRET_KEY`, `ADDRESS_HEADER`, `XFF_DEPTH`, `SUBMISSION_RATE_LIMIT_PER_IP`, `SUBMISSION_RATE_LIMIT_PER_FORM`, `AUTOREPLY_LIMIT_PER_RECIPIENT`, and commented optional `TRUSTED_ORIGINS` / `OIDC_*`. Include a Resend SMTP comment showing `smtp.resend.com`, port `465`, user `resend`, pass `re_your_api_key`.
- [ ] 1.7 Add unit tests for SMTP config parsing and `buildFromHeader`, and wire into `package.json`. Files: `tests/smtp-config.test.ts`, `package.json`. Do: Test Resend defaults (`port=465` -> `secure=true`), port `587` (`secure=false`), explicit `SMTP_SECURE`, `FROM_EMAIL` and `SMTP_FROM_EMAIL` fallback, dev `null` vs production throw when required vars missing, `buildFromHeader` stripping CRLF/quotes, and `extractEmailAddress`. Add `tests/smtp-config.test.ts` to `test:email` script in `package.json`. Pattern: `tests/email-template.test.ts`.
### Done criteria
- No remaining `MAILGUN_` references in `src/`.
- `nodemailer` v8 and `@types/nodemailer` v8 installed; `npm run check && npm test` passes.
- `.env.example` exists with placeholders only and no secrets.
### Tests
`npm run check && npm test`

## Phase 2: File Upload Handling & Validation [DONE]
### Tasks
- [ ] 2.1 Create upload validation and attachment builder module. Files: `src/lib/server/uploads.ts`. Do: Export constants `MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024`, `MAX_TOTAL_UPLOAD_BYTES = 10 * 1024 * 1024`, `MAX_FILES_PER_SUBMISSION = 5`, and allowlists for MIME types and lowercase extensions covering images (`image/jpeg` `.jpg`/`.jpeg`, `image/png` `.png`, `image/gif` `.gif`, `image/webp` `.webp`), PDF (`application/pdf` `.pdf`), and Office/text docs (`application/msword` `.doc`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document` `.docx`, `application/vnd.ms-excel` `.xls`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` `.xlsx`, `application/vnd.ms-powerpoint` `.ppt`, `application/vnd.openxmlformats-officedocument.presentationml.presentation` `.pptx`, `text/csv` `.csv`, `text/plain` `.txt`). Export `UploadedFileMeta` (`field: string`, `filename: string`, `contentType: string`, `size: number`), `UploadExtractionResult` (`ok: true`, `attachments: EmailAttachment[]`, `files: UploadedFileMeta[]` | `ok: false`, `status: 400 | 413`, `error: string`), and `extractUploadedFiles(formData: FormData): Promise<UploadExtractionResult>`. Ignore empty file inputs (`file.size === 0 && !file.name`). Sanitize filenames (strip path separators and control chars). Validate count, per-file size (`413`), total size (`413`), and MIME + extension match (`400`, allowing `application/octet-stream` only if extension is in the allowlist and mapping to the extension's canonical MIME type).
- [ ] 2.2 Wire file uploads into submission endpoint. Files: `src/routes-app/s/[form_id]/+server.ts`. Do: Keep `FormData` reference when `contentType` is not JSON. After origin and honeypot checks (so blocked requests do not buffer file bytes into memory), call `extractUploadedFiles(formData)` when a `FormData` body was submitted. If `!uploadResult.ok`, return JSON `{ ok: false, error: uploadResult.error }` with `uploadResult.status` and `corsHeaders` for AJAX, or `new Response(uploadResult.error, { status: uploadResult.status, headers: corsHeaders })` for HTML forms. If valid files exist, attach `attachments: uploadResult.attachments` to the `sendToRecipients(...)` notification call (NOT to `sendAutoreply`), and store `_attachments: uploadResult.files` in `cleanData` before inserting into `submissions` so the dashboard and email `{{all_fields}}` show what files were submitted.
- [ ] 2.3 Add unit tests for upload validation and wire into `package.json`. Files: `tests/uploads.test.ts`, `package.json`. Do: Test empty `File` ignored, valid image/PDF/DOCX accepted and converted to `EmailAttachment` + `UploadedFileMeta`, filename sanitization (`../../evil.pdf` -> `evil.pdf`), rejecting >5 MB single file (`413`), rejecting >10 MB total (`413`), rejecting >5 files (`400`), rejecting disallowed MIME/extension (`.exe`, `.html`, `.js`, `text/html`) (`400`). Add `test:uploads` script and include it in `npm test`. Pattern: `tests/origin.test.ts`.
### Done criteria
- Multipart submissions with valid images, PDF, or Office docs attach buffers to notification emails and record `_attachments` metadata in `submissions.data`.
- Oversized or disallowed files are rejected with clear `413` / `400` responses and never emailed or stored.
- Auto-replies do not receive attachments.
- `npm run check && npm test` passes.
### Tests
`npm run check && npm test`

## Phase 3: Cloudflare Turnstile Verification [DONE]
### Tasks
- [ ] 3.1 Create Turnstile verifier module. Files: `src/lib/server/turnstile.ts`. Do: Export `TURNSTILE_FIELD = 'cf-turnstile-response'`, `TurnstileResult` (`ok: boolean`, `errorCodes?: string[]`), and `verifyTurnstileToken(options: { secret: string; token: string | null | undefined; remoteIp?: string | null; fetchImpl?: typeof fetch }): Promise<TurnstileResult>`. If `!token || !token.trim()`, return `{ ok: false, errorCodes: ['missing-input-response'] }` without making a network call. Otherwise POST `application/x-www-form-urlencoded` (`secret`, `response`, and `remoteip` if provided) to `https://challenges.cloudflare.com/turnstile/v0/siteverify` with a 5-second `AbortSignal.timeout(5000)`. Parse JSON `{ success?: boolean, 'error-codes'?: string[] }` safely; on network/HTTP/parse error return `{ ok: false, errorCodes: ['verification-error'] }` (fail closed). Export `getTurnstileSecret(): string | null` reading `process.env.TURNSTILE_SECRET_KEY?.trim() || null`.
- [ ] 3.2 Wire Turnstile verification into submission endpoint. Files: `src/routes-app/s/[form_id]/+server.ts`. Do: Update `logBlockedRequest` `reason` union to `'origin_not_allowed' | 'honeypot' | 'captcha_failed'`. Destructure `const { _gotcha, 'cf-turnstile-response': turnstileToken, ...cleanData } = data;` so the token is never persisted in `submissions.data` or emailed. After origin and honeypot checks (before reading/buffering uploaded files or inserting the submission), if `getTurnstileSecret()` is non-null, call `verifyTurnstileToken({ secret, token: typeof turnstileToken === 'string' ? turnstileToken : null, remoteIp: getRequestIp(request, clientAddress) })`. If `!verification.ok`, call `logBlockedRequest(form_id, request, requestOrigin, cleanData, 'captcha_failed', clientAddress)` and return HTTP 400 (JSON `{ ok: false, error: 'CAPTCHA verification failed' }` with `corsHeaders` for AJAX, or `new Response('CAPTCHA verification failed', { status: 400, headers: corsHeaders })` for HTML forms).
- [ ] 3.3 Update Spam tab helper text if needed. Files: `src/routes-app/(app)/forms/[id]/+page.svelte`. Do: Update the short Spam tab empty-state line ("Requests that fail the honeypot or origin checks land here.") to mention CAPTCHA too ("Requests that fail the honeypot, origin, or CAPTCHA checks land here.").
- [ ] 3.4 Add unit tests for Turnstile verification and wire into `package.json`. Files: `tests/turnstile.test.ts`, `package.json`. Do: Test missing/blank token returns `{ ok: false, errorCodes: ['missing-input-response'] }` without calling `fetch`, valid response `{ success: true }` returns `{ ok: true }`, failed response `{ success: false, 'error-codes': ['invalid-input-response'] }` returns `{ ok: false, errorCodes: ['invalid-input-response'] }`, non-200 HTTP status and thrown fetch error fail closed with `{ ok: false, errorCodes: ['verification-error'] }`, and `remoteIp` is included in POST body when provided. Add `test:turnstile` and include it in `npm test`. Pattern: `tests/rate-limit.test.ts`.
### Done criteria
- When `TURNSTILE_SECRET_KEY` is set, submissions without a valid `cf-turnstile-response` token are blocked (`400`) and logged in `blocked_requests` with `reason = 'captcha_failed'`.
- When `TURNSTILE_SECRET_KEY` is unset, submissions work without a CAPTCHA token.
- `cf-turnstile-response` is never stored in `submissions.data` or included in notification emails.
- `npm run check && npm test` passes.
### Tests
`npm run check && npm test`

## Phase 4: Docker, Dokploy & Docs [DONE]
### Tasks
- [ ] 4.1 Update `Dockerfile` for upload body limit and consistent data path. Files: `Dockerfile`. Do: Keep `node:20-slim` and multi-stage `app` (default) + `marketing` targets. Add `ENV BODY_SIZE_LIMIT=12M` to the `app` runtime stage. Keep `/app/data` creation, ownership (`nodejs:nodejs`), `DATABASE_PATH=/app/data/freeform.db`, and `EXPOSE 3000`.
- [ ] 4.2 Update `docker-compose.yml` for Dokploy behind Traefik + CloudFront. Files: `docker-compose.yml`. Do: Remove `ports: - "3000:3000"` and use `expose: - "3000"` (no `container_name`). Mount `freeform-data:/app/data` (matching `DATABASE_PATH=/app/data/freeform.db` and `Dockerfile` `chown`). Replace `wget` healthcheck with `["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]`. Update `environment` to use `${VAR}` / defaults for `ORIGIN`, `DATABASE_PATH=/app/data/freeform.db`, `BODY_SIZE_LIMIT=${BODY_SIZE_LIMIT:-12M}`, `ADDRESS_HEADER=${ADDRESS_HEADER:-X-Forwarded-For}`, `XFF_DEPTH=${XFF_DEPTH:-2}`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL`, `TURNSTILE_SECRET_KEY`, and optional `TRUSTED_ORIGINS`/`OIDC_*`. Remove Mailgun env vars.
- [ ] 4.3 Update `README.md` environment variables and Docker/Dokploy instructions. Files: `README.md`. Do: Replace Mailgun env var table and examples with SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL`, including Resend SMTP example), document `TURNSTILE_SECRET_KEY` and `BODY_SIZE_LIMIT` + file upload limits (5 MB/file, 10 MB total, 5 files, images/PDF/Office docs, emailed as attachments), and update Docker Compose example to match the new `docker-compose.yml` (`/app/data`, `expose`, Node `127.0.0.1` healthcheck). Keep existing Formlite attribution and MIT license intact.
- [ ] 4.4 Run full verification (`npm run check && npm test && npm run build`). Files: none (verification only). Do: Confirm SvelteKit app builds cleanly with `nodemailer`, uploads, and Turnstile changes.
### Done criteria
- `docker-compose.yml` has no `container_name`, no host `ports`, mounts `/app/data`, uses Node `127.0.0.1` healthcheck, and wires SMTP + Turnstile + `BODY_SIZE_LIMIT`.
- `README.md` matches the actual SMTP, upload, Turnstile, and Docker config.
- `npm run check && npm test && npm run build` passes with zero errors.
### Tests
`npm run check && npm test && npm run build`

## Result
- Phase 1: Replaced Mailgun with `nodemailer` SMTP transport, added attachment support, `.env.example`, and SMTP unit tests (40/40 tests passing).
- Phase 2: Added multipart upload validation and email attachment support in `src/lib/server/uploads.ts` and submit handler (47/47 tests passing).
- Phase 3: Added server-side Cloudflare Turnstile verification in `src/lib/server/turnstile.ts`, submit handler, and unit tests (53/53 tests passing).
- Phase 4: Updated `Dockerfile`, `docker-compose.yml` (Dokploy-ready), and `README.md`; full `npm run check && npm test && npm run build` passed.
