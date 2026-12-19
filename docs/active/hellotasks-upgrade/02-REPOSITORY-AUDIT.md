# Phase 0: Repository Audit and Baseline

Status: NOT RUN in this package. This is an execution specification, not verified findings.

## Audit contract
Target active 4hprojects/HelloTasks, not HelloTasks_old. Record remote, branch, commit SHA, date/time, worktree changes, runtime and package manager. Inspect all applicable repository instructions. Preserve user changes; use a disposable copy/worktree, fixtures and non-production configuration for test commands. Do not modify tracked application files during initial audit. Review existing docs, issues, PRs and previous audit outputs before recreating anything.

## Coverage
| ID | Area | Required evidence |
|---|---|---|
| AUD-01 | Identity and baseline | HEAD, tree, dependency manifest/lockfile, runtime |
| AUD-02 | Product and backlog | Actual routes, models, controllers, views, docs, issue IDs; status per feature |
| AUD-03 | Auth and roles | Session lifecycle, invitations, route and object-level negative tests |
| AUD-04 | Confidentiality and QA | Cross-project masking, transitions, direct URL/search/export/report checks |
| AUD-05 | Data integrity | Indexes, ticket counters, archive, concurrent updates, orphan prevention |
| AUD-06 | Storage and privacy | Attachment visibility, validation, signed URLs, retention and secrets |
| AUD-07 | UX and accessibility | Responsive audit, keyboard workflows, empty/loading/error states |
| AUD-08 | Runtime/operations | Startup/shutdown, health, schedulers, backup/restore, deployment assumptions |
| AUD-09 | Tests and dependencies | Inspect scripts; execute safe existing checks, record commands/results |
| AUD-10 | Competition and license | Current source/revision/license evidence or unavailable status |
| AUD-11 | Integrations/scoping | GitHub/HelloDeploy/API/AI feasibility, boundaries, owner setup |

## Leads to verify
December preliminary review identified Express/EJS/vanilla JS/Mongoose, sessions, Resend, Supabase Storage, scheduled jobs, potential Node >=22 requirement, seven-column Kanban, confidentiality, lead/QA review, reports and QR creator. These are leads only. Inspect actual package constraints rather than forcing an older ecosystem Node baseline. Check docs/active, reference, todo, done and archived decisions if present. Reconcile the previously described backlog (historically about 50 features, count must be verified). Do not assume older MVP notes describe current code.

## Tests and safety
Inspect scripts and lifecycle hooks before running. Use existing lockfile, package manager and isolated credentials. Execute relevant equivalents of npm ci, npm test, browser tests and dependency checks only where safe; do not run auto-fix commands blindly. Capture command, version, environment, date, exit, pass/fail/skip counts and sanitized output. Never test production or reveal secrets. If unavailable, record explicit limitations. For security findings record paths/line ranges, safe reproduction, impact, priority, remediation and regression test.

## Required outputs
Create or refresh HELLOTASKS_AUDIT_REPORT.md, HELLOTASKS_COMPETITIVE_MATRIX.md, HELLOTASKS_ACTION_PLAN.md and HELLOTASKS_AUDIT_TRACKER.md in the existing docs structure. Preserve provenance and prior results. Use stable AUD/finding IDs and link each HT-Pxx task to source evidence and acceptance criteria. Record coverage gaps, separate confirmed from assumed. Classify findings severity separately from implementation priority. For each feature use 04-FEATURE-INVENTORY.md taxonomy.

## Gate
Phase 0 is complete when all safely accessible areas are inspected and gaps documented. If gaps prevent validating a particular operation, block that operation rather than inventing evidence. Start safe verified Phase 1 tasks automatically, then any independent ready tasks. Critical blockers prevent dependent release, not unrelated development. No owner approval repeat for normal in-scope work.
