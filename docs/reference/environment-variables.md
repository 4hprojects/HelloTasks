# Environment Variables

All variables are defined in `.env` (local) and in the HelloDeploy project secrets (production). See [hellodeploy-deployment.md](hellodeploy-deployment.md) for the production values. See `.env.example` in the repo root for the template.

## App

| Variable | Required | Example | Notes |
|---|---|---|---|
| `APP_NAME` | Yes | `HelloTasks` | Used in email subjects and footers |
| `APP_ENV` | Yes | `production` | `development` or `production` |
| `PORT` | Yes | `3000` | HelloDeploy sets `PORT=3000` |
| `NODE_ENV` | Production | `production` | HelloDeploy does not set it; add it as a secret |
| `TRUST_PROXY` | Optional | `2` | Trusted proxy hops (Cloudflare + Nginx). Default `2` |
| `APP_URL` | Yes | `https://hellotasks.online` | Used in email links — no trailing slash |

## Database

| Variable | Required | Example | Notes |
|---|---|---|---|
| `MONGO_URI` | Yes | `mongodb+srv://...` | MongoDB Atlas connection string |
| `SESSION_SECRET` | Yes | random string | Used to sign session cookies — keep long and random |

## Supabase Storage

| Variable | Required | Example | Notes |
|---|---|---|---|
| `SUPABASE_URL` | Yes | `https://xxx.supabase.co` | Project URL from Supabase dashboard |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | `eyJ...` | Server-side only — never expose to the browser |
| `SUPABASE_STORAGE_BUCKET` | Yes (production) | `attachments` | Bucket name in Supabase Storage. Must be private: files are served by 1-hour signed URLs |

`SUPABASE_ANON_KEY` is not used by any code. Do not set it in production.

## Email

| Variable | Required | Example | Notes |
|---|---|---|---|
| `RESEND_API_KEY` | Yes | `re_...` | API key from Resend dashboard |
| `EMAIL_FROM` | Yes | `noreply@hellotasks.online` | Must match your verified Resend sending domain |

## Seed Script

| Variable | Required | Notes |
|---|---|---|
| `SEED_ADMIN_EMAIL` | Seed only (not at runtime) | Email for the first Super Admin — run `npm run seed` once |
| `SEED_ADMIN_PASSWORD` | Seed only (not at runtime) | Password for the first Super Admin |

## Cloudflare Turnstile

| Variable | Required | Notes |
|---|---|---|
| `CLOUDFLARE_TURNSTILE_SITE_KEY` | Optional | Public key — shown in auth form widget |
| `CLOUDFLARE_TURNSTILE_SECRET_KEY` | Optional | Server-side key — used for token verification |

Turnstile is optional in development. When both keys are absent, the bot check is skipped. Set them in production for bot protection on login, register, and forgot-password.

## Feature flags (HelloTasks upgrade, 2026-12)

Read on every request from `config/features.js`. Integrations stay **off** unless the flag is exactly `true` and the secret below is set. In-app features are on unless the flag is exactly `false`.

| Variable | Default | Notes |
|---|---|---|
| `FEATURE_API` | off | Scoped bearer-token API under `/api/v1` and the project "API tokens" page. See [api.md](api.md). |
| `FEATURE_GITHUB` | off | GitHub webhook at `/api/v1/webhooks/github`. Also needs `GITHUB_WEBHOOK_SECRET`. |
| `GITHUB_WEBHOOK_SECRET` | — | Secret entered in the GitHub webhook settings (32+ random characters). |
| `FEATURE_HELLO_INTAKE` | off | Signed intake at `/api/v1/webhooks/hello/:source`. Also needs `HELLO_INTAKE_SECRET`. See [hello-intake-contract.md](hello-intake-contract.md). |
| `HELLO_INTAKE_SECRET` | — | Shared with the sending Hello service. |
| `FEATURE_PLAN_IMPORT` | on | Markdown plan import/export. See [plan-format.md](plan-format.md). Set `false` to hide it. |
| `FEATURE_OVERDUE_DIGEST` | on | Daily 08:15 UTC email of overdue and blocked work. Set `false` to stop it. |

## Testing only

| Variable | Notes |
|---|---|
| `EMAIL_TRANSPORT` | `memory` keeps emails in an in-process outbox instead of calling Resend. Set by `tests/helpers/env.js`. Never set it in production. |
