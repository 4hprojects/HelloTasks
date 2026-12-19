# Implementation Roadmap (Phase 0–10)

Approved scope: internal HelloTasks upgrade, autonomous execution within boundaries in 01. This is a dependency-aware plan, not evidence work has already been completed. Convert candidate tasks into stable work items after audit. Preserve existing completed work and verify it instead of duplicating it. Each task needs source/finding IDs, acceptance criteria, verification, priority, dependencies and owner action references. Prioritize release-blocking defects over phase labels.

| Phase | Candidate task seeds and output | Gate |
|---|---|---|
| 0 | HT-P00-001 baseline and docs; 002 inventory and findings; 003 competitor/licensing; 004 safe tests; 005 consolidated plan | Evidence and explicit limitations; no tracked application changes initially |
| 1 | HT-P01-001 authorization/confidentiality; 002 auth/invites; 003 critical fixes/data integrity; 004 runtime/dependency readiness; 005 regression baseline/docs | Critical fixes verified or affected operations disabled; no known release-blocking defects |
| 2 | HT-P02-001 task IDs/models; 002 core board/list/search; 003 archive/checklist/templates; 004 subtasks/dependency/recurrence; 005 multiple assignee only where useful | Persistent IDs, correct access, backward compatibility and verified task flows |
| 3 | HT-P03-001 workflow transition policy; 002 QA/lead review and proof; 003 scoped roles/viewers; 004 audit history and return/reopen | Independent QA and no bypass across all paths |
| 4 | HT-P04-001 My Tasks/planning; 002 milestones and portfolio; 003 calendar/workload; 004 evaluate sprint/Gantt/time tracking | Internal need demonstrated, correct counts and accessible workflows |
| 5 | HT-P05-001 notification preferences/delivery; 002 event/job idempotency; 003 weekly reports; 004 automation rules | No duplicate jobs or data leaks; events and reports verified |
| 6 | HT-P06-001 scoped API/token/webhook; 002 GitHub evidence/status; 003 HelloDeploy status; 004 generic Hello intake/adapters; 005 optional adapters justified | Disabled by default, verified local contract; live only if approved |
| 7 | HT-P07-001 Markdown preview/import/export; 002 plan/task revision & dependencies; 003 agent status/checkpoint; 004 owner-action flow; 005 scoped agent API and QA handoff | Safe, idempotent import and resumed workflow demonstrated |
| 8 | HT-P08-001 responsive/accessible UX; 002 query/index/performance; 003 monitor/error/job visibility; 004 QR regression | Baseline comparison and verified usability/performance, regressions addressed |
| 9 | HT-P09-001 comprehensive regression/security; 002 isolated backup/restore and migration; 003 release rehearsal, runbooks and rollback; 004 final report | No known release-blocking critical gaps in ready scope, any flags/limitations explicit |
| 10 | HT-P10-001 maintenance cadence; 002 docs/backlog reconcile; 003 owner actions/remaining risk; 004 handoff and continuous improvement list | Verified deliverables, durable next steps; no false deployed status |

## Dependency rules
P0 informs all phases. P1 auth checks before any exposure or integrations. P2 core tasks before QA changes; preserve existing QA even during P1/P2. P3 checks before agent/status automation. P5 job conventions before webhooks if they depend on jobs. P6 scoped API supports P7 agent access, but manual Markdown importer/checkpoint may start sooner. P8 usability/regression work occurs in every phase; do not defer serious issues. P9 depends only on releasable scope, not optional or disabled external services. P10 can run concurrent documentation/maintenance preparation. A failed gate blocks dependent work; continue independent safe tasks.

## Scheduling
After audit derive realistic effort ranges from repository, test coverage and dependencies. No invented date estimates. Maintain ready queue by P0/P1/P2/P3 delivery priority, then dependency order and impact. For each phase update tracker and provide short summary. Continue automatically while tasks remain ready. Owner-action blocked items do not stop the queue. When all remaining items are blocked, conclude partial with explicit handoff. If optional feature is low value, disposition and rationale must appear in inventory/decision log. Implement verified in-scope baseline fully, not just recommendations.

## Final acceptance
Final audit vs actual code/verified scope list, quality/test summary, owner-action status, documented decisions, approved exclusions, launch/rollback readiness, remaining risks. Production activation is a separate authorized action, not implied by complete code.
