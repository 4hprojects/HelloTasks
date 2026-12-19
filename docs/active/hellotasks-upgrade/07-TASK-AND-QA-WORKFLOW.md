# Task, Review and Quality Assurance Workflow

## Preserve the existing lifecycle
Audit the seven-column board/status definitions and lead approval if they exist. Map canonical concepts to existing identifiers; avoid renaming or destroying history. Candidate lifecycle: backlog/planned → ready/assigned → in progress → for review → QA/lead approval as configured → done. Blocked is a visible state/flag (use existing model), returned work transitions back with feedback. Archive separately from completion.

## Core rules
Ticket ID is persistent and unique within project; prefixes are stable custom codes, not mutable slugs. Use existing numbering behavior if safe. Task types include bug, feature, documentation, test, deployment, research, content and operations. Support meaningful criteria and proof fields. Use checklist/subtasks, parent-child and dependency validation. Multiple assignees optional with a clear accountable owner; do not duplicate assignments when current model suffices.

| Action | Authorized actor | Required outcome |
|---|---|---|
| Create/assign | Project-authorized member/lead | Valid project and assignee membership, audit history |
| Update | Authorized contributor/lead | Validate version, scope, fields and permitted transition |
| Mark blocked | Contributor/lead | Reason, dependency or owner action, next step |
| Submit | Authorized assignee | Required criteria/evidence, snapshot/revision and reviewer queue |
| Return | Authorized reviewer | Actionable reason, history retained |
| Approve | Independent authorized reviewer | Criteria checklist and evidence, decision event |
| Lead sign-off | Authorized lead if required | Explicit approval stage, preserve QA result |
| Complete | Server transition after gates | No direct board drag or bulk bypass |
| Archive | Authorized lead/owner | Reversible, history remains accessible as authorized |

A later material edit invalidates affected prior approval or requires explicit re-review. Preserve chronological audit events and prevent duplicate approvals under retries. Notifications must not expose confidential details. Show task state and why an action is unavailable. Define reopen policy and record approval overrides; do not allow self-approval for independent QA.

## Acceptance scenarios
1. A contributor creates/updates permitted item, submits two criteria and evidence; reviewer returns with feedback; contributor revises; independent review and applicable lead approval complete task.
2. Unauthorized user attempts each transition via direct API, drag/drop and bulk; denied with no state change.
3. Reviewer/owner attempts self-approval of independent QA task; denied; legitimate exceptional override uses documented, audited rule without falsifying independent verification.
4. Concurrent updates and retries do not skip transitions or duplicate history. Archive/reopen behavior preserves ticket IDs and review record.
5. A confidential task is invisible to unauthorized viewers across list, board, search, exports and notification payloads.
