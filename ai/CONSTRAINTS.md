# Project Constraints

## Project
Public fork of Formlite (MIT) for team-managed client websites, replacing Formspree.
Team admin auth only (no client logins). Deployed on Dokploy (AWS behind CloudFront) via Docker Compose from GitHub.

## Stack and Versions
| Layer | Package / Tool | Version |
| --- | --- | --- |
| Runtime | Node.js | >=20 (`node:20-slim` in Docker) |
| Framework | SvelteKit / Svelte / Vite | `^2.49.1` / `^5.45.6` / `^7.2.6` |
| Styling | Tailwind CSS | `^4.3.0` |
| Database | SQLite (`better-sqlite3`) | `^12.6.2` |
| Auth | `better-auth` | `^1.4.15` |
| Email | `nodemailer` / `@types/nodemailer` | `^8.0.11` / `^8.0.2` |
| CAPTCHA | Cloudflare Turnstile (fetch siteverify) | no extra package |
| Language | TypeScript | `^5.9.3` |

## Conventions
- Keep Formlite's MIT `LICENSE` and attribution notices intact.
- Never commit `.env`, API keys, client data, or uploads. Keep `.env.example` placeholder-only.
- Simple over magic; new packages must be stable majors at least 6 months old.
- Tests use Node's built-in test runner (`node --import tsx --test`).
- Follow existing SvelteKit server patterns in `src/lib/server/` and `src/routes-app/`.

## Verify
`npm run check && npm test`

## Dev URL
`http://localhost:3000`

## Autonomous
on

## Exclusions
- No client logins or public signup flows.
- No Mailgun dependency.
- No disk or S3 storage for uploaded files (email attachments only).
- No per-form CAPTCHA UI/DB schema (global `TURNSTILE_SECRET_KEY` env var).
- No edits to `src/routes-marketing/` or `src/lib/landing/`.
