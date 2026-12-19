# Testing, Verification and Definition of Done

## Test levels
- Unit: validation, status transition matrix, permissions, IDs/counters, dependency graph, parser, idempotency, notification calculations.
- Integration: API/services with isolated database/storage mocks; transactions or version checks, search, archive, reports, job/retry.
- Browser/system: actual login/invite, navigation, project/task creation, submission, review, return, approval, board/list, mobile and keyboard UX.
- Security regression: unauthorized cross-project/confidential access, stale memberships, self-approval, bad tokens/signatures, session/CSRF, injection/XSS, upload boundaries and unsafe export data.
- Operations: startup/config failure, recovery, backup/restore isolated, job restart, migration dry run/rollback, health and rollback smoke.

## Test gate matrix
| Gate | Minimum expected evidence |
|---|---|
| Phase 0 | Actual script inventory, baseline command/results and limitations |
| 1 | Auth, permission, critical fixes, startup, preserved routes |
| 2 | Task create/edit/filter, IDs, archive, concurrency and dependencies |
| 3 | Full QA return/review workflow and denied bypass |
| 4 | Project reporting/planning and correct data visibility |
| 5 | Rule idempotency, retries, scoped reports |
| 6 | Integration contract fixture/mocks, denial, disabled behavior |
| 7 | Import/idempotency, scopes, checkpoint, independent review |
| 8 | Responsive/accessibility, measured query/performance checks |
| 9 | Regression suite and safe restore/migration/release rehearsal |
| 10 | Documentation and maintenance/handoff checks |

Inspect actual scripts and use lockfile; test in disposable DB and services. Never use real user data or production creds. Record command, environment, runtime, commit, time, pass/fail/skip, sanitized output/artifact refs. Mocks demonstrate contracts, not live connectivity. Missing browser/test service is a blocker with workarounds and evidence, not automatic pass. Do not remove failing tests just to green the suite. Fix or disclose failures with regression and severity.

## Definition of done per task
Acceptance criteria linked to test or observable evidence; reviewed diff; negative permission cases when applicable; no unrelated changes; data migrations and rollback documented/tested; tracker and relevant docs updated. Status verified only when actual acceptance passes. For an inaccessible integration use implemented-unverified/mock-verified as qualified evidence and keep disabled. Distinguish release candidate from deployed.

## Regression baseline
Retain known behavior of auth, sessions, member roles, existing board/status, confidentiality, QA/lead approval, project/task history, attachments, reports, notifications, QR utility and existing URLs. Baseline each before changing. Explicitly document justified intentional behavior changes and compatibility approach.
