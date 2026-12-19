# Automation, Notifications and Reporting

## Scope
Preserve current scheduled jobs, notifications and weekly reports; verify actual code and delivery. Add only high-value internal event rules with clear trigger, condition, action, permission scope, flag and audit record. Prefer deterministic local automation over opaque AI actions.

## Candidate rules
Assignment/reassignment, due date reminder, task overdue/blocked, submitted/returned/approved, owner-action due, recurring maintenance, weekly digest, failed deployment intake, stale agent checkpoint. Use project and user notification preferences. Never bypass QA, membership checks or approve/deploy automatically. Prevent notification loops.

## Job delivery
Use existing scheduler/queue; verify timezone rules (display Asia/Manila for local team, store canonical timestamps). Idempotent key per event/recipient/window, atomic claim or lease, bounded retries with backoff, failed job visibility, no duplicate sends on restart or multiple workers. Respect actual Resend/account quotas and existing daily email policy only where configured; do not invent service limits. In-app notices should work despite email provider downtime; queue eligible emails and retry when appropriate. Do not leak confidential task title/body in unauthorized notification channels.

## Reports and definitions
| Report | Measures |
|---|---|
| Project snapshot | Authorized open/complete/blocked/overdue by status and milestone |
| Review queue | Waiting for QA/lead, age since submission, returned reasons |
| Member work | Assigned, completed, submitted, returned, evidence links per period |
| Weekly summary | Changes, closed/blocked, next milestones, owner actions |
| Portfolio | Project risk/blocked counts, active milestones, deployment links |
| Operations | Job failures, integration health, backup freshness, pending setup |

Define date ranges and actor/project filtering, status denominators, reopened work, archived item handling and timezone. Completion metrics reflect verified workflow rather than raw self-reported actions. Do not treat counts as productivity ranking; focus on throughput and bottlenecks. Use indexed aggregation and bounded queries. CSV/Markdown exports must retain access controls, sanitize spreadsheet formula-like fields, and avoid hidden unauthorized data.

## Acceptance
Fixture counts reconcile with source task state; authorized users see only allowed rows/aggregates; reminders dedupe across restart; retries and queue failure do not interrupt application; disabled rules produce no side effects. Reports show data range, updated time, clear empty state and metric definitions. Record real test results.
