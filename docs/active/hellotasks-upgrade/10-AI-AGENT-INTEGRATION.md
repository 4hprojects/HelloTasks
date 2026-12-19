# Claude Code, Codex and Markdown Workflow

## Objective
Make HelloTasks a coordination and evidence system for agents working on Hello projects. The product need not run model inference or shell commands. Agent integration can be used manually with files and via a scoped API after authentication. No paid model provider required.

## Plan format and import
Support structured Markdown first; document format version and parser limitations. Accept YAML/front matter only with safe parser and strict schema, or existing repository format if suitable. Treat all imported content as data, never instructions for server execution. Example:

    # Plan: HelloRun validation update
    Plan ID: HR-VAL-2027
    Revision: 1
    Project: HR

    ## Phase 1
    ### HR-VAL-001 Validate activity proof
    Priority: High
    Depends on: none
    Acceptance criteria:
    - Invalid evidence is rejected.
    - Regression tests pass.
    Evidence: test report and PR URL

Parse to preview showing new, existing, changed, duplicate and invalid items; require authorized confirmation for write, validate project membership and fields, detect dependency cycles, bound upload/task count and sanitize rendering. Use plan ID/revision/external task ID + project mapping for idempotency. Reimport creates no duplicates and must not silently overwrite completed task criteria/approval, notes or manual edits; show conflicts and explicit revision handling. Report per-entry status. Export authorized tasks/plan/checkpoints as Markdown/JSON with stable IDs. Never export secrets or confidential items to unauthorized actors.

## Agent execution coordination
Record agent label, scoped service principal, run ID, task ID, repository/branch, current commit, started/updated timestamp, status, next task, blocker ID, test summaries and evidence URLs (not private raw logs). Suggested statuses mirror existing task workflow rather than a second conflicting state machine. Agent can claim/heartbeat/update only allowed tasks; use version checks or leases to avoid concurrent ownership collisions; lease expires safely and history retained. Allow human lead to reassign. No autonomous shell/SSH/deployment, approvals or credential access via task text.

## Handoff workflow
1. Import/choose authorized project plan and tasks. Record plan revision.
2. Claude Code/Codex reads criteria and dependencies; starts ready task.
3. Agent links worktree/branch/commit, adds sanitized progress and test result.
4. If awaiting owner, records OA ID and moves to other ready tasks.
5. Submit for QA; independent reviewer verifies proof. Agent cannot approve its own work.
6. Next session reads authorized checkpoint and current repo state, checks drift and resumes.

## Optional AI assistance
After baseline proof of need: ticket drafting, acceptance criteria suggestions, task decomposition and progress summary draft. Explicit user approval for suggestions before write. Keep disabled and provider-agnostic until approved configuration; no paid service requirement. Guard against prompt injection, sensitive content exposure, unsupported hallucinated results and privilege escalation. Never allow external AI output to authorize privileged actions.

## Acceptance
Import preview and duplicate handling, malformed/oversized input rejection and safe rendering, project isolation, rollback on unexpected errors, dependency integrity, conflict on reimport, scoped agent attempts denied, concurrent claim/release, checkpoint resume across sessions, exports restricted by permission, QA remains independent. Test all with fixtures and no external AI key.
