# HelloTasks Audit Tracker

Revision 2026-12-20. Status per task. VERIFIED means the acceptance test passed in this session (Node 22.23.1, mongodb-memory-server). MOCK-VERIFIED means tested with mocked external parties and switched off by flag. Nothing here is deployed.

| Task | Status | Evidence | Owner action |
|---|---|---|---|
| HT-P00-001 Baseline | VERIFIED | Audit report AUD-01 | — |
| HT-P00-002 Feature/security reconciliation | VERIFIED | Findings F-01–F-21, INV-01–50 | — |
| HT-P00-003 Competitor/license matrix | PARTIAL | Concept matrix done. Upstream revisions and licenses unverified (no reuse, so not blocking). | — |
| HT-P00-004 Baseline tests | VERIFIED | 44/44 before changes | — |
| HT-P00-005 Backlog | VERIFIED | `HELLOTASKS_ACTION_PLAN.md` | — |
| HT-P01-001 Access policy | VERIFIED | `accessP1` 16/16 | — |
| HT-P01-002 Auth hardening | VERIFIED | `accessP1` | OA-002 (production setting) |
| HT-P01-003 Regex escaping | VERIFIED | `accessP1` | — |
| HT-P01-004 Runtime/deps | VERIFIED | `npm audit --omit=dev` 0 | OA-008 (Node 22 on host) |
| HT-P01-005 Test harness | VERIFIED | `tests/helpers/*` | — |
| HT-P02-001 Ticket IDs | VERIFIED | `tasksP2` 12/12, Docker rehearsal | OA-003 (production backfill) |
| HT-P02-002 Task fields/relations | VERIFIED | `tasksP2` | — |
| HT-P02-003 Search/restore | VERIFIED | `tasksP2`, `workflowP3` | — |
| HT-P02-004 Templates/recurrence/multi-assignee | DEFERRED | D-027 | — |
| HT-P03-001 Transition service | VERIFIED | `workflowP3` 11/11 | — |
| HT-P03-002 Independent QA rules | VERIFIED | `workflowP3` | — |
| HT-P03-003 Audited override | VERIFIED | `workflowP3` | — |
| HT-P03-004 Reopen | VERIFIED | `workflowP3` | — |
| HT-P04-001 My Tasks | VERIFIED | `tasksP2` | — |
| HT-P04-002 Milestones/portfolio | VERIFIED | `tasksP2` | — |
| HT-P04-003 Workload | VERIFIED | `tasksP2` | — |
| HT-P04-004 Sprints/Gantt/calendar/time | DEFERRED | D-027 | — |
| HT-P05-001 Preferences | VERIFIED | `notifyP5` 7/7 | — |
| HT-P05-002 Idempotent delivery, digest | VERIFIED | `notifyP5` | — |
| HT-P05-003 Scoped weekly report | VERIFIED | `notifyP5` | — |
| HT-P05-004 Export | VERIFIED | `planImportP7` | — |
| HT-P06-001 Token API | MOCK-VERIFIED, off | `apiP6` 11/11 | OA-005 (decide to enable) |
| HT-P06-002 GitHub webhook | MOCK-VERIFIED, off | `apiP6` | OA-004 |
| HT-P06-003 Hello intake | MOCK-VERIFIED, off | `apiP6` | OA-007 |
| HT-P07-001 Plan import | VERIFIED | `planImportP7` 9/9 | — |
| HT-P07-002 Plan export | VERIFIED | `planImportP7` | — |
| HT-P07-003 Agent checkpoints/leases | MOCK-VERIFIED, off (needs API flag) | `apiP6` | OA-005 |
| HT-P07-004 Owner-action field | VERIFIED | Smoke render, `tasksP2` | — |
| HT-P08-001 Keyboard/360 px | VERIFIED | Playwright `appSmoke` 5/5 | — |
| HT-P08-002 Indexes | VERIFIED | `indexesP8` 2/2 | — |
| HT-P08-003 Operations page | VERIFIED (render) | Smoke render 200 | — |
| HT-P08-004 QR regression | VERIFIED | Playwright QR spec | — |
| HT-P09-001 Backup/restore rehearsal | VERIFIED (throwaway container) | `BACKUP-RESTORE-RUNBOOK.md` | OA-003 (production run) |
| HT-P09-002 Env manifest/release notes | VERIFIED (docs) | `RELEASE-NOTES.md` | — |
| HT-P10-001 Maintenance | VERIFIED (docs) | `UPDATE-TRACKING.md` cadence | — |
| Supabase storage live check | BLOCKED | Supabase host NXDOMAIN | OA-001 |
| Production release | NOT STARTED (needs authority) | — | OA-006, OA-009 |
