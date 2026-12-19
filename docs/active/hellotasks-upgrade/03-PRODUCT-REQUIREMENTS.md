# Product Requirements

## Personas
Owner/admin manages ecosystem projects, access, priorities and releases. Project lead manages members, milestones and approvals. Contributor handles tasks and evidence. QA reviewer independently verifies output. Observer sees only explicitly shared project data. Agent/service principal acts only within assigned project/task and scope. Map to existing roles rather than inventing overlapping permissions.

## Baseline requirements
| ID | Requirement | Acceptance |
|---|---|---|
| R-01 | Private ecosystem workspaces and projects | Invite/authorized account access, no public self-signup by default; existing members preserved |
| R-02 | Task organization | Unique persistent project ticket IDs; types, priority, assignee, dates, description and criteria; search/filter and views |
| R-03 | Work evidence | Notes, history, links, attachments and proof attached to the correct task; permission checked |
| R-04 | QA workflow | Submission, review, return, lead sign-off if required; no unauthorized bypass/self-approval |
| R-05 | Professional collaboration | Comments, mentions/watchers where justified, notifications and project role boundaries |
| R-06 | Portfolio management | Multi-project dashboard, ownership, milestone/status, overdue/blocked and release evidence |
| R-07 | Developer handoff | Markdown plan import/export, branch/commit/PR references, task checkpoints, criteria/test evidence |
| R-08 | Operational integration | Scoped API/webhook ingestion and status mapping; disable until safely configured |
| R-09 | Reporting | Project and member progress, blocked tasks, review workload, weekly summaries, contribution evidence |
| R-10 | Usability | Responsive, accessible, consistent UI, useful empty states and confirmation for risky changes |
| R-11 | Maintainability | Documented architecture, tests, backups, monitoring, release/rollback |
| R-12 | Owner actions | Structured blockers with setup steps and dependency status; separate owner queue |

Tasks may represent code, bugs, deployment, documentation, research, content, design, test and administrative work. Preserve existing QR utility functionality and separate it from core task permissions; don't expand without evidence.

## Candidate features
Subtasks, dependencies, multiple assignees, recurrence, templates, personal daily planning, calendars, workload, sprint/cycle, Gantt, time tracking, focus timer, advanced analytics, notifications, automation, APIs and AI. Prioritize by actual internal usage and audit. Implement necessary functionality using existing models where possible; do not create duplicates. Features requiring external setup should be local-first with disabled integration flags.

## Out of scope by default
Commercial pricing, marketing-driven public signups, paid SaaS tenancy, mobile native app, public marketplace, rewriting in a new framework, centralized cross-app SSO migration, autonomous AI-generated production actions, copying competitor interfaces. Maintain sensible external invitation capability, subject to explicit authorization. Shared accounts retain app/project-specific roles even if identity is later shared.
