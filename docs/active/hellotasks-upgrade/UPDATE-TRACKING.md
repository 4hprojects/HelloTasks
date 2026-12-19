# HelloTasks Update Tracking and Handoff

Plan revision HT-PLAN-2026-12-19-v1. Last checkpoint 2026-12-20.

## Baseline

| Item | Value |
|---|---|
| Repository | `4hprojects/HelloTasks` |
| Base | `main` at `831348d`, with uncommitted earlier P2/P3 work in the tree (kept) |
| Work branch | `ht-upgrade`, pushed. Commit `0975cf8`; PR #1 to `main` open (OA-006 done 2026-12-20). |
| Runtime | Node 22.23.1 via nvm (`source ~/.nvm/nvm.sh && nvm use 22`). Machine default 20.20.2 is too old. |
| Test databases | `mongodb-memory-server` (tests), throwaway `mongo:7.0` Docker container (rehearsal). No shared or production database was used. |
| Owner scope | Autonomous within `01-AGENT-INSTRUCTIONS.md`. No deploy, no production data, no external accounts. |

## Phase register

| Phase | Status | Evidence |
|---|---|---|
| 0 Audit | VERIFIED | `HELLOTASKS_AUDIT_REPORT.md` (F-01–F-21, INV-01–50), matrix (licenses unverified), action plan, tracker |
| 1 Reliability/security | VERIFIED | `tests/accessP1.test.js` 16/16, `npm audit --omit=dev` 0 |
| 2 Tasks | VERIFIED | `tests/tasksP2.test.js` 12/12. Templates/recurrence/multi-assignee DEFERRED (D-027). |
| 3 QA/governance | VERIFIED | `tests/workflowP3.test.js` 11/11 |
| 4 Planning | VERIFIED | `tasksP2` (My Tasks, milestones, portfolio, workload). Sprints/Gantt/calendar/time DEFERRED. |
| 5 Automation/reports | VERIFIED | `tests/notifyP5.test.js` 7/7, export in `planImportP7` |
| 6 Integrations | MOCK-VERIFIED, flags off | `tests/apiP6.test.js` 11/11. Enabling needs OA-004/005/007. |
| 7 Agent workflows | VERIFIED (import/export), MOCK-VERIFIED (checkpoints via API) | `tests/planImportP7.test.js` 9/9, `apiP6` |
| 8 UX/performance | VERIFIED | Playwright `appSmoke` 5/5, QR spec, `tests/indexesP8.test.js` 2/2 |
| 9 Release prep | VERIFIED (docs + rehearsal); release NOT STARTED | `BACKUP-RESTORE-RUNBOOK.md`, `RELEASE-NOTES.md`. Release gated by OA-006/OA-009. |
| 10 Maintenance | VERIFIED (docs) | Cadence below |

Task-level status: `HELLOTASKS_AUDIT_TRACKER.md`.

## Test evidence (2026-12-20, Node 22.23.1)

| Command | Exit | Result |
|---|---|---|
| `npm test` (baseline, before changes) | 0 | 44 tests, 44 pass |
| `npm test` (final) | 0 | 113 tests, 113 pass, 0 fail. No Mongoose deprecation warnings. |
| `npx playwright test` (final) | 0 | QR creator spec + `appSmoke` (keyboard board move, 360 px on dashboard, My Tasks, `/tasks`, portfolio) all pass |
| `npm audit --omit=dev` | 0 | 0 vulnerabilities (dev-only nodemon/minimatch moderate remains) |
| Smoke render (memory DB, fixtures) | — | 23 pages, all HTTP 200 |
| Docker rehearsal (`mongo:7.0`, throwaway) | — | Seed → `mongodump` → backfill dry run (1 task) → `--apply` (0 left) → drop → `mongorestore` 15 docs, 0 failed → counts and indexes match the pre-migration state |

Test files added: `tests/accessP1`, `tasksP2`, `workflowP3`, `notifyP5`, `apiP6`, `planImportP7`, `indexesP8`, `tests/helpers/*`, `tests/browser/appTestServer.js`, `tests/browser/appSmoke.spec.js`. Changed: `tests/reliabilityP2.test.js` (server wiring moved to `app.js`: same ordering assertions on the new file, plus a behavioural `/healthz` check). No test was removed or weakened.

## Changed paths (summary)

- New: `app.js`, `config/features.js`, `services/{taskPolicy,taskWorkflow,ticketService,notificationService,planParser,planImport,webhooks}.js`, `controllers/{taskList,taskWorkflow,planning,planImport,export,token,api}Controller.js`, `middleware/apiAuth.js`, `models/{Milestone,NotificationDelivery,AgentCheckpoint,ApiToken,IntegrationEvent}.js`, `routes/{apiRoutes,portfolioRoutes}.js`, `jobs/overdueDigest.js`, `utils/escapeRegex.js`, `scripts/backfill-ticket-ids.js`, views for import, workload, tokens, portfolio, operations, preferences, `public/css/upgrade.css`.
- Changed: models Task/Project/User/Notification/AppSetting, auth and project middleware, task/project/comment/admin/notification controllers, jobs, routes, task and project views, `server.js`, `package.json`/lock.
- Migrations: additive fields only. `scripts/backfill-ticket-ids.js` (dry run by default). Rollback: redeploy `831348d` (old code ignores new fields) and, for data, restore the pre-migration backup.

## Open owner actions

OA-001 Supabase restore, OA-002 registration setting, OA-003 production migrations, OA-008 Node 22 on host, OA-009 deploy approval. Optional: OA-004 GitHub, OA-005 API, OA-007 Hello intake. Details: `OWNER-ACTIONS.md`.

## Maintenance cadence (Phase 10)

| When | Check |
|---|---|
| Every change | `npm test` and `npx playwright test` on Node 22 |
| Weekly | Admin → Operations: failed jobs, failed integration events |
| Monthly | `npm audit --omit=dev`, `npm outdated`. Upgrade patch/minor versions with the full suite. |
| Quarterly | Backup restore drill (`BACKUP-RESTORE-RUNBOOK.md`). Review API tokens and revoke unused ones. Review deferred items (D-027) against real requests. |

## Checkpoint 2026-12-20

- Verified: all Phase 0–10 tasks listed above, except the items marked DEFERRED, BLOCKED or gated by an owner.
- Blocked: Supabase live storage check (OA-001).
- Not done by design: merge, deploy, production migrations (OA-003, OA-009). Committed and pushed with owner approval (OA-006, PR #1).
- Remaining risk: mongoose 8→9 is a major upgrade. It passed every test here, but run the production smoke checklist right after deploy. Integrations were tested with mocks only.
- Next exact step for the owner: review and merge PR #1, then OA-008 → OA-009 → OA-002 → OA-003.
- Next exact step for a later agent session: `git status`, check for drift against this checkpoint, `nvm use 22 && npm ci && npm test`, then pick up follow-ups HT-FU-001… in `HELLOTASKS_ACTION_PLAN.md`.
