# HelloTasks Upgrade — Release Notes (branch `ht-upgrade`)

For: Henz (release approver) and HelloTasks users. Prepared 2026-12-20. **Not deployed.**

## What changes for users

- **Ticket IDs.** Every task gets a short ID such as `ALP-12`. You can search for it anywhere.
- **Richer tasks.** Each task now has a type, labels, acceptance criteria, subtasks, dependencies, a milestone, evidence links, a blocked reason and an owner-action reference.
- **Fairer QA.** Nobody can approve or sign off their own work. A submission for review needs evidence or a note when the task has acceptance criteria. Approval means confirming each criterion. Returning or blocking a task needs a reason. Editing a task after approval sends it back for review. Completed tasks can be reopened by a manager, and the history is kept.
- **Archive and restore.** Managers can restore archived tasks. Only system admins can delete a project.
- **My Tasks.** New sections show work waiting for your review, pinned tasks and blocked tasks.
- **Planning.** Milestones, a portfolio page with counts across your projects, and a workload table per project.
- **Notifications.** You can switch off email per type under Notifications → Preferences. In-app notices always stay on. A new daily digest lists overdue and blocked work. The weekly report shows each manager only their own projects.
- **Markdown plans.** Managers can import an implementation plan as draft tasks, with a preview first. Tasks export to CSV, Markdown and JSON.
- **Board.** Each card now has a keyboard "Move to" control. The task page explains why an action is unavailable.

## Security fixes

Confidential tasks no longer leak through `/tasks`, search, exports, mentions, digests or the weekly report. The `/tasks` page can no longer list tasks of projects you are not in. Bulk updates can no longer approve or complete tasks. Suspended users are signed out at once. Registration is invite-only by default. Search input is escaped. The rate limiter stays on when no setting exists. Details: F-01 to F-21 in `HELLOTASKS_AUDIT_REPORT.md`.

## Off by default (owner decision needed)

API tokens (`FEATURE_API`), GitHub webhook (`FEATURE_GITHUB`) and Hello intake (`FEATURE_HELLO_INTAKE`). See OA-004, OA-005 and OA-007.

## Technical changes

- mongoose 8 → 9.13, connect-mongo → 6, mongodb driver 7.9 (fixes critical advisories). Requires Node 22.
- New collections: `ht_milestones`, `ht_notification_deliveries`, `ht_agent_checkpoints`, `ht_api_tokens`, `ht_integration_events`.
- New fields on tasks, projects and users are additive. New indexes are built at first start. All new unique indexes are partial, so they cannot fail on existing data.
- `app.js` now builds the Express app. `server.js` only connects, listens and shuts down.

## Release steps

1. **Backup:** `mongodump` (see `BACKUP-RESTORE-RUNBOOK.md`).
2. **Merge and deploy** after OA-006, with Node 22 on the host (OA-008) and approval (OA-009). No new environment variable is required. The flags stay off when unset.
3. **Smoke test** on production:
   - `/healthz` returns 200
   - log in as a system admin and as a member
   - open a project, its board and a task
   - create a task: it gets a `KEY-n` ID
   - move a task with the board's "Move" control
   - Admin → Operations loads
   - the next morning, check the digest and reminder job lines in the logs
4. **Settings:** check that open registration is off (OA-002).
5. **Migrations:** roles dry run then apply, ticket backfill dry run then apply (OA-003).

## Rollback

Redeploy commit `831348d`. The old code ignores the new fields and collections. If a migration went wrong, restore the backup from step 1 (runbook section 5). The new `ht_` collections can stay: the old code does not read them.

## Verification

`npm test`: 113/113 pass. Playwright: QR creator spec and app smoke pass. `npm audit --omit=dev`: 0 vulnerabilities. Backup/restore and backfill were rehearsed on a throwaway database. Evidence: `UPDATE-TRACKING.md`.
