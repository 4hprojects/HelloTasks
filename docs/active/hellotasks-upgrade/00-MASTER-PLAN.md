# HelloTasks Master Plan

Revision HT-PLAN-2026-12-19-v1 | Approved planning direction: 2026-12-19 | Target: https://github.com/4hprojects/HelloTasks

## Mission
HelloTasks is primarily an internal Hello Ecosystem platform for project, task, development, QA, and operational coordination. Its core promise remains: assign tasks, track progress, review work. It should also support documentation, research, content, design, maintenance and non-code work. Do not pursue commercial SaaS feature parity or a rewrite.

## Start here
Place this package in the active repository's existing documentation structure (suggested: docs/active/hellotasks-upgrade/). Preserve all existing files and instructions. Read 01-AGENT-INSTRUCTIONS.md first, then 02-REPOSITORY-AUDIT.md and 15-IMPLEMENTATION-ROADMAP.md. Maintain UPDATE-TRACKING.md, DECISION-LOG.md and OWNER-ACTIONS.md throughout. If existing audit outputs exist, validate and reuse them rather than repeating work.

## Authority
The owner approved preparation of this package and explicitly requested autonomous implementation authority for Claude Code within its scope. This plan supersedes the earlier HelloTasks competitive audit's requirement to stop for separate roadmap approval after Phase 0, for the bounded scope defined here. Conduct Phase 0 read-only against application files, produce evidence and continue automatically with verified, safe in-scope tasks. Do not assume that a candidate feature is a confirmed gap. Do not override higher-priority repository/environment safety or permissions; resolve conflicts conservatively and document them. No deployment, public exposure, destructive production changes, paid service activation, credential rotation, or external account administration without explicit authorization. Existing merge/push permissions must be respected; prepare commit-ready changes and PR notes when not authorized.

## Confirmed direction
- Internal-first, invitation-based team collaboration. Public registration disabled by default. Existing legitimate members retain access.
- Keep Node.js, Express, EJS, vanilla JS, custom CSS, MongoDB/Mongoose and existing session authentication. Supabase is for storage/select relational needs, not primary authentication. Confirm actual running versions and service boundaries before touching them.
- Retain QA, lead approval, confidential tasks, ticket histories, task board, reporting, QR creator and current user workflows.
- Responsive web first. Keep the current blue/green visual identity where present.
- HelloDeploy preferred hosting target only after readiness and owner-controlled release. Preserve current hosting until migration is approved and tested.
- Integrate Hello services and GitHub using scoped, authenticated interfaces. AI agent workflow must operate without a paid AI API; provider orchestration is optional and disabled until configured.
- Build features as independent increments. Use feature flags for new integrations and sensitive capabilities.

## Evidence and scope
Historical inputs: HELLOTASKS_COMPETITIVE_AUDIT.md (2026-12-10), 11-open-questions-and-decisions.md and 10-future-features.md (2026-06-11). These are planning/evidence leads, not proof of current implementation. Earlier Supabase shared-auth suggestion is superseded by the Hello MongoDB auth standard. Audit actual HEAD and reconcile existing backlog; preserve existing features, avoid duplication. Implement the roadmap's baseline and justified in-scope features; record why a candidate is retained, merged, deferred or rejected, including prerequisites. No automatic license assumptions or copied competitor designs/code.

## Success measures
Establish an actual baseline for error rates, task workflow completion, cross-project authorization, response latency, outdated tasks, review turnaround, and backup/restoration. Report measured before/after values where practical, not invented numeric targets. Target zero known unresolved critical security/data-integrity defects in released scope, no regressions in existing verified workflows, and traceability for every accepted task. A blocked integration can remain disabled while independently delivered functionality is released by the owner.

## Navigation
02 audit; 03 requirements; 04 inventory; 05 architecture; 06 permissions; 07 QA workflow; 08 UX; 09 integrations; 10 agent/Markdown workflow; 11 automation/reporting; 12 testing; 13 production readiness; 14 competitive analysis; 15 roadmap; 16 maintenance. The last three living records are mandatory handoff artifacts.
