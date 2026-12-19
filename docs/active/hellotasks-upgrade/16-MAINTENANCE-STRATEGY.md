# Maintenance and Continuous Improvement

## Cadence
Daily/ongoing: investigate health, failed jobs, access/security incidents, blocked tasks and review queue. Weekly: reconcile task/QA evidence, overdue work, agent checkpoints, owner actions and report accuracy. Monthly: review dependencies and runtime support, accounts/token access, backup age/restore rehearsal schedule, query performance, feature usage and stale docs. Quarterly or on major change: reassess risks, retention, recovery objectives, architecture and feature priorities. Adopt cadence suitable for the actual single-server/hosting environment; document ownership and scheduling.

## Issue management
Classify bug, security, data integrity, feature, maintenance and documentation. Capture repro/environment/revision, expected/actual, impact, owner, severity and evidence. P0 critical fixes first; isolate affected features when unsafe. No sensitive user records in tickets. Track PR/commit and regression, verify before close. Track deferred candidates and revisit only when internal demand changes.

## Backlog hygiene
Keep source of truth consistent between repo docs, tracker and eventual HelloTasks import; link stable external IDs. Archive obsolete specifications with mapping; do not erase decision history. Ensure new plan revision has no duplicate tasks. Update README, environment examples, runbooks and acceptance criteria on changes. Keep release notes per version; record migration/rollback and operational ownership.

## Agent handoff and owner work
Maintain DECISION-LOG, OWNER-ACTIONS and UPDATE-TRACKING. At start inspect baseline drift and verify assumptions. At checkpoint record branch/commit, evidence, unresolved tasks and next exact action. Review owner prerequisites and resume dependent work only after verification. Avoid recurring interruption for routine ambiguity. Protect secrets and privacy across agent context.

## Release governance
Prepare reviewed change sets and safe test releases; respect merge/deploy approval. Keep incident recovery procedures and tested restore path; do not treat backups as sufficient without recovery evidence. Record operational health and actual verification. Review adoption and maintenance cost before making optional integrations default. No expansion into public SaaS or paid services unless owner approves separate scope.
