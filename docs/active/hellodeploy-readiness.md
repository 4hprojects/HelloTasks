# HelloTasks — HelloDeploy Readiness Analysis

Date: 2026-11-27
Scope: full codebase review of HelloTasks (`main` @ `0327665`) against the HelloDeploy runtime (sibling repo `../HelloDeploy`).
Target: deploy HelloTasks as an Express project on HelloDeploy, custom domain `hellotasks.online`.

---

## 1. Summary

HelloTasks is functionally complete for its MVP (projects, 7-column Kanban, QA workflow, roles, confidential tasks, Supabase uploads, notifications, weekly reports, public QR creator + PWA). The 12 existing tests pass.

It is **not ready to deploy on HelloDeploy yet**. Three issues will break production on day one:

1. Login cannot work behind the HelloDeploy proxy (no `trust proxy`, secure cookie never set).
2. The HTTPS redirect will loop forever, because HelloDeploy's per-project Nginx sends `X-Forwarded-Proto: http`.
3. Any thrown error inside an `async` route handler kills the Node process (Express 4 + Node 20/22). One malformed URL from a logged-in user restarts the app.

On top of that there are several security bugs (stored XSS, confidential-task leaks, file delete IDOR) and 8 vulnerable dependencies (2 critical).

Estimated effort to reach a safe first deploy: P0 + P1 below, about 1–2 focused days.

---

## 2. How HelloDeploy will run this app

Read from `../HelloDeploy/apps/worker/src/deployment/` and `docs/USER_GUIDE.md`.

| Aspect | HelloDeploy behaviour | Impact on HelloTasks |
|---|---|---|
| Detection | `express` in dependencies → runtime `EXPRESS`, port 3000 | Detected correctly. |
| Image | `node:22-alpine` | Required: `@supabase/supabase-js` 2.108 needs Node ≥ 22 (it crashes on Node 20). `engines` is now `>=22`. Use Node 22 locally too (`nvm use 22`). |
| Install | `npm ci --prefer-offline --omit=dev` | Lockfile is committed. `sharp` musl binaries are in the lockfile. OK. |
| Run | `USER node`, `CMD` from start command (default `node server.js`), `ENV PORT=3000` | `server.js` reads `PORT`. OK. |
| `NODE_ENV` | **Not set** for Node runtimes | Express runs in dev mode (no view cache). Set `NODE_ENV=production` as a project env var. |
| Filesystem | Writable `/tmp` tmpfs 64 MB, 500 MB project storage | App writes nothing to disk (multer memory storage). OK. |
| Limits (free tier) | 256 MB RAM, 0.25 CPU, 5 min build | `sharp` on large images is the main memory risk. |
| Proxy | Cloudflare → Nginx (HTTP) → container on loopback | Nginx sets `X-Forwarded-Proto $scheme` = `http`. See P0-2. |
| Request body | Nginx `client_max_body_size 10m` | Multer accepts 20 MB. Uploads of 10–20 MB get a raw Nginx 413. |
| Health check | `GET <path>`, any status `< 400` is healthy, redirects not followed | `/` returns 302 → always "healthy", even if MongoDB is down. Add `/healthz`. |
| Database | Not hosted. External only. | MongoDB Atlas + Supabase stay external. Atlas must allow the HelloDeploy server IP. |
| Rollout | Candidate container starts before the old one stops | Two containers briefly run `node-cron`. Minor double-send risk at 08:00. |

---

## 3. P0 — Deploy blockers (fix before first deploy)

> **Status 2026-11-27: P0-1 to P0-6 fixed (committed in `831348d`).** Summary of the fixes:
> - P0-1/P0-2: `app.set('trust proxy', TRUST_PROXY || 2)` and new `middleware/forwardedProto.js`. It copies Cloudflare's `CF-Visitor` scheme into `X-Forwarded-Proto` and redirects to HTTPS only when Cloudflare reports `http`. The old app-level redirect is removed. Health checks (no CF header) are never redirected.
> - P0-3: `utils/asyncHandler.js` wraps every async route handler. New `middleware/errorHandler.js` maps `CastError`/`BSONError` to 404 and multer errors to a flash message. An `unhandledRejection` logger acts as a safety net.
> - P0-4: `npm audit fix` and `sharp@0.35.5`. Production dependencies: 0 vulnerabilities. Two moderate issues remain in the dev-only `nodemon` chain.
> - P0-5: startup now requires the Supabase variables, plus `SUPABASE_STORAGE_BUCKET`, `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL` in production.
> - P0-6 (found during the fix): file uploads always failed CSRF, because `verifyCsrf` runs before multer parses the multipart body. Multipart requests now read the token from `?_csrf=`, and morgan redacts it from logs.
> - Tests: `tests/deployBlockers.test.js` (10 tests).
> - Still open on the HelloDeploy side: the per-project Nginx template sends `X-Forwarded-Proto $scheme`. HelloTasks now works around it, but the platform should send `$http_x_forwarded_proto`.

### P0-1. Sessions break behind the proxy
- `server.js:72` sets `cookie.secure = true` in production, but the app never calls `app.set('trust proxy', ...)`.
- Without it, `req.secure` is `false`, so `express-session` refuses to send the cookie. Login, CSRF and flash messages all fail.
- `req.ip` is also the Nginx address, so the auth rate limiter (`routes/authRoutes.js`) puts every visitor in one bucket. 20 failed logins site-wide lock everyone out for 15 minutes.
- **Fix:** add `app.set('trust proxy', 1)` before the session middleware. If traffic passes through both Cloudflare and Nginx, use `2`, or a function that trusts loopback plus Cloudflare ranges.

### P0-2. HTTPS redirect loop
- `server.js:43` redirects whenever `x-forwarded-proto !== 'https'`.
- HelloDeploy's project Nginx template (`../HelloDeploy/apps/worker/src/nginx/template.js:54`) sends `X-Forwarded-Proto $scheme`. Cloudflare connects to Nginx over HTTP, so the value is always `http`, and every request redirects to itself.
- HelloDeploy's own platform config already documents this bug (`../HelloDeploy/infrastructure/README.md`) and fixes it for the platform. The per-project template was not fixed.
- **Fix (HelloTasks side):** remove the app-level redirect and enforce HTTPS in Cloudflare ("Always Use HTTPS" + HSTS). Alternatively, read Cloudflare's `CF-Visitor` header (`{"scheme":"https"}`).
- **Fix (HelloDeploy side, recommended):** change the project template to `proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;`. Track this in the HelloDeploy backlog. It affects every hosted app that uses secure cookies.

### P0-3. Async route errors crash the process
- Express 4 does not catch rejected promises from `async` handlers. Verified locally: an `async` handler that throws terminates Node 20 (`exit=1`).
- 34 controller functions use `await` with no `try/catch`, for example `getProject`, `markRead`, `getResetPassword`, `deleteFile`, `duplicateTask`, `listTasks`, `getKanban`.
- Trigger: any invalid ObjectId (Mongoose `CastError`), for example `GET /projects/abc`. One request from any logged-in user restarts the container and logs everyone out of in-flight work.
- **Fix:** upgrade to Express 5 (catches async errors natively), or wrap every handler with a small `asyncHandler` helper. Also add an ObjectId validation middleware that returns 404 for malformed IDs. Add a `process.on('unhandledRejection')` logger as a safety net. Do not use it as the main fix.

### P0-4. Dependency vulnerabilities
`npm audit --omit=dev` reports 8 (2 critical, 4 high, 2 moderate):

| Package | Severity | Fix |
|---|---|---|
| `mongoose` 8.0–8.24.6 | critical | `npm audit fix` (stays on 8.x) |
| `proxy-addr` (via express) | critical | `npm audit fix` |
| `body-parser`, `ip-address`, `brace-expansion` | high | `npm audit fix` |
| `sharp` ≤ 0.35.5-rc.1 (libvips, libheif, librsvg CVEs) | high | Upgrade to `sharp@0.35.5`. Semver-major: re-test WebP conversion. |
| `qs`, `morgan` | moderate | `npm audit fix` |

`sharp` processes user-uploaded images, so its CVEs are reachable. Treat this as a blocker.

### P0-5. Boot fails without Supabase variables
- `config/supabase.js` calls `createClient(undefined, …)` at require time. That throws and stops the server if `SUPABASE_URL` is missing.
- `REQUIRED_ENV` in `server.js` checks only `MONGO_URI` and `SESSION_SECRET`.
- **Fix:** add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL` to the production required list, so a missing variable produces a clear startup error.

---

## 4. P1 — Security fixes (before real users)

> **Status 2026-11-27: P1-1 to P1-14 fixed (committed in `831348d`).** Tests: `tests/securityP1.test.js`.
> - XSS: new `utils/escapeHtml.js` (`escapeHtml`, `jsonForScript`, exposed to views). My Tasks, the mention data, the mention dropdown (now DOM-built) and comment @mention rendering are escaped. Comment rendering was a third XSS sink, found during the fix.
> - CSP: nonce-based `script-src` (no `unsafe-inline` for scripts). All 10 inline scripts carry `nonce="<%= cspNonce %>"`. All 29 inline `on*` handlers were replaced with `data-autosubmit`, `data-dismiss-parent` and `data-action` attributes, handled by delegated listeners in `public/js/main.js`. `style-src` still allows `'unsafe-inline'` (54 style attributes).
> - Confidential tasks: `requireTaskVisible` runs on every task sub-route, and `requireNotViewer` runs on create, duplicate, comment and upload. `Task.isVisibleTo` now uses `isSystemAdmin`.
> - File and comment deletes are scoped to the task and use `MANAGER_ROLES` / `isSystemAdmin`. Comment delete had the same IDOR as file delete.
> - Files: no public URLs are stored any more. Every link is a 1-hour signed URL.
> - Login regenerates the session. Logout is now `POST /logout` with CSRF; `GET /logout` redirects without logging out.
> - Operator injection: `middleware/sanitizeInput.js` strips `$` and dotted keys from body, query and params. Mongoose `sanitizeFilter` was rejected because it also rewrites the app's own `$gte`/`$in` filters.
> - Emails: every user value is escaped (templates, task notifications, due-date reminder, weekly report).
> - Tokens: reset and invite tokens are stored as SHA-256 hashes (`utils/tokens.js`).
> - Uploads: multer limit is 10 MB, 1 file. `sharp` uses `concurrency(1)`, `cache(false)` and a 40-megapixel input limit.
>
> **Manual steps before or at deploy:**
> 1. In Supabase, set the `attachments` bucket to **private**. Until then, old public URLs keep working.
> 2. Invite and reset links sent before this change no longer work (plaintext tokens). Re-send any pending invites.
> 3. Add the production hostname to the Turnstile widget's allowed domains. Locally, Turnstile shows error 110200 for `localhost`.
> 4. Click through the logged-in pages once (task create with checklist, filters, member tabs, invite copy link, flash close, Kanban, upload, logout) and check the browser console for CSP violations. Automated checks covered only the public pages and the template scan.

| # | Issue | Location | Fix |
|---|---|---|---|
| P1-1 | **Stored XSS in My Tasks.** `task.title` and project name are inserted into an HTML template string and printed raw with `<%-`. Any project member can create a task titled `<img src=x onerror=…>`, assign it to someone, and run script in that person's session. CSP is disabled, so nothing blocks it. | `views/tasks/my-tasks.ejs:81,88` | Escape values inside `renderSection` (or rewrite it with `<%= %>` partials). |
| P1-2 | **Script-context XSS in mentions.** Member names go into `<script>` through `<%- JSON.stringify(...) %>`. A name containing `</script>` breaks out. Open registration lets anyone choose their name. | `views/tasks/show.ejs:282` | Escape `<` as `<` in the JSON, or move the data into a `data-` attribute. |
| P1-3 | **No Content Security Policy.** | `server.js:27` (`contentSecurityPolicy: false`) | Enable a CSP that allows self, Turnstile and Supabase storage. Move inline scripts to files or use nonces. |
| P1-4 | **Confidential task leak through Duplicate.** `duplicateTask` has no role or visibility check. Any member, including a viewer, can duplicate a confidential task they cannot see. They become `createdBy` of the copy and can then read the full content. | `controllers/taskController.js:447` | Require edit rights and `isVisibleTo` before duplicating. |
| P1-5 | **Confidential tasks writable while locked.** Comments, uploads and checklist routes use `loadTask` but never check visibility. Viewers can also comment and upload. | `routes/taskRoutes.js`, `controllers/commentController.js:12`, `controllers/fileController.js:21` | Add a `requireTaskVisible` middleware after `loadTask`. Block viewers from writes. |
| P1-6 | **Confidential files are public.** Uploads go to a public bucket and the permanent `getPublicUrl` is stored. Signed URLs are only substituted on the task page, so the stored public URL keeps working forever. | `services/uploadService.js:62` | Make the bucket private. Store only `filePath`. Always serve files through short-lived signed URLs. |
| P1-7 | **File delete IDOR + broken admin check.** `FileRecord.findById(fileId)` is not scoped to the task or project. The admin check uses legacy names only (`super_admin`, `project_lead`), so canonical `owner`, `manager` and `system_admin` cannot delete other users' files. | `controllers/fileController.js:69,77` | Query `{ _id: fileId, task: req.task._id }`. Use `MANAGER_ROLES` and `isSystemAdmin`. |
| P1-8 | **Inconsistent admin check in the model.** `Task.isVisibleTo` only accepts `globalRole === 'super_admin'` and ignores `system_admin` / `systemRole`. | `models/Task.js:49` | Use `isSystemAdmin(user)` from `utils/roles.js`. |
| P1-9 | **Session fixation.** The session ID is not regenerated on login. The CSRF token also survives login. | `controllers/authController.js:96` | Call `req.session.regenerate()` before setting `userId`. |
| P1-10 | **Logout over GET** (CSRF-able). | `routes/authRoutes.js:31` | Change to a POST form with a CSRF token. |
| P1-11 | **Query operator injection.** `express.urlencoded({ extended: true })` and `express.json()` accept objects such as `email[$ne]=x`. | `server.js`, all `findOne({ email })` calls | Call `mongoose.set('sanitizeFilter', true)`, or coerce inputs with `String(...)`. |
| P1-12 | **Unescaped HTML in emails.** Names, task titles and project names are interpolated raw into email HTML (`services/emailTemplates.js`, `jobs/dueDateReminder.js`, weekly report). | as listed | Add an `escapeHtml` helper and use it in all templates. |
| P1-13 | **Reset and invite tokens are stored in plaintext.** A database leak exposes working reset links. | `models/User.js:41,43` | Store a SHA-256 hash and compare hashes. |
| P1-14 | **Upload limits disagree.** Multer allows 20 MB, the controller allows 5 MB (images) and 10 MB (documents), and Nginx allows 10 MB. The 20 MB buffer is held in RAM inside a 256 MB container. | `services/uploadService.js:28` | Set the multer limit to 10 MB. Configure `sharp` with `limitInputPixels`, `sharp.concurrency(1)` and `sharp.cache(false)`. |

---

## 4b. Shared database guard (added 2026-11-27)

HelloDeploy's local `.env` points at the same `hellotasks` database. Its users (`firstName`/`lastName`) and projects (`ownerId`) land in the HelloTasks `users` and `projects` collections, and those records crashed `/users` and `/projects` with a 500. The decision was not to change HelloDeploy's database access, so HelloTasks now protects itself:

- `models/plugins/ownRecordsOnly.js` adds a marker condition to every query and aggregate: `User` needs `fullName` to exist, `Project` needs `createdBy` to exist. Foreign records are invisible to HelloTasks, and a direct URL to one gives a 404.
- Registration shows "An account with that email already exists." on a duplicate-key error, which also covers an email held by a HelloDeploy user.
- Still open: HelloDeploy's `environment_secrets` and other collections live in the HelloTasks database, and `hellotasks-app` can read them. Separating the databases remains the recommended fix.
- HelloTasks now connects with its own Atlas user `hellotasks-app` (`readWrite@hellotasks` only).

Also fixed: QR Creator logo errors were wiped 400 ms after removing a logo, because a pending debounced render cleared them. This was the pre-existing browser-test failure. The service worker cache was bumped to `hellotasks-qr-v3` so returning visitors get the fix.

## 5. P2 — Reliability and operations

> **Status 2026-12-05: P2 done.** Tests: `tests/reliabilityP2.test.js` (13 tests). 44 unit tests and 14 browser tests pass on Node 22.
> - `routes/healthRoutes.js`: `GET /healthz`. It is mounted before morgan and the session middleware.
> - `server.js` awaits `connectDB()` before `app.listen` and before starting the cron jobs. `MongoStore` uses `clientPromise` from the Mongoose connection, so there is one pool.
> - `utils/shutdown.js`: SIGTERM/SIGINT stop the cron jobs, close the server, then disconnect Mongoose. It forces exit after 10 seconds.
> - `utils/jobLock.js` + `models/JobRun.js`: one run per job per UTC day. Both jobs are scheduled with `timezone: 'UTC'`. The due-date window is the next UTC day (`tomorrowUtcRange`).
> - Verified live: `/healthz` returns 200; there is no redirect loop with `X-Forwarded-Proto: http`; `CF-Visitor` http returns a 301; the session cookie is `Secure` behind the proxy; SIGTERM ends with "Clean exit".
> - Not done: a supertest suite against a real database for login and role flows. Role checks are unit-tested (`checkRole`, `can`, `isSystemAdmin`). Proxy, confidential-task and bad-ObjectId behaviour are covered by the P0/P1 tests.

- **Health endpoint.** Add `GET /healthz` that returns 200 only when `mongoose.connection.readyState === 1`. Set it as the HelloDeploy health check path.
- **Graceful shutdown.** Handle `SIGTERM`: stop cron tasks, close the HTTP server, then disconnect Mongoose. HelloDeploy stops old containers during rollout.
- **Start order.** `connectDB()` is not awaited. The app accepts requests before Mongo is ready, and `MongoStore` opens a second connection. Await the connection before `app.listen`, and pass `client: mongoose.connection.getClient()` to `MongoStore`.
- **Cron duplication.** During rollout, both containers can fire the 08:00 jobs. Add a lock document in Mongo (`findOneAndUpdate` on a `jobRuns` key per day). Keep both jobs explicitly in UTC: the due-date reminder currently uses container local time.
- **Error page in production.** The 500 handler logs `err.stack`. Include `req.id` in the log line so user reports can be traced.
- **Node version.** Done: `engines.node >=22`. Tests pass on Node 22.23.
- **Browser test `qrCreator.spec.js:70`.** Fixed (see 4b).
- **Test coverage.** The tests only cover the QR creator. Add supertest coverage for login/session behind a proxy (`X-Forwarded-Proto`), role checks, confidential task access, and invalid-ObjectId 404s.
- **Unused env var.** `.env` has `SUPABASE_ANON_KEY`, which no code reads. Drop it from the deploy configuration.

---

## 6. P3 — Cleanup and docs

> **Status 2026-12-05: P3 done, except removing the role aliases (deliberately deferred).**
> - New `docs/reference/hellodeploy-deployment.md`, the single list of the remaining manual steps. The Render guide and the two setup checklists are moved to `docs/archive/`. README, CLAUDE.md, decisions and the reference docs now name HelloDeploy.
> - `scripts/migrate-roles.js`: read `MONGODB_URI` (wrong name), now reads `MONGO_URI`. It now only touches HelloTasks records, and has `--dry-run`. The dry run found 2 `super_admin` users, 2 users without `systemRole`, and 5 projects with legacy member roles. The aliases stay until the migration has run in production.
> - `taskController.js` was split into `taskController.js`, `taskWorkflowController.js` and `taskListController.js`. No behaviour changed.
> - **New blocker found:** the Supabase project host in `SUPABASE_URL` does not resolve (NXDOMAIN). See the deployment doc, manual step 1.

- `README.md`, `CLAUDE.md` and `docs/reference/render-deployment.md` still name **Render** as the host. Update them to HelloDeploy and add a `docs/reference/hellodeploy-deployment.md`.
- `docs/active/user-setup-checklist.md` and `service-setup-tracker.md` show every item unchecked, although the services exist. Reconcile them or archive them.
- Role handling mixes legacy names (`super_admin`, `project_lead`, `developer`) with canonical names across controllers. Finish the migration (`scripts/migrate-roles.js`), then remove the aliases.
- Large controllers: `taskController.js` (780 lines). Split it after the security fixes, not before.
- Feature backlog in `docs/todo/features/` (about 50 items) is post-launch work. Not required for deploy.

---

## 7. HelloDeploy project configuration

Use these settings when creating the project on HelloDeploy.

| Setting | Value |
|---|---|
| Repository | `4hprojects/HelloTasks`, branch `main` |
| Runtime | Express (auto-detected) |
| Build command | none |
| Start command | `node server.js` |
| Application port | `3000` |
| Health check path | `/healthz` |
| Deployment mode | Manual or approval-gated for the first releases |
| Custom domain | `hellotasks.online` (1 allowed on the free tier, DNS verification required) |

Environment variables (store as HelloDeploy project secrets; never commit values):

| Variable | Notes |
|---|---|
| `NODE_ENV` | `production` |
| `APP_ENV` | `production` |
| `APP_URL` | `https://hellotasks.online` (must match the live domain; used in email links) |
| `MONGO_URI` | Atlas URI. Add the HelloDeploy server IP to the Atlas network access list. |
| `SESSION_SECRET` | New random 64-byte value for production. Do not reuse the dev value. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Bucket must be private after P1-6. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Sending domain verified in Resend. |
| `CLOUDFLARE_TURNSTILE_SITE_KEY`, `CLOUDFLARE_TURNSTILE_SECRET_KEY` | Add `hellotasks.online` to the Turnstile widget's allowed hosts. If the secret is missing, Turnstile is silently skipped. |

`SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are not needed at runtime. Run `npm run seed` once from a local machine against the production `MONGO_URI`, then rotate that password.

Cloudflare: proxied DNS record to the HelloDeploy server, SSL mode **Full**, "Always Use HTTPS" on, HSTS on after the first successful login test.

---

## 8. Deploy checklist

1. [x] Fix P0-1 to P0-6. Run `npm audit --omit=dev` and confirm 0 critical / 0 high.
2. [x] Fix P1-1 to P1-14.
3. [x] Add `/healthz` and graceful shutdown (P2).
4. [x] Run `npm test` and `npm run test:browser` on Node 22.
5. [x] Smoke test locally behind a proxy: `curl -H 'X-Forwarded-Proto: http'` must not loop, and the login cookie must be set.
6. [ ] Create the HelloDeploy project with the settings in section 7. Run detection and review warnings.
7. [ ] Add the environment variables. Allow the server IP in MongoDB Atlas.
8. [ ] Deploy to the platform subdomain first (`<slug>.hellodeploy.online`).
9. [ ] Verify on the subdomain: login, logout, register (Turnstile), password reset email, invite email, task create/edit/status, upload image (WebP) and document, confidential task as a non-member, Kanban, notifications, weekly report preview, `/qr`.
10. [ ] Add the custom domain `hellotasks.online`, verify DNS, and repeat the login and upload checks.
11. [ ] Watch container memory during an image upload. It must stay under 256 MB.
12. [ ] Confirm that rollback to the previous release works.
13. [x] Update the README and deployment docs (P3).

Steps 6–12 and the manual steps are tracked in `docs/reference/hellodeploy-deployment.md`.
