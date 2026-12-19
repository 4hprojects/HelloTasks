# HelloDeploy Deployment

HelloTasks runs on HelloDeploy as an Express project, behind Cloudflare, at `hellotasks.online`.
MongoDB Atlas, Supabase Storage and Resend stay external.

Background and the full code review: [docs/active/hellodeploy-readiness.md](../active/hellodeploy-readiness.md).

---

## How HelloDeploy runs the app

| Aspect | Behaviour |
|---|---|
| Detection | `express` in dependencies, so the runtime is Express on port 3000 |
| Image | `node:22-alpine`. HelloTasks needs Node 22 or later (`engines`). |
| Install | `npm ci --omit=dev`. The lockfile is committed. |
| Start | `node server.js`, with `PORT=3000` |
| Request path | Cloudflare → Nginx (HTTP) → container. The app trusts 2 proxy hops and reads `CF-Visitor` for the real scheme. |
| Body limit | Nginx allows 10 MB. Uploads are capped at 10 MB in the app as well. |
| Free tier limits | 256 MB RAM, 0.25 CPU |
| Rollout | The new container starts before the old one stops. Scheduled jobs use a MongoDB lock (`jobruns` collection), so emails are not sent twice. |
| Shutdown | On `SIGTERM` the app stops its cron jobs, closes the HTTP server, then disconnects from MongoDB. |

---

## Project settings

| Setting | Value |
|---|---|
| Repository | `4hprojects/HelloTasks`, branch `main` |
| Runtime | Express (auto-detected) |
| Build command | none |
| Start command | `node server.js` |
| Application port | `3000` |
| Health check path | `/healthz` (200 when MongoDB is connected, 503 otherwise) |
| Deployment mode | Manual or approval-gated for the first releases |
| Custom domain | `hellotasks.online` |

## Environment variables

Store these as HelloDeploy project secrets. Never commit their values.

| Variable | Value / notes |
|---|---|
| `NODE_ENV` | `production`. HelloDeploy does not set it. |
| `APP_ENV` | `production`. This turns on Secure cookies, the HTTPS redirect and the production env checks. |
| `APP_URL` | `https://hellotasks.online`. Used in email links. No trailing slash. |
| `MONGO_URI` | Atlas URI for the `hellotasks-app` user (`readWrite@hellotasks` only) |
| `SESSION_SECRET` | New random 64-byte value. Do not reuse the development value. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server-side only |
| `SUPABASE_STORAGE_BUCKET` | `attachments`. The bucket must be **private**. |
| `RESEND_API_KEY`, `EMAIL_FROM` | `EMAIL_FROM` must use the verified Resend domain |
| `CLOUDFLARE_TURNSTILE_SITE_KEY`, `CLOUDFLARE_TURNSTILE_SECRET_KEY` | If the secret is missing, the bot check is skipped |
| `TRUST_PROXY` | Optional. Default `2` (Cloudflare + Nginx). |

Do not set these in production:
- `SUPABASE_ANON_KEY`: no code reads it.
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`: run `npm run seed` once from a local machine against the production `MONGO_URI`, then change that password.

## Cloudflare

See [domain-and-cloudflare.md](domain-and-cloudflare.md).

- Proxied DNS record to the HelloDeploy server
- SSL mode **Full**
- **Always Use HTTPS** on
- HSTS on after the first successful login test

---

## Remaining manual steps

These cannot be done from the codebase. Work through them in order.

### Before the first deploy

1. **Restore the Supabase project.** On 2026-12-05 the host in `SUPABASE_URL` (`iounzhjfydomjsnelvkn.supabase.co`) did not resolve (NXDOMAIN). The project looks deleted or long paused, and uploads fail until this is fixed.
   - Restore the project in the Supabase dashboard, or create a new one with a private `attachments` bucket.
   - If you create a new project, update `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
   - Files uploaded before this date are lost if the project is gone. Their `FileRecord` entries will show broken links.
2. **Set the `attachments` bucket to private.** The app only uses 1-hour signed URLs.
3. **Allow the HelloDeploy server IP** in MongoDB Atlas network access.
4. **Add `hellotasks.online`** to the Turnstile widget's allowed hostnames.
5. **Run the role migration** against the production database:
   - First run `node scripts/migrate-roles.js --dry-run`. On 2026-12-05 it reported 2 users with `super_admin`, 2 users without `systemRole`, and 5 projects with legacy member roles.
   - Then run it without `--dry-run`.
   - It only touches HelloTasks records, never HelloDeploy's.
   - The code accepts both legacy and current role names, so it is safe to run before or after the deploy.

### Deploy and verify

6. Create the HelloDeploy project with the settings above. Run detection and review any warnings.
7. Add the environment variables.
8. Deploy to the platform subdomain first (`<slug>.hellodeploy.online`).
9. Verify on the subdomain:
   - Login, logout, and register (with Turnstile)
   - Password reset email and invite email
   - Task create, edit and status change
   - Upload an image (WebP) and a document
   - A confidential task, viewed as a non-member
   - Kanban, notifications, the weekly report preview, and `/qr`
   - The browser console on logged-in pages shows no Content-Security-Policy errors
10. Re-send any invites that were pending before 2026-11-27. Older invite and reset links no longer work.
11. Add the custom domain `hellotasks.online`, verify DNS, and repeat the login and upload checks.
12. Watch container memory during an image upload. It must stay under 256 MB.
13. Confirm that rolling back to the previous release works.

### Platform follow-ups (HelloDeploy backlog)

- The per-project Nginx template should send `X-Forwarded-Proto $http_x_forwarded_proto` instead of `$scheme`. HelloTasks works around this already, but other apps will hit the same problem.
- HelloDeploy writes to the shared `hellotasks` database. Give it its own database. HelloTasks currently hides foreign records with `models/plugins/ownRecordsOnly.js`.

---

## Local checks before a release

```bash
nvm use 22
npm test
npm run test:browser
npm audit --omit=dev            # expect 0 critical / 0 high
APP_ENV=production PORT=3999 node server.js &
curl -i localhost:3999/healthz                                   # 200 {"status":"ok"}
curl -s -o /dev/null -w "%{http_code}\n" -H 'X-Forwarded-Proto: http' localhost:3999/login   # 200, no loop
curl -sD - -o /dev/null -H 'CF-Visitor: {"scheme":"https"}' localhost:3999/login | grep -i set-cookie   # includes Secure
kill -TERM %1                                                     # "[Shutdown] Clean exit."
```

## Logs

The app logs one line per request, prefixed with the request id (also sent as the `X-Request-Id` response header). Error logs include the same id, so a user's report can be traced. `/healthz` is not logged.
