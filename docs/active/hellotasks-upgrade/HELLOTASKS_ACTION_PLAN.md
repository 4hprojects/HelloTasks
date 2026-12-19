# HelloTasks Action Plan

Plan HT-PLAN-2026-12-19-v1, revision 2026-12-20. Each task links to its finding (F-xx, see `HELLOTASKS_AUDIT_REPORT.md`) or inventory entry (INV-xx). The current status of each task is in `HELLOTASKS_AUDIT_TRACKER.md`.

Priority: P0 critical/security, P1 core workflow, P2 internal productivity, P3 optional.

## Phase 1 — Security and reliability

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P01-001 | P0 | F-01, F-02, F-12, F-13, F-16, F-19 | Central access policy `services/taskPolicy.js`, used by every read path | A non-member, viewer or member without access gets no confidential or other-project data from any page, export, notice or API. Tests in `accessP1`. |
| HT-P01-002 | P0 | F-09, F-10, F-11, F-18 | Auth hardening: limiter fails closed, invite-only default, suspended users signed out, project delete for system admins only | `accessP1` |
| HT-P01-003 | P1 | F-08 | Escape regex search, cap length | `accessP1` "F-08" |
| HT-P01-004 | P0 | F-20 | Runtime and dependencies: Node 22, mongoose 9, connect-mongo 6, mongodb 7 | `npm audit --omit=dev` 0, full suite passes |
| HT-P01-005 | P0 | AUD-09 | Integration test harness (`mongodb-memory-server`, fixtures, real app via `createApp`) | Suites run without any shared database |

## Phase 2 — Task model

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P02-001 | P1 | F-14 | Ticket keys and numbers, plus a backfill script (dry run by default) | Unique under parallel load. Backfill is idempotent. `tasksP2`. |
| HT-P02-002 | P1 | F-14, INV-37/41/42 | Type, labels, acceptance criteria, blocked reason, owner action, subtasks, dependencies, version | Cross-project and cyclic relations refused. `tasksP2`. |
| HT-P02-003 | P1 | INV-15 | Search by ticket, label and type. Restore from archive. | `tasksP2`, `workflowP3` |
| HT-P02-004 | P3 | INV-19/30/43 | Templates, recurrence, multiple assignees | DEFERRED: no usage evidence (D-027) |

## Phase 3 — QA workflow

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P03-001 | P0 | F-03, F-06 | One transition service with conditional updates, used by page, board, bulk and API | `workflowP3` scenarios 2 and 4 |
| HT-P03-002 | P0 | F-04, F-05, F-07 | Independent review, criteria confirmation, evidence or note on submit, field restrictions, approval reset on edit | `workflowP3` |
| HT-P03-003 | P1 | F-04 | System admin override with reason, audited | `workflowP3` scenario 3 |
| HT-P03-004 | P1 | F-14 | Reopen completed work, keep history | `workflowP3` "reopen…" |

## Phase 4 — Planning

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P04-001 | P2 | INV-20/22 | My Tasks: review queue, pinned, blocked | `tasksP2` |
| HT-P04-002 | P2 | INV-18/23 | Milestones, portfolio page with authorized counts | `tasksP2` |
| HT-P04-003 | P2 | INV-50 | Workload table | `tasksP2` |
| HT-P04-004 | P3 | INV-05/06/14/34/36/47 | Sprints, Gantt, calendar, time tracking | DEFERRED (D-027) |

## Phase 5 — Automation and reports

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P05-001 | P2 | INV-21, F-16 | Notification preferences. Notices never reach people who cannot see the task. | `notifyP5` |
| HT-P05-002 | P1 | AUD-08 | Idempotent deliveries (`ht_notification_deliveries`). Daily overdue/blocked digest. | `notifyP5` |
| HT-P05-003 | P0 | F-17 | Weekly report scoped per recipient, with review age and owner-action counts | `notifyP5` |
| HT-P05-004 | P2 | INV-10 | CSV/Markdown/JSON export, formula-safe | `planImportP7` |

## Phase 6 — Integrations (flags off by default)

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P06-001 | P2 | INV-01/31 | Scoped API tokens and `/api/v1` | `apiP6` |
| HT-P06-002 | P2 | AUD-11 | GitHub webhook: HMAC check, dedupe, explicit repo mapping, evidence only | `apiP6` (mocked) |
| HT-P06-003 | P2 | AUD-11 | Hello intake contract (HelloDeploy and others), signed and time-limited | `apiP6` (mocked), `docs/reference/hello-intake-contract.md` |

## Phase 7 — Agent and Markdown workflow

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P07-001 | P1 | `10-AI-AGENT-INTEGRATION.md` | Markdown plan import: parse, preview, confirm, idempotent | `planImportP7` |
| HT-P07-002 | P2 | same | Markdown/JSON export that round-trips | `planImportP7` |
| HT-P07-003 | P2 | same | Agent checkpoints and claim leases. Agents cannot approve. | `apiP6` |
| HT-P07-004 | P2 | same | Owner-action field on tasks, shown on the task page and in the portfolio | `tasksP2`, smoke render |

## Phase 8 — UX, performance and operations

| Task | Pri | Source | Work | Acceptance |
|---|---|---|---|---|
| HT-P08-001 | P1 | AUD-07 | Keyboard board moves, explanations for unavailable actions, 360 px layout | Playwright `appSmoke`, `workflowP3` |
| HT-P08-002 | P2 | F-21 | Indexes for new queries | `indexesP8` (no collection scans) |
| HT-P08-003 | P2 | AUD-08 | Admin Operations page | Smoke render 200 |
| HT-P08-004 | P1 | D-013 | QR creator regression | Playwright QR spec |

## Phase 9–10 — Release prep and maintenance

| Task | Pri | Work | Acceptance |
|---|---|---|---|
| HT-P09-001 | P0 | Backup/restore and migration rehearsal on a throwaway database | `BACKUP-RESTORE-RUNBOOK.md`, evidence in UPDATE-TRACKING |
| HT-P09-002 | P1 | Environment manifest, release notes, rollback | `docs/reference/environment-variables.md`, `RELEASE-NOTES.md` |
| HT-P10-001 | P2 | Maintenance cadence | `16-MAINTENANCE-STRATEGY.md` plus the tracker's follow-ups |

## Follow-ups (not in this release)

| Task | Pri | Why |
|---|---|---|
| HT-FU-001 | P2 | Two-factor auth for system admins (INV-48). Needs a choice of TOTP library and a recovery-code design. |
| HT-FU-002 | P3 | Comment and file search (INV-15) |
| HT-FU-003 | P3 | Watchers (INV-44), once people ask for them |
