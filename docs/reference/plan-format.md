# Markdown Plan Format v1

For: people and AI agents who write implementation plans that become HelloTasks tasks.

Import: the project page, "Import Markdown plan" link (project managers). Paste the plan, check the preview, then confirm. Export: the project page, "Export Markdown plan" link, writes this same format, so a plan can go out and back in.

## Example

```markdown
# Plan: HelloRun validation update
Plan ID: HR-VAL-2027
Revision: 1
Project: HR

## Phase 1
### HR-VAL-001 Validate activity proof
Priority: High
Type: feature
Labels: backend, proof
Depends on: none
Acceptance criteria:
- Invalid evidence is rejected.
- Regression tests pass.
Evidence: test report and PR URL
Any other line becomes description text.

### HR-VAL-002 Document the proof rules
Type: documentation
Depends on: HR-VAL-001
Acceptance criteria:
- Help page updated.
```

## Rules

| Line | Meaning |
|---|---|
| `# Plan: <title>` | Plan title (optional) |
| `Plan ID: <id>` | **Required.** Letters, digits, `.`, `_`, `-` (max 60). Together with each task ID, it identifies tasks on re-import. |
| `Revision: <n>` | Whole number, 1 or more (default 1). Raise it when the plan changes. |
| `Project: <KEY>` | Optional. If given, it must match the project's ticket prefix. |
| `## <phase>` | Groups tasks. The phase name is added as a label (`phase-1`). |
| `### <TASK-ID> <title>` | Starts a task. Same ID rules as Plan ID. |
| `Priority:` | `low`, `medium` (or `normal`), `high`, `critical` (or `urgent`) |
| `Type:` | `task`, `feature`, `bug`, `documentation`, `test`, `deployment`, `research`, `content`, `design`, `operations` |
| `Labels:` | Comma-separated, max 10 |
| `Depends on:` | Task IDs from this plan or already imported, or `none`. Max 20. |
| `Acceptance criteria:` | Followed by `- item` lines (a `[ ]` or `[x]` box is allowed and ignored). Max 30. |
| `Evidence:` | What proof the reviewer expects. Added to the description. |
| `Status:`, `Ticket:`, `Assignee:` | Written by export, ignored by import |
| Any other line | Description |

Limits: 200 KB and 200 tasks per plan. The text is only read: nothing in it is run, fetched or turned into HTML.

## What import does

- New task IDs become **draft** tasks with the next ticket numbers. Imported tasks have no assignee. A manager assigns them.
- Importing the same plan again changes nothing.
- A higher revision updates tasks that are still `draft` or `assigned`. Tasks already in progress, in review or done are shown as conflicts and are not changed.
- A lower revision than the one already imported is shown as a conflict.
- Errors block the whole import: unknown dependencies, dependency cycles, duplicate IDs, bad values. The preview lists each error with its line number.
- Confirm applies exactly the text that was previewed. If the text changed, preview again.
