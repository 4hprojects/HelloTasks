# HelloTasks Competitive Matrix

Revision 2026-12-20, plan HT-PLAN-2026-12-19-v1.

## Evidence status

The upstream repositories, their revisions and their LICENSE files were **not fetched in this session**. Revision and license are UNVERIFIED. This matters little here, because nothing was reused: no source, UI, text, art or branding. Each concept below was built independently in HelloTasks' own stack (Express/EJS/vanilla JS/MongoDB). Before any proposal to reuse actual code, check the exact source, revision and license first (rule in `14-COMPETITIVE-ANALYSIS.md`).

The "concept" column describes general product ideas that are common across task tools. It makes no claim about how a given product implements them.

## Matrix

| Concept | Seen in (general, unverified) | HelloTasks status / evidence | Internal benefit | Effort / risk | Decision / task |
|---|---|---|---|---|---|
| Short ticket keys (KEY-12) | Plane, Vikunja (identifiers) | VERIFIED: `services/ticketService.js`, `tasksP2` | High: agents, commits and people can refer to work | Medium: counter, backfill script | Adopted, HT-P02-001 |
| Task relations / dependencies | Vikunja, Plane | VERIFIED: `dependsOn` with cycle check, submit gate | High: ordering of agent work | Medium | Adopted, HT-P02-002 |
| Subtasks / hierarchy | tududi, Vikunja, Plane | VERIFIED: one level, same project | Medium | Low | Adopted, HT-P02-002 |
| Labels | most tools | VERIFIED | Medium: filtering | Low | Adopted, HT-P02-002 |
| Milestones / cycles | Plane | Milestones VERIFIED. Cycles/sprints deferred. | Medium | Sprints: high, speculative | Milestones adopted (HT-P04-002). Sprints deferred. |
| Board drag-and-drop | Planka, Kan | Existed. Keyboard alternative added (VERIFIED Playwright). | High: accessibility | Low | Improved, HT-P08-001 |
| Calendar / Gantt views | Vikunja, Plane | MISSING | Low for current team | High UI cost | Deferred |
| Daily planning / focus / time tracking | Super Productivity, tududi | My Tasks gained pinned, review queue and blocked sections. Time tracking not built. | Medium | Time tracking: medium, speculative | Partly adopted (HT-P04-001). Time tracking deferred. |
| Recurring tasks | tududi, Vikunja | MISSING | Low (no evidence) | Medium | Deferred |
| Markdown as source of tasks | Tasks.md | VERIFIED: plan format v1 import/export, preview, idempotent | High: AI-agent plans become tasks | Medium | Adopted, HT-P07-001/002 |
| API tokens / REST API | Vikunja, Plane | VERIFIED (flag off): scoped hashed tokens, `/api/v1` | High for agent work | Medium: security | Adopted, HT-P06-001 |
| Webhooks / Git integration | Plane, Vikunja | MOCK-VERIFIED (flag off): GitHub PR/commit evidence, Hello intake | Medium | Needs owner setup (OA-004, OA-007) | Adopted, HT-P06-002/003 |
| Independent QA review and lead sign-off | Uncommon in these tools | VERIFIED: core HelloTasks feature, hardened | High: proof of work | — | Retained and improved, HT-P03 |
| Confidential tasks | Uncommon | VERIFIED on every read path | High | — | Retained and improved, HT-P01 |
| Automation rules engine | Plane (automations) | Fixed rules only | Low, risk of misfires | High | Deferred |
| Notification preferences | most tools | VERIFIED | Medium | Low | Adopted, HT-P05-001 |
