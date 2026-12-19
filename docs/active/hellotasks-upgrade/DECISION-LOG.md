# HelloTasks Decision Log

Revision 2026-12-19. Append new decisions with stable IDs; do not overwrite historical decisions. Distinguish confirmed owner direction, recommended package baseline and agent decisions pending repository verification.

| ID | Date | Status | Decision | Rationale / impact |
|---|---|---|---|---|
| D-001 | 2026-12-19 | Owner confirmed | Primarily internal Hello Ecosystem platform | Prioritize actual internal needs over commercial SaaS parity |
| D-002 | 2026-12-19 | Owner confirmed | Claude Code autonomous implementation within approved scope | Resolve routine ambiguity and implement without repeated phase approvals |
| D-003 | 2026-12-19 | Owner confirmed | Continue other work when owner dependency exists | Maintain actionable owner register and revisit blockers |
| D-004 | 2026-12-19 | Baseline | Retain Node/Express/EJS/vanilla JS/CSS/MongoDB architecture | Existing stack protected; verify actual versions |
| D-005 | 2026-12-19 | Ecosystem standard | MongoDB authentication; no primary Supabase Auth migration | Supersedes older proposed shared Supabase account direction |
| D-006 | 2026-12-19 | Baseline | Supabase storage boundary; private file authorization | Verify actual implementation and preserve security |
| D-007 | 2026-12-19 | Baseline | Invite-only default, scoped roles, no public registration | Internal-first with controlled collaborators |
| D-008 | 2026-12-19 | Baseline | Archive by default; immutable ticket code; independent QA | Protect history and proof of work |
| D-009 | 2026-12-19 | Baseline | HelloDeploy preferred subject to readiness/owner release | No live migration assumption |
| D-010 | 2026-12-19 | Baseline | Manual/local-first agent workflow and disabled external adapters | No paid API required, private data protected |
| D-011 | 2026-12-19 | Baseline | Phase 0 audit then continuous in-scope execution | Earlier audit stop gate superseded for approved scope; safety gates remain |
| D-012 | 2026-12-19 | Baseline | No unapproved external write, billing, destructive migration or production release | Full development authority, operational guardrails retained |
| D-013 | 2026-12-19 | Baseline | Preserve QR creator and verified functionality | Avoid unrelated regression |
| D-014 | 2026-12-19 | Baseline | Independent competing product concepts only | Verify licenses; no copied proprietary/source assets |
| D-015 | 2026-12-19 | Agent | Package moved from `docs/todo/HelloTasks-Implementation-Package/HelloTasks-Implementation/` to `docs/active/hellotasks-upgrade/` | The prompt named the active path. Moved (it was untracked, so plain `mv`). Reversible. |
| D-016 | 2026-12-19 | Agent | Work on new branch `ht-upgrade`, carry the dirty tree, no commits | Non-destructive. Release via OA-006. |
| D-017 | 2026-12-19 | Agent | Integration tests use `mongodb-memory-server` (devDependency) through `tests/helpers/` | Never touch `MONGO_URI` or shared data. Real app via new `app.js` `createApp()`, with `server.js` keeping only start/stop. |
| D-018 | 2026-12-19 | Agent | Upgrade mongoose ^9.13.6, connect-mongo ^6.0.0, direct mongodb ^7.9.1 | Critical driver advisories (F-20). Full suite passed on the new versions. connect-mongo v6 exports `{ MongoStore }`. `{ new: true }` replaced by `returnDocument: 'after'`. Rollback: previous lockfile. |
| D-019 | 2026-12-19 | Agent | Central policy module `services/taskPolicy.js` for all read and edit decisions | One rule set for pages, exports, notices, API (F-01/02/12/13/16/19). |
| D-020 | 2026-12-19 | Agent | Managing a project needs a project manager role or system admin. The workspace-role fallback was removed. | F-13. Least privilege. A workspace manager is added to projects explicitly. |
| D-021 | 2026-12-19 | Agent | Project delete is system-admin only. Managers archive. | F-18, D-008 archive by default. |
| D-022 | 2026-12-19 | Agent | Members assign tasks only to themselves. Quality-manager assignees can edit like members. Approval gates, confidentiality, assignee, milestone, parent, dependencies and owner action are manager-only fields. | F-05, F-12. |
| D-023 | 2026-12-19 | Agent | One transition service with optimistic concurrency (`version` + current status). Legacy tasks without `version` match `{$in:[0,null]}`. | F-06. No migration needed. |
| D-024 | 2026-12-19 | Agent | Independent review: neither the assignee nor the submitter can approve or sign off. System admin override needs a reason of 10+ characters and is audited (`qa_override`). Bulk allows only draft, assigned, in_progress, blocked. | F-03, F-04, D-008. |
| D-025 | 2026-12-19 | Agent | Submitting a task with acceptance criteria needs evidence or a note. Approval needs every criterion confirmed. Blocking and returning need a note. Unfinished dependencies block submission only (not start). | Proof of work without blocking early work. |
| D-026 | 2026-12-19 | Agent | Ticket key per project (2–10 chars, from the name), counter with atomic `$inc`, unique partial index. Key is fixed once a ticket exists. Legacy tasks get numbers from `scripts/backfill-ticket-ids.js` (dry run by default). | D-008 immutable ticket code. Additive; old tasks display `#abc123` until backfilled. |
| D-027 | 2026-12-19 | Agent | Defer sprints, Gantt, calendar, time tracking, story points, recurrence, templates, multiple assignees, automation rules engine, watchers, dark mode | No internal usage evidence (rubric in 00/14). Multiple assignees would break single-owner independent review. Revisit on request. |
| D-028 | 2026-12-19 | Agent | New collections use the `ht_` prefix (`ht_milestones`, `ht_notification_deliveries`, `ht_agent_checkpoints`, `ht_api_tokens`, `ht_integration_events`) | The database is shared with HelloDeploy. Avoids name clashes. |
| D-029 | 2026-12-19 | Agent | Feature flags in `config/features.js`, read on every access. Integrations (`FEATURE_API`, `FEATURE_GITHUB`, `FEATURE_HELLO_INTAKE`) are on only when exactly `true` and the secret is set. In-app features (plan import, overdue digest) are on unless `false`. | D-010 fail closed. No paid service needed. |
| D-030 | 2026-12-19 | Agent | Notifications: in-app always, email per-type opt-out, at-most-once delivery keys in `ht_notification_deliveries` (TTL 45 days). Due reminders stay email-only as before. | Retries, restarts and multiple containers do not double-send. |
| D-031 | 2026-12-19 | Agent | Export (CSV/MD/JSON) is open to all project members, for the tasks they can see. CSV cells starting with `= + - @ tab CR` get a leading `'`. | Members can already read those tasks. Formula injection prevented. |
| D-032 | 2026-12-19 | Agent | Markdown plan format v1 (text only, no YAML or HTML evaluation), max 200 KB and 200 tasks. Preview then confirm. Confirm must match the previewed text (SHA-256 in session). Idempotent by `{project, planId, externalId}`. Only draft/assigned tasks are updated. A newer revision is never overwritten by an older one. Partial failure undoes created tasks. | D-010, `10-AI-AGENT-INTEGRATION.md`. |
| D-033 | 2026-12-19 | Agent | API tokens act for the manager who created them, with the member transition set ("agent"). They never see confidential tasks and can never review, approve or complete. Token stops working when the creator leaves the project or is suspended. SHA-256 hash stored, value shown once, 90 days max. Claims are leases (1 hour max). | Agents produce evidence; people decide. |
| D-034 | 2026-12-19 | Agent | Webhooks verify HMAC over the raw body, dedupe by `{provider, deliveryId}` (retry up to 5 times after failure), map to a project only by explicit settings, and only add evidence or draft tasks. Hello intake rejects timestamps older than 300 s. | Untrusted input never changes status. |
| D-035 | 2026-12-20 | Agent | `Project.key` partial index filter `$exists: true` instead of `$type: 'string'` | Lets equality lookups use the index (F-21). Key is only set to valid strings. No production index existed yet. |
| D-036 | 2026-12-20 | Agent | Concept-only competitor comparison. Upstream licenses not fetched. | Nothing reused (D-014). Check licenses before any future reuse. |

New record format: decision ID/date; actor; affected tasks; issue/alternatives; selected approach and rationale; repository evidence; cost/security/privacy/compatibility effect; reversibility; tests; owner action if genuinely needed. Record material assumptions and corrections without repeatedly interrupting owner.
