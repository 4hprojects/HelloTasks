# HelloTasks Build Tracker

**Brief Approved:** 2026-06-16
**Build Started:** 2026-06-16
**Current Phase:** Deploy readiness complete in code (Phases 11–14, 2026-12-05). Next: the manual HelloDeploy steps in `docs/reference/hellodeploy-deployment.md`.

---

## How to Use

- Set `Started` when the first task in a phase begins.
- Set `Completed` when all tasks in a phase are checked off.
- Status values: `Not Started` | `In Progress` | `Done` | `Blocked`

---

## Phase Summary

| Phase | Name | Status | Started | Completed |
|---|---|---|---|---|
| 0 | Read Context | Done | 2026-06-16 | 2026-06-16 |
| 1 | Base App | Done | 2026-06-16 | 2026-06-16 |
| 2 | Folder Structure | Done | 2026-06-16 | 2026-06-16 |
| 3 | Theme and Layout | Done | 2026-06-16 | 2026-06-16 |
| 4 | MongoDB Connection | Done | 2026-06-16 | 2026-06-16 |
| 5 | MongoDB Authentication | Done | 2026-06-16 | 2026-06-16 |
| 6 | Supabase Storage Ready | Done | 2026-06-16 | 2026-06-16 |
| 7 | Resend Email Ready | Done | 2026-06-16 | 2026-06-16 |
| 8 | First Run Verification | Done | 2026-06-16 | 2026-06-16 |
| 9 | UI Polish | Done | 2026-06-17 | 2026-06-18 |
| 10 | Feature Completion | Done | 2026-06-18 | 2026-06-18 |
| 11 | Reliability (P2) | Done | 2026-12-05 | 2026-12-05 |
| 12 | Local Deploy Verification | Done | 2026-12-05 | 2026-12-05 |
| 13 | Supabase Bucket Private | Blocked | 2026-12-05 | |
| 14 | Docs and Cleanup (P3) | Done | 2026-12-05 | 2026-12-05 |
| 15 | HelloTasks Upgrade (audit + roadmap phases 0–10) | Done (not deployed) | 2026-12-19 | 2026-12-20 |

---

## Phase 0: Read Context

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

- [x] `CLAUDE.md`
- [x] `PROJECT-BRIEF.md`
- [x] `PROJECT-CONTEXT.md`
- [x] `DATABASE-STRATEGY.md`
- [x] `IMPLEMENTATION-GUIDE.md`
- [x] `DECISIONS.md`
- [x] `BUILD-TRACKER.md`
- [x] `docs/active/user-setup-checklist.md`
- [x] `docs/active/service-setup-tracker.md`

---

## Phase 1: Base App

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

- [x] Create `package.json`
- [x] Create `server.js`
- [x] Configure Express
- [x] Configure EJS
- [x] Serve static files from `public/`
- [x] Add base route (GET /)
- [x] Add dashboard route (GET /dashboard)
- [x] Add 404 error page
- [x] Add 500 error page

---

## Phase 2: Folder Structure

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

- [x] `config/`
- [x] `models/`
- [x] `routes/`
- [x] `controllers/`
- [x] `middleware/`
- [x] `services/`
- [x] `utils/`
- [x] `views/`
- [x] `views/layouts/`
- [x] `views/partials/`
- [x] `views/auth/`
- [x] `views/dashboard/`
- [x] `views/errors/`
- [x] `public/css/`
- [x] `public/js/`
- [x] `public/assets/`

---

## Phase 3: Theme and Layout

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

- [x] `views/layouts/main.ejs`
- [x] `views/partials/topbar.ejs`
- [x] `views/partials/sidebar.ejs`
- [x] `views/partials/flash-messages.ejs`
- [x] `public/css/base.css`
- [x] `public/css/theme.css`
- [x] `public/css/layout.css`
- [x] `public/css/forms.css`
- [x] `public/css/buttons.css`
- [x] `public/css/components.css`
- [x] `public/css/responsive.css`
- [x] `public/js/main.js`

---

## Phase 4: MongoDB Connection

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

- [x] Create `config/db.js`
- [x] Load `MONGO_URI` from `.env`
- [x] Connect using Mongoose
- [x] Add connection success log
- [x] Add connection error log

---

## Phase 5: MongoDB Authentication

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

MongoDB auth required. Do not use Supabase Auth.

- [x] Create `models/User.js`
- [x] Add `fullName`, `email`, `passwordHash`, `globalRole`, `accountStatus`, timestamps
- [x] Create `routes/authRoutes.js`
- [x] Create `controllers/authController.js`
- [x] Register route (GET + POST /register)
- [x] Login route (GET + POST /login)
- [x] Logout route (GET /logout)
- [x] Hash passwords with bcrypt
- [x] Compare passwords with bcrypt
- [x] Configure express-session
- [x] Store sessions with connect-mongo
- [x] Create `middleware/authMiddleware.js` (isAuthenticated)
- [x] Create current user middleware (attaches req.user)
- [x] Create role middleware (checkRole)
- [x] Protect dashboard route

---

## Phase 6: Supabase Storage Ready

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

Storage only. Do not use Supabase Auth.

- [x] Create `config/supabase.js` (service role key, server-side only)
- [x] Create `services/uploadService.js`
- [x] Add multer for file handling
- [x] Add sharp for WebP conversion (images only)
- [x] Add upload-to-Supabase function
- [x] Return file URL + metadata from upload

---

## Phase 7: Resend Email Ready

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

- [x] Create `services/emailService.js`
- [x] Load `RESEND_API_KEY` and `EMAIL_FROM` from `.env`
- [x] Create reusable `sendEmail(to, subject, html)` function

---

## Phase 8: First Run Verification

**Status:** Done | **Started:** 2026-06-16 | **Completed:** 2026-06-16

See `docs/active/first-run-verification.md` for full steps.

- [x] `npm install` — no errors
- [x] `npm run dev` — server starts on port 3000
- [x] App loads at http://localhost:3000
- [x] CSS loads correctly
- [x] Register works and creates MongoDB user record
- [x] Login works and creates session
- [x] Dashboard is protected (redirects when not logged in)
- [x] Logout destroys session

**First Run Result:**

```
Status: Passed
Date: 2026-06-16
Issues Found: None
```

---

## Post-Phase 8 Remaining MVP Work

After Phase 8 passes, the following areas remain:

- [x] Seed script for first Super Admin (`npm run seed`) — Done 2026-06-16
- [x] Project model and CRUD — Done 2026-06-16
- [x] Project member access (RBAC) — Done 2026-06-16
- [x] Task model (all fields: priority, deadline, confidential flag, assignee, status) — Done 2026-06-16
- [x] Task status workflow (9 statuses) — Done 2026-06-16
- [x] Kanban board (7 columns) — Done 2026-06-16
- [x] Task create/edit forms — Done 2026-06-16
- [x] QA review workflow (approve / return for refinement) — Done 2026-06-16
- [x] Optional Project Lead sign-off flag on tasks — Done 2026-06-16
- [x] External URL field on tasks with http/https format validation — Done 2026-06-16
- [x] Permanent delete and archive (both with confirmation dialog) — Done 2026-06-16
- [x] Confidential task locked card display on Kanban — Done 2026-06-16
- [x] Task comments and notes — Done 2026-06-16
- [x] File uploads attached to tasks (images → WebP, documents) — Done 2026-06-16
- [x] Notification model, utils, and wiring into task/comment workflows — Done 2026-06-16
- [x] Notification list view with mark-read / mark-all-read — Done 2026-06-16
- [x] Unread badge in topbar — Done 2026-06-16
- [x] User management views (list + edit) — Done 2026-06-16
- [x] Dashboard real data (stats + assigned tasks table) — Done 2026-06-16
- [x] Password reset via Resend (forgot-password → email → reset link) — Done 2026-06-16
- [x] Invitation email (super_admin invites user → email → accept-invite → set password) — Done 2026-06-16
- [x] Admin settings page (app name, support email, open registration toggle, report note) — Done 2026-06-16
- [x] Weekly report — manually triggered HTML email to all active Super Admins + Project Leads — Done 2026-06-16
- [x] Search and filters for tasks and projects — Done 2026-06-16

---

---

## Phase 9: UI Polish

**Status:** Done | **Started:** 2026-06-17 | **Completed:** 2026-06-18

Full redesign of every user-facing page. Consistent design patterns applied across the app.

**Design patterns introduced:**
- Hero cards (`task-show-hero`, `proj-show-hero`) — surface card with priority/status colour `border-left`
- Two-column form layout (`task-form-layout`) — main fields left, sticky properties sidebar right
- Live card preview (`proj-form-preview`) — project new/edit sidebar updates avatar + badge as you type
- Vertical timeline (`task-timeline`) — coloured dots + connecting line for status history
- Icon page headers (`task-form-header`, `auth-card-icon`) — icon circle + title + subtitle
- Kanban hero bar — compact project context + actions above kanban board
- Invite steps block (`invite-steps`) — numbered step list

**Pages completed:**

- [x] Auth: login, register, forgot-password, reset-password, accept-invite
- [x] Dashboard
- [x] Notifications
- [x] Projects: list, show, new, edit, kanban
- [x] Tasks: all-tasks (global), project list, show, new, edit, locked (confidential)
- [x] Users: list, show, invite
- [x] Admin: settings
- [x] Errors: 403, 404, 500

---

## Phase 10: Feature Completion

**Status:** Done | **Started:** 2026-06-18 | **Completed:** 2026-06-18

Post-UI-polish work completing all MVP-scoped features.

- [x] Invite by Email — project show page two-tab toggle (existing user / invite by email), `inviteMember` controller creates pending user, sends project-specific invite email, pending badge shown in member table
- [x] Task-event emails — assigned/reassigned, ready for review, returned for refinement, lead sign-off, completed — sent alongside existing in-app notifications
- [x] Account activation email — sent when admin activates a pending user account
- [x] Comment @mentions — `@Full Name` autocomplete dropdown in comment textarea (vanilla JS), backend parses mentions against project members, sends `task_mention` in-app notify + email; mentioned users excluded from generic task_comment notify
- [x] Due date reminder — `node-cron` daily job at 08:00 server time; queries tasks due tomorrow (not completed/archived), emails active assignees via Resend
- [x] Cloudflare Turnstile — `utils/turnstile.js` verify helper, wired into `postLogin`, `postRegister`, `postForgotPassword`; widget rendered on auth forms only when `CLOUDFLARE_TURNSTILE_SITE_KEY` is set; skipped silently in dev when keys are absent

---

## Phase 11: Reliability (P2)

**Status:** Done | **Started:** 2026-12-05 | **Completed:** 2026-12-05

Context: HelloDeploy deploy blockers and security fixes (P0/P1) landed in `831348d` on 2026-11-27. See `docs/active/hellodeploy-readiness.md`.

- [x] `GET /healthz` (`routes/healthRoutes.js`). Returns 200 only while MongoDB is connected.
- [x] Await the MongoDB connection before listening. The session store reuses the Mongoose client.
- [x] Graceful shutdown on SIGTERM/SIGINT (`utils/shutdown.js`)
- [x] Cron jobs in UTC with a once-per-day MongoDB lock (`utils/jobLock.js`, `models/JobRun.js`)
- [x] Tests: `tests/reliabilityP2.test.js` (health, lock, UTC window, shutdown, role checks)

## Phase 12: Local Deploy Verification

**Status:** Done | **Started:** 2026-12-05 | **Completed:** 2026-12-05

- [x] `npm test`: 44/44 pass on Node 22.23.1
- [x] `npm run test:browser`: 14/14 pass
- [x] `npm audit --omit=dev`: 0 vulnerabilities
- [x] Live checks: `/healthz` returns 200; no redirect loop; CF http returns a 301; the session cookie is `Secure` behind the proxy; an unknown route returns 404; SIGTERM ends with a clean exit

## Phase 13: Supabase Bucket Private

**Status:** Blocked | **Started:** 2026-12-05

- [ ] Set the `attachments` bucket to private
- Blocked: the project host in `SUPABASE_URL` does not resolve (NXDOMAIN). The project looks deleted or long paused. The Supabase connector cannot see this project either. The user must restore or recreate it (see `docs/reference/hellodeploy-deployment.md`, manual step 1).

## Phase 14: Docs and Cleanup (P3)

**Status:** Done | **Started:** 2026-12-05 | **Completed:** 2026-12-05

- [x] `docs/reference/hellodeploy-deployment.md` (settings, env vars, remaining manual steps)
- [x] Render guide and the setup checklists moved to `docs/archive/`
- [x] README, CLAUDE.md, decisions and reference docs now name HelloDeploy
- [x] `scripts/migrate-roles.js`: env var fixed, limited to HelloTasks records, `--dry-run` added
- [x] `taskController.js` split into create/read/update/delete, workflow and list controllers
- [ ] Remove the legacy role aliases. Deferred until the migration has run in production.

## Phase 15: HelloTasks Upgrade

**Status:** Done, not deployed | **Started:** 2026-12-19 | **Completed:** 2026-12-20

Plan and living records: `docs/active/hellotasks-upgrade/` (start with `UPDATE-TRACKING.md`).

- [x] Phase 0 audit: 21 findings (F-01–F-21), 50 feature specs reconciled
- [x] Security: central access policy, QA bypass fixes, invite-only default, suspended-user sign-out, dependency advisories fixed
- [x] Tasks: ticket IDs (`KEY-n`), types, labels, criteria, subtasks, dependencies, milestones, evidence, restore
- [x] QA: one transition service, independent review, audited admin override, reopen
- [x] Planning and reports: My Tasks sections, portfolio, workload, notification preferences, daily digest, scoped weekly report, CSV/MD/JSON export
- [x] Agent work: Markdown plan import/export, token API, checkpoints, GitHub and Hello intake webhooks (flags off)
- [x] Tests: `npm test` 113/113, Playwright QR + app smoke, `npm audit --omit=dev` 0
- [ ] Commit, PR, deploy, production migrations: owner actions OA-002, OA-003, OA-006, OA-008, OA-009

---

## Agent Build Summary

```
MVP Status: Complete
All phases 0–10 done as of 2026-06-18; deploy-readiness phases 11, 12 and 14 done 2026-12-05 (13 blocked)
Phase 15 (upgrade) done 2026-12-20 on branch ht-upgrade, not deployed
Next step: owner actions in docs/active/hellotasks-upgrade/OWNER-ACTIONS.md (OA-006, OA-008, OA-009, then OA-002, OA-003); restore Supabase (OA-001)
How to Test: npm run dev → http://localhost:3000; npm test; npm run test:browser (Node 22)
Seed first admin: npm run seed (requires SEED_ADMIN_EMAIL + SEED_ADMIN_PASSWORD in .env)
```
