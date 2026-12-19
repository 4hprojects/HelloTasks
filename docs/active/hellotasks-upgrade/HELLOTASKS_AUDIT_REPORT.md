# HelloTasks Audit Report

Plan revision HT-PLAN-2026-12-19-v1. Audit run 2026-12-19, findings updated 2026-12-20 with the fix and test for each.

## AUD-01 Identity and baseline

| Item | Value |
|---|---|
| Repository | `4hprojects/HelloTasks` (active repo, not `HelloTasks_old`) |
| Branch at audit | `main`, HEAD `831348d` ("Prepare HelloTasks for HelloDeploy: deploy blockers and security fixes") |
| Work tree at audit | Not clean: uncommitted P2/P3 reliability work (19 modified files, 8 untracked). Kept as is: nothing stashed, reset or cleaned. |
| Work branch | `ht-upgrade`, created from `main` with the work tree carried over. Nothing committed (see OA-006). |
| Runtime | `engines.node >= 22`. Machine default is Node 20.20.2. All runs used Node 22.23.1 through nvm. |
| Package manager | npm with `package-lock.json` |
| Test commands | `npm test` (`node --test tests/*.test.js`), `npm run test:browser` (Playwright) |
| Databases | No local mongod. Docker 29.1.3 with `mongo:7.0` image. The tests use `mongodb-memory-server`, added in this upgrade. `.env` `MONGO_URI` was never used. |

Baseline test run (before any change): `npm test` on Node 22.23.1: 44 tests, 44 pass, exit 0. Playwright had only the QR creator spec.

## Severity scale

Critical: one user can read or change another project's data, or the QA gate can be skipped. High: a role can do something its role must not do. Medium: weakness that needs a second condition, or a safe default that is missing. Low: hardening. Gap: a missing feature, not a defect.

## Findings

Every finding below is FIXED and VERIFIED by an automated test. File paths are the location at audit time.

| ID | AUD | Severity | Finding | Location (audit) | Fix | Regression test |
|---|---|---|---|---|---|---|
| F-01 | 04 | Critical | `/tasks?projectId=` replaced the accessible-project scope. Any logged-in user could list tasks from any project. | `controllers/taskListController.js` (`listAllTasks`) | Project filter is intersected with the user's projects (`policy.accessibleProjectFilter`). | `accessP1` "F-01" |
| F-02 | 04 | Critical | `/tasks` showed confidential task titles to every member. | `taskListController.listAllTasks`, `views/tasks/all.ejs` | `policy.visibleTaskFilter` hides confidential tasks from people who may not see them. | `accessP1` "F-02", "confidential task: locked…" |
| F-03 | 04 | Critical | Bulk status update set `approved` or `completed` directly, which skipped QA. | `taskListController.bulkUpdateTasks` | Bulk goes through the workflow service and allows only `draft`, `assigned`, `in_progress`, `blocked`. | `workflowP3` "F-03" |
| F-04 | 04 | High | A manager or quality manager who was the assignee or submitter could approve their own task. | `taskWorkflowController.updateStatus` | Independent review rule. A system admin override needs a reason of 10 or more characters and is audited (`qa_override`). | `workflowP3` "scenario 3 / F-04" |
| F-05 | 03 | High | An assignee (member) could change `requiresLeadApproval`, `isConfidential` and the assignee, so they could remove the lead sign-off. | `taskController.updateTask` | `MANAGER_ONLY_FIELDS` in `services/taskPolicy.js`. Fields a member may not change are ignored. | `workflowP3` "F-05" |
| F-06 | 05 | High | Status changes were not conditional. Two reviewers acting at once produced duplicate history and could skip a state. | `updateStatus` (`task.save()`) | Conditional update on `{_id, status, version}`. The loser gets a conflict (HTTP 409 on XHR). | `workflowP3` "scenario 4 / F-06", "stale form" |
| F-07 | 04 | Medium | Editing a task after QA approval kept the approval. | `taskController.updateTask` | A change to title, description or criteria after approval returns the task to review and clears the review. Completed tasks are locked. | `workflowP3` "F-07" |
| F-08 | 03 | Medium | User search text went into `$regex` unescaped (regex injection, ReDoS). | `taskListController` (2 places), `userController.js:30` | `utils/escapeRegex.js`, length cap of 100. | `accessP1` "F-08" |
| F-09 | 03 | Medium | The auth rate limiter was off when no settings record existed. | `routes/authRoutes.js` | Skipped only when `authRateLimitEnabled === false` is set explicitly. | `accessP1` "F-09" |
| F-10 | 03 | Medium | `openRegistration` defaulted to `true`. The approved direction (D-007) is invite-only. | `models/AppSetting.js` | Default `false`. With no settings record, registration is closed. Production value unchanged (OA-002). | `accessP1` "F-10" |
| F-11 | 03 | Medium | A suspended user kept their active session. | `middleware/authMiddleware.js` (`attachUser`) | Users who are not active are signed out on their next request. | `accessP1` "F-11" |
| F-12 | 03 | Medium | A viewer could be assigned a task. Membership was checked, role was not. | `taskController.createTask/updateTask` | `policy.isAssignableMember` (active, not viewer). Members may assign only themselves. | `accessP1` "F-12" |
| F-13 | 03 | Low | A workspace-level manager who was not a project member could manage any project. | `projectController` (`canManage` fallback) | Managing a project needs a project manager role or system admin. | `accessP1` "F-13" |
| F-14 | 02 | Gap | No persistent ticket IDs, task types, acceptance criteria, blocked reason, restore or reopen. | `models/Task.js`, `models/Project.js` | Phase 2/3 work (see action plan). | `tasksP2`, `workflowP3` |
| F-15 | 05 | Medium | The `Notification.type` enum had no `task_mention`, so mention notices were dropped without an error. | `models/Notification.js` | Enum extended (`task_mention`, `task_blocked`, `task_reopened`, `task_overdue`, `integration`). | `accessP1` "F-15/F-16" |
| F-16 | 04 | High | `@mentions` on a confidential task notified and emailed people who could not see the task, title included. | `controllers/commentController.js` | Mentions are filtered to people who pass `canSeeTask`. | `accessP1` "F-15/F-16" |
| F-17 | 04 | High | The weekly report showed every project to every recipient, and the recipient list used old role names only. | `controllers/adminController.js`, `jobs/weeklyReport.js` | Per-recipient scope: system admins see all, managers see their projects. Sending is idempotent per day. Only a system admin can trigger a send. | `notifyP5` "weekly report…" |
| F-18 | 03 | Medium | Any project manager could delete a whole project. | `projectController.deleteProject` | System admin only. Managers archive. | `accessP1` "project delete…" |
| F-19 | 04 | Medium | `Task.isVisibleTo` compared a populated assignee with `.toString()`, which never matched. Assignees were locked out of their own confidential tasks on some pages. | `models/Task.js` | Compare IDs from populated or plain refs (`id()` helper). | `accessP1` "F-19" |
| F-20 | 09 | Critical (dependency) | `npm audit --omit=dev` reported critical advisories in the `mongodb` driver 6.x (GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj). | `package-lock.json` | `mongoose` ^9.13.6, `connect-mongo` ^6.0.0, `mongodb` ^7.9.1. `npm audit --omit=dev`: 0 vulnerabilities. | Full suite on the new versions |
| F-21 | 05 | Low | The partial unique index on `Project.key` (`$type: 'string'`) could not serve equality lookups, so lookups scanned the collection. | `models/Project.js` | Filter changed to `$exists: true`. The key is only ever set to a valid string. | `indexesP8` |

Notes:

- Dev-only: `nodemon` pulls a moderate `minimatch` advisory. Not shipped in production. Not auto-fixed, because `npm audit fix` would change unrelated packages.
- Mongoose 9 deprecates `{ new: true }`. All uses were changed to `returnDocument: 'after'`.

## AUD-02 Product and backlog

Routes, models, controllers and views were read end to end. The 50 feature specs in `docs/todo/features/` are reconciled in the feature inventory below. The existing `docs/active/build-tracker.md` showed phases 0–14 done except the Supabase bucket, which is blocked (OA-001).

## AUD-03 Auth and roles

Session: `express-session` + `connect-mongo`, cookie `httpOnly`, `sameSite`, `secure` in production, CSRF on all form posts. Passwords: bcrypt. Lockout: 5 failed logins lock the account for 10 minutes. Invites and password resets use hashed single-use tokens (`utils/tokens.js`). F-08 to F-13 and F-18 were fixed. Negative tests cover: non-member, viewer, member, outsider manager, suspended user, CSRF missing, rate limit.

## AUD-04 Confidentiality and QA

Every read path was checked for confidential tasks: detail, list, `/tasks`, kanban, My Tasks, search, CSV/Markdown/JSON export, notifications, mention emails, overdue digest, weekly report and API. All of them now use `services/taskPolicy.js`. QA: one transition service (`services/taskWorkflow.js`) for the task page, board XHR, bulk and API. F-01 to F-07, F-16, F-17 and F-19 were fixed.

## AUD-05 Data integrity

Ticket numbers come from an atomic `$inc` on `Project.taskCounter`, protected by a unique `{project, ticketNumber}` index. 50 parallel allocations gave 50 distinct numbers. Status changes are conditional (`version`). Deleting a task removes its ID from other tasks' dependencies and parents. A dependency cycle is refused. Archive is the default. Restore keeps the ticket ID and the history.

## AUD-06 Storage and privacy

Uploads: type allowlist (JPEG/PNG/WebP and document types), size limit, converted to WebP. Files go to a private Supabase bucket. Signed URLs (`createSignedUrl`, short TTL) are only made after the task visibility check (`taskController.getTask`). No public URLs. Live check: BLOCKED. The Supabase project host does not resolve (NXDOMAIN), see OA-001.

## AUD-07 UX and accessibility

The board had drag-and-drop only. A keyboard move form was added to each card, using the same transition rules. Task pages now explain why an action is unavailable. A 360 px check with Playwright on dashboard, My Tasks, `/tasks` and portfolio: no horizontal page scroll.

## AUD-08 Runtime and operations

`/healthz` comes before sessions. The server listens only after MongoDB connects. SIGTERM/SIGINT shut down cleanly. Cron jobs use `utils/jobLock.js` and now also delivery keys, so a second container or a restart does not send twice. Backup/restore was rehearsed on a throwaway `mongo:7.0` container (see `BACKUP-RESTORE-RUNBOOK.md`). A new admin Operations page shows job runs, integration events and feature flags.

## AUD-09 Tests and dependencies

| Run | Command | Node | Exit | Result |
|---|---|---|---|---|
| Baseline | `npm test` | 22.23.1 | 0 | 44/44 pass |
| Final | `npm test` | 22.23.1 | 0 | 113/113 pass (7 new files on mongodb-memory-server) |
| Final | `npx playwright test` | 22.23.1 | 0 | QR spec + app smoke (keyboard board move, 4 × 360 px) |
| Final | `npm audit --omit=dev` | 22.23.1 | 0 | 0 vulnerabilities |

## AUD-10 Competition and license

See `HELLOTASKS_COMPETITIVE_MATRIX.md`. The comparison is at concept level only. No code, assets or text were copied.

## AUD-11 Integrations and scoping

GitHub, HelloDeploy/Hello intake and the token API were built behind feature flags that are off by default, with mocked tests only. No external account was created or changed. Owner setup is in `OWNER-ACTIONS.md` (OA-004, OA-007).

## Feature inventory (50 specs in `docs/todo/features/`)

Status after this upgrade. Disposition: retain, improve, adopt concept, defer, reject. Deferred items have no internal usage evidence yet. They can be picked up when a real need appears (rubric in `00-MASTER-PLAN.md`: speculative work waits).

| INV | Spec | Status | Disposition | Evidence / reason |
|---|---|---|---|---|
| INV-01 | api-keys | VERIFIED WORKING (flag off) | adopt | `ApiToken`, `middleware/apiAuth.js`, `apiP6` |
| INV-02 | auto-assign-by-role | MISSING | defer | No evidence that teams want auto-assignment. Manual assign is enough for a small team. |
| INV-03 | automation-rules | MISSING | defer | Fixed rules (digest, reminders, intake) cover the known needs. A rules engine raises the risk of misfires. |
| INV-04 | blocked-atrisk-report | VERIFIED WORKING | improve | Blocked reason, portfolio "needs attention", daily digest (`notifyP5`) |
| INV-05 | burndown-chart | MISSING | defer | Depends on sprints (deferred) |
| INV-06 | calendar-view | MISSING | defer | Workload table and due-date sort cover the need. A calendar adds a lot of UI. |
| INV-07 | command-palette | MISSING | defer | Low value for a small user base |
| INV-08 | comment-reactions | MISSING | reject | No workflow value |
| INV-09 | csv-import-tasks | PARTIAL | merge | Replaced by Markdown plan import (validated, previewed, idempotent). CSV import was not built. |
| INV-10 | csv-pdf-export | VERIFIED WORKING (CSV/MD/JSON) | improve | `exportController`, formula sanitizing (`planImportP7`). PDF deferred: use the browser's print. |
| INV-11 | custom-avatars | MISSING | defer | Would need storage, which is blocked by OA-001. Initials are used. |
| INV-12 | dark-mode | MISSING | defer | Cosmetic |
| INV-13 | digest-emails | VERIFIED WORKING | adopt | `jobs/overdueDigest.js`, idempotent (`notifyP5`) |
| INV-14 | gantt-chart | MISSING | defer | Speculative. Dependencies and milestones give the planning data. |
| INV-15 | global-search | PARTIAL | improve | `/tasks` search by ticket ID, title and label across the user's projects. No comment or file search. |
| INV-16 | keyboard-shortcuts | PARTIAL | improve | Keyboard board moves. No global shortcut keys. |
| INV-17 | mention-in-description | MISSING | defer | Comment mentions work (F-15/F-16) |
| INV-18 | milestones | VERIFIED WORKING | adopt | `Milestone` model, project page, task field (`tasksP2`) |
| INV-19 | multiple-assignees | MISSING | defer | Breaks the single-owner and independent-review model. Use subtasks instead. |
| INV-20 | my-tasks-view | VERIFIED WORKING | improve | Review queue, pinned, blocked (`tasksP2`) |
| INV-21 | notification-preferences | VERIFIED WORKING | adopt | Per-type email opt-out, in-app always (`notifyP5`) |
| INV-22 | pinned-tasks | VERIFIED WORKING | adopt | `User.pinnedTasks` (`tasksP2`) |
| INV-23 | portfolio-view | VERIFIED WORKING | adopt | `/portfolio`, authorized counts (`tasksP2`) |
| INV-24 | print-friendly-view | MISSING | defer | Browser print and Markdown export are enough |
| INV-25 | private-notes | MISSING | defer | Overlaps with confidential tasks |
| INV-26 | project-activity-feed | PARTIAL | retain | Audit log and status history exist. No feed UI. |
| INV-27 | project-health-score | MISSING | reject | An opaque score. The portfolio shows the raw counts instead. |
| INV-28 | project-templates | MISSING | defer | Plan import covers repeatable setups |
| INV-29 | quick-add-task | MISSING | defer | New-task form is short already |
| INV-30 | recurring-tasks | MISSING | defer | No usage evidence |
| INV-31 | rest-api | VERIFIED WORKING (flag off) | adopt | `/api/v1` (`apiP6`) |
| INV-32 | saved-filters | MISSING | defer | Filters live in the URL and can be bookmarked |
| INV-33 | scheduled-weekly-report | VERIFIED WORKING | improve | Scoped per recipient (F-17) |
| INV-34 | sprints | MISSING | defer | Speculative for this team size |
| INV-35 | status-auto-progression | PARTIAL | retain | QA approval moves the task to completed when no lead sign-off is needed. Webhooks never change status on purpose. |
| INV-36 | story-points | MISSING | defer | Depends on sprints |
| INV-37 | subtasks | VERIFIED WORKING | adopt | `Task.parent`, one level (`tasksP2`) |
| INV-38 | task-activity-feed | VERIFIED WORKING | retain | Status history with notes, plus agent checkpoints on the task page |
| INV-39 | task-colour-coding | PARTIAL | retain | Priority, type and status badges |
| INV-40 | task-completion-report | PARTIAL | retain | Weekly report counts and exports |
| INV-41 | task-dependencies | VERIFIED WORKING | adopt | `dependsOn`, cycle check, submit gate (`tasksP2`, `workflowP3`) |
| INV-42 | task-tags | VERIFIED WORKING | adopt | `labels`, filter, search (`tasksP2`) |
| INV-43 | task-templates | PARTIAL | merge | Duplicate task plus plan import |
| INV-44 | task-watchers | MISSING | defer | Notifications go to assignee, submitter and reviewers |
| INV-45 | team-announcements | MISSING | reject | Out of scope for a task tool |
| INV-46 | time-estimate | MISSING | defer | No usage evidence |
| INV-47 | time-tracking | MISSING | defer | No usage evidence |
| INV-48 | two-factor-auth | MISSING | defer | Worth doing next for admins. Needs a TOTP library choice and a recovery-code flow. Listed as a follow-up in the action plan. |
| INV-49 | user-profile-page | IMPLEMENTED UNVERIFIED | retain | `views/users/show.ejs` exists. Not changed. |
| INV-50 | workload-view | VERIFIED WORKING | adopt | `/projects/:id/workload` (`tasksP2`) |

Also kept and verified: QR creator and PWA (Playwright QR spec passes).
