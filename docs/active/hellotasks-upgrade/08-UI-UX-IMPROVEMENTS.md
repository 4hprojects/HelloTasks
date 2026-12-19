# UI/UX Improvements

## Direction
Professional calm productivity dashboard using existing brand, blue/green palette and design tokens. Server-rendered EJS and vanilla JS. No rewrite or pixel-copy of competitor UI. Audit desktop and mobile first. Keep existing navigation, role-dependent controls, links and QR creator routes unless evidence justifies a change.

## Views
- Ecosystem overview: projects with actionable counts, overdue/blocked/review queues, deployment/PR links when configured, last activity; use authorized aggregates only.
- Project dashboard: current milestone, task board/list, filters, members, recent activity, progress and owner dependencies.
- My Tasks: assignments, review queue, due dates, pinned tasks, optional daily plan.
- Task detail: context, criteria, history, evidence, comments, dependencies, review controls, linked PR/commit, owner blocker.
- Agent runs: plan import, preview, progress, checkpoint and evidence; do not expose secrets or full prompt logs.
- Settings: membership, project access, integrations, notifications, flags with clear disabled/unconfigured state.
- Admin operational view: health indicators, integrations status, scheduler failures, owner action list, release/backup freshness.

Prioritize actionable content; avoid redundant titles/badges, placeholder vanity metrics and dense tables on phone. Use responsive tables/cards when appropriate. Preserve selection, search/filter state, and keyboard access. An alternative to drag/drop (status menu with same server transition rules) is mandatory for usability. Confirm destructive or irreversible actions; prefer archive. Clear forms, errors, loading/empty states, disabled-control reasons, and success feedback. Show task confidentiality and review state without exposing forbidden details.

## Verification
Audit NAV and main flows at mobile ~360px width, tablet and desktop; actual breakpoints follow repo. Check horizontal overflow, focus visibility, tab order, headings, form labels, contrast, touch interaction, keyboard modal and board use. Avoid hiding error messages and acceptance criteria. Use existing Playwright/browser tooling if available, screenshots in safe test context and before/after evidence. Add regression tests for routes/forms, board state and authorized controls. No claim of accessibility compliance without actual evaluation.
