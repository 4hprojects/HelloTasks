# Decisions

## Project

- Project name is HelloTasks.
- HelloTasks is a private task management tool for 4HProjects and the Hello Ecosystem.
- Project brief approved on 2026-06-16.

## Stack Decisions

- MongoDB is the standard authentication database.
- Supabase Auth is not the primary authentication system.
- Supabase is used for storage, WebP uploads, file URLs, signed URLs, and selected relational support.
- EJS is used for views.
- Vanilla JavaScript is used for frontend behaviour.
- Custom CSS is used for styling.
- Node.js and Express are used for backend.
- Resend is used for email.
- HelloDeploy is used for hosting (changed from Render on 2026-11-27).
- Cloudflare is used for DNS and security.

## Feature Decisions (Resolved 2026-06-16)

- Registration is open. Anyone can register. Super Admin assigns roles after registration.
- Developers can create tasks in addition to updating assigned tasks.
- Quality Manager approval completes a task by default. Project Lead sign-off is only required when the task is flagged for lead approval.
- Confidential tasks are shown as masked locked cards on the Kanban board.
- Both permanent delete and archive are available for tasks. Both require a confirmation dialog.
- Weekly reports are a dashboard summary and a manually triggered email body. No PDF for MVP.
- Public pages are excluded from MVP. Internal workflow ships first.
- External shared URLs are stored as links with server-side http/https format validation only.
- Blocked is a task status (work paused). Confidential is a visibility flag (separate concerns).
- First Super Admin is created via seed script using SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.
- Kanban has 7 columns: Draft, Assigned, In Progress, Review, Approved, Done, Blocked.

## Deployment and Operations Decisions (2026-12-05)

- HelloTasks is hosted on HelloDeploy at `hellotasks.online`, behind Cloudflare. Render is no longer used. See `docs/reference/hellodeploy-deployment.md`.
- `GET /healthz` is the health check. It returns 200 only while MongoDB is connected. It is mounted before logging and sessions, so probes create no log lines or session records.
- The app waits for MongoDB before it accepts requests or starts scheduled jobs. The session store reuses the Mongoose client: one connection pool.
- Scheduled jobs run in UTC. The due-date reminder looks at the next UTC day, because date-only due dates are stored as UTC midnight.
- Each scheduled job takes a MongoDB lock per UTC day (`jobruns` collection, expires after 30 days). During a rollout two containers run at once, and only the first sends emails.
- On SIGTERM/SIGINT the app stops cron jobs, closes the HTTP server, then disconnects MongoDB. It forces exit after 10 seconds.
- Legacy role names (`super_admin`, `project_lead`, `developer`) stay accepted in `utils/roles.js` until `scripts/migrate-roles.js` has run on the production database. The dry run on 2026-12-05 still found legacy values.
- The role migration only touches HelloTasks records (users with `fullName`, projects with `createdBy`), because the database is shared with HelloDeploy.
- `controllers/taskController.js` was split into `taskController.js` (create/read/update/delete), `taskWorkflowController.js` (status transitions) and `taskListController.js` (list views, Kanban, My Tasks). No behaviour changed.

## HelloTasks Upgrade Decisions (2026-12-19/20)

Full log with rationale: `docs/active/hellotasks-upgrade/DECISION-LOG.md` (D-015–D-036).

- Every task read or edit decision goes through `services/taskPolicy.js`. Every status change goes through `services/taskWorkflow.js`, with a conditional update on `version`.
- Nobody approves or signs off their own work. A system admin override needs a written reason and is audited.
- Registration is invite-only by default (`openRegistration` default `false`). Only system admins delete projects. Only project managers (or system admins) manage a project.
- Tasks have persistent ticket IDs (`Project.key` + atomic counter). Legacy tasks are numbered by `scripts/backfill-ticket-ids.js`.
- New collections use the `ht_` prefix because the database is shared with HelloDeploy.
- Integrations (API tokens, GitHub, Hello intake) are behind fail-closed feature flags in `config/features.js`. They are off by default.
- Sprints, Gantt, calendar, time tracking, recurrence, templates, multiple assignees and an automation rules engine are deferred until there is a real need.
- mongoose 9 / connect-mongo 6 / mongodb 7, Node 22. Integration tests use mongodb-memory-server and never a shared database.

