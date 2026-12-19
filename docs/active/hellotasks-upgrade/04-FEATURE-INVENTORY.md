# Feature Inventory and Backlog Reconciliation

This register starts as a list of audit targets, not a claim of implementation. Import every repository feature/specification and old issue, add or split as needed. Keep original IDs and paths for traceability. One record per coherent feature; merge duplicates using references.

| Group | Feature audit targets | Roadmap |
|---|---|---|
| Access | auth, sessions, reset, invite, project roles, confidential tasks, viewer, audit log | 1/3 |
| Tasks | Kanban, list, IDs, types, status, notes, due dates, priority, checklists, tags, search, filters, pagination, bulk, duplication, archive | 2 |
| Structure | subtasks, dependencies, recurrence, templates, multiple assignees | 2 |
| QA | review submission, return/rejection, independent QA, lead sign-off, proof, history | 3 |
| Personal | My Tasks, pinned, daily view, reminders, estimates/time tracking if needed | 4 |
| Projects | milestones, portfolio, calendar, sprint, Gantt, workload, progress report | 4 |
| Collaboration | comments, notifications, watchers, activity, preferences, scheduled reports | 5 |
| Automation | rules, event jobs, retry, deduplication, exports | 5 |
| Integration | API/API keys, GitHub issue/PR/commit, webhooks, Hello platform adapters | 6 |
| Agent | Markdown input/output, plan/task mappings, checkpoints, acceptance/test evidence, owner actions | 7 |
| UX/ops | responsive, accessible, error/empty states, performance, backups, monitoring | 1/8/9 |
| Utility | QR creator/PWA/routes/export and tests, preserved | 1/8 |

## Required classifications
VERIFIED WORKING: behavior passed safe test/demonstration. IMPLEMENTED UNVERIFIED: source exists but behavior not proven. PARTIAL: requirements incomplete. PLANNED: spec only. MISSING: no evidence or implementation. NOT APPLICABLE: scope exclusion with rationale. BLOCKED: cannot establish facts because explicit prerequisite missing. Never equate README claim to verified behavior.

## Record template
| Feature ID | Feature | Existing spec/path/issue | Status | Actual evidence/commit/test | Gap | Disposition | HT task | Dependencies | Acceptance |
|---|---|---|---|---|---|---|---|---|---|
| INV-001 | Populate from audit | TBD | Not assessed | TBD | TBD | TBD | TBD | TBD | TBD |

For disposition choose retain, improve, merge, adopt concept, defer, reject. Record reason for low-value candidates. Do not delete old docs before mapping and archiving. Rank P0 critical unblock/security, P1 core workflow, P2 internal productivity, P3 optional. Security severity has separate scale. Preserve data, current ticket IDs and user workflow during migration. Every action must have measurable acceptance and rollback where relevant.
