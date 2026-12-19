# HelloTasks API v1

For: developers and AI agents that read tasks and report work to HelloTasks.

The API is **off** unless `FEATURE_API=true` is set. Every request and response is JSON. There are no cookies or sessions. Responses carry `Cache-Control: no-store`.

## Tokens

- A project manager creates a token on **Project → API tokens**. Choose a name, scopes and a lifetime of 1–90 days (30 by default).
- The token value (`ht_` + 64 hex characters) is shown **once**. HelloTasks stores only its SHA-256 hash.
- A token belongs to one project. It acts for the manager who created it, but with member rights only. It stops working when it is revoked or expires. It also stops when its creator leaves the project, becomes a viewer, or is suspended.
- Send it as `Authorization: Bearer ht_…`.
- Rate limit: 120 requests per minute per token.

| Scope | Allows |
|---|---|
| `tasks:read` | `GET /me`, `GET /tasks`, `GET /tasks/:ref`, `GET /checkpoints` |
| `tasks:write` | `POST /tasks/:ref/status`, `claim`, `release` |
| `evidence:write` | `POST /tasks/:ref/evidence` |
| `checkpoints:write` | `POST /checkpoints` |

Tokens never see confidential tasks. They can never review, approve, return or complete a task. Those steps stay with people.

`:ref` is a ticket (`ALP-12`), a ticket number (`12`) or a task ID.

## Endpoints

| Method and path | Body / query | Result |
|---|---|---|
| `GET /api/v1/me` | — | Token name, scopes, expiry. Project name and key. |
| `GET /api/v1/tasks` | `status`, `type`, `label`, `limit` (1–100, default 50), `after` (ticket number) | `{ tasks, next }`. Pass `next` as `after` for the next page. Archived tasks are left out. |
| `GET /api/v1/tasks/:ref` | — | `{ task }` |
| `POST /api/v1/tasks/:ref/status` | `status`, `note`, `runId` (when the task is claimed) | Member transitions only: `in_progress`, `ready_for_review`, `blocked`, … The same rules as the web app apply. Submitting a task with acceptance criteria needs evidence or a note. Blocking needs a note. |
| `POST /api/v1/tasks/:ref/claim` | `runId`, `leaseSeconds` (60–3600, default 900) | Takes a lease. Only one run can hold it. Claiming again with the same run extends it. |
| `POST /api/v1/tasks/:ref/release` | `runId` | Gives the lease back |
| `POST /api/v1/tasks/:ref/evidence` | `url` (http/https), `kind` (`link`, `pull_request`, `commit`, `test_report`, `deployment`, `document`), `label` | 201 with the task. The same URL twice returns `duplicate: true`. A task holds at most 50 evidence items. |
| `POST /api/v1/checkpoints` | `task`, `runId`, `status` (`started`, `in_progress`, `blocked`, `awaiting_owner`, `submitted`, `abandoned`), `branch`, `commit` (hex), `repository`, `summary`, `testSummary`, `evidenceUrls[]`, `ownerAction` (e.g. `OA-009`), `nextStep`, `planRevision`, `agent` | Creates or updates the checkpoint for that task and run. `abandoned` releases the run's lease. Checkpoints show on the task page. |
| `GET /api/v1/checkpoints?task=ALP-12` | — | The latest 20 checkpoints |

Task object fields: `id`, `ticket`, `title`, `description`, `type`, `status`, `priority`, `labels`, `dueDate`, `acceptanceCriteria[{text, met}]`, `dependsOn[tickets]`, `evidence[]`, `blockedReason`, `ownerAction`, `lease`, `version`, `updatedAt`.

## Errors

`{ "ok": false, "error": "…" }` with:

| Status | Meaning |
|---|---|
| 400 | Bad input |
| 401 | Missing, invalid, revoked or expired token, or the token's creator lost access |
| 403 | Missing scope, or a workflow rule refused the change |
| 404 | Unknown task, a confidential task, or the API is off |
| 409 | Lease held by another run, or the task changed since it was read |
| 429 | Rate limit |

## Example agent loop

```bash
T="Authorization: Bearer $HELLOTASKS_TOKEN"   # from the agent's secret store
curl -s -H "$T" "https://<domain>/api/v1/tasks?status=assigned"
curl -s -H "$T" -H 'Content-Type: application/json' -d '{"runId":"run-42"}' https://<domain>/api/v1/tasks/ALP-12/claim
curl -s -H "$T" -H 'Content-Type: application/json' -d '{"status":"in_progress","runId":"run-42"}' https://<domain>/api/v1/tasks/ALP-12/status
# … work …
curl -s -H "$T" -H 'Content-Type: application/json' -d '{"kind":"pull_request","url":"https://github.com/acme/app/pull/7"}' https://<domain>/api/v1/tasks/ALP-12/evidence
curl -s -H "$T" -H 'Content-Type: application/json' -d '{"status":"ready_for_review","note":"Tests pass","runId":"run-42"}' https://<domain>/api/v1/tasks/ALP-12/status
curl -s -H "$T" -H 'Content-Type: application/json' -d '{"runId":"run-42"}' https://<domain>/api/v1/tasks/ALP-12/release
```

## Webhooks

- GitHub: `POST /api/v1/webhooks/github` (`FEATURE_GITHUB` and `GITHUB_WEBHOOK_SECRET`). The signature `X-Hub-Signature-256` is checked over the raw body. Each delivery is handled once (`X-GitHub-Delivery`). The repository must match the project's "GitHub repository" setting. Pull requests and pushes whose title, branch or commit message mentions the project's tickets (`ALP-12`) add evidence links. Webhooks never change a task's status.
- Hello services: see [hello-intake-contract.md](hello-intake-contract.md).

Every webhook is recorded in `ht_integration_events` (kept 90 days) and shown on **Admin → Operations**.
