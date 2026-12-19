# Hello Intake Contract v1 (proposed)

For: developers of Hello services (HelloDeploy, HelloRun, …) that send issues or deployment results to HelloTasks.

Status: implemented and tested in HelloTasks with mocked senders. It is behind `FEATURE_HELLO_INTAKE=true` plus `HELLO_INTAKE_SECRET`, and off by default. No sender has been built yet: the sending side lives in each service's own repository (OA-007).

## Request

```
POST /api/v1/webhooks/hello/<source>
Content-Type: application/json
X-Hello-Timestamp: <unix seconds>
X-Hello-Event-Id: <unique id, 8–100 chars of A-Z a-z 0-9 . _ : ->
X-Hello-Signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<raw body>")>
```

`<source>` is the sending service in lower case, for example `hellodeploy` (2–30 chars, `a-z 0-9 -`).

Body:

```json
{
  "event": "deployment.failed",
  "project": "ALP",
  "externalId": "dep-42",
  "title": "Deploy failed: build error",
  "summary": "npm ci exited 1 …",
  "severity": "high",
  "url": "https://deploy.example/d/42"
}
```

| Field | Rules |
|---|---|
| `event` | `issue.reported`, `issue.updated`, `deployment.failed`, `deployment.succeeded` |
| `project` | HelloTasks project ticket key |
| `externalId` | The sender's own stable ID for the issue or deployment (max 60) |
| `title` | Max 300 (optional) |
| `summary` | Max 5000 (optional) |
| `severity` | `low`, `medium`, `high`, `critical` (optional) |
| `url` | HTTPS only (optional) |

## Rules on the HelloTasks side

1. The signature must match, and the timestamp must be within **300 seconds** of server time. Otherwise the response is 401.
2. The project must have this source in its "Hello intake sources" setting (project edit page). Otherwise the response is 422. The sender cannot choose a project on its own.
3. Each `X-Hello-Event-Id` is handled once. A repeat returns `200 {"duplicate": true}`. A delivery that failed may be retried up to 5 times.
4. `issue.reported` and `deployment.failed` create one **draft** task per `externalId`: type bug or deployment, the given priority (deployment failures default to high), and a label with the source. Project managers get an in-app notice.
5. `issue.updated` and `deployment.succeeded` add the URL as evidence to the existing task. They never change its status.
6. Intake never approves, completes, assigns or deploys anything.

## Responses

| Status | Body |
|---|---|
| 201 | `{ ok: true, created: true, ticket: "ALP-3" }` |
| 200 | `{ ok: true, created: false, ticket }`, or `{ ok: true, duplicate: true }` |
| 400 | Bad event, `externalId` or URL |
| 401 | Bad or expired signature |
| 404 | Intake is off |
| 422 | No project accepts this source with that key |

## Sender example (Node)

```js
const crypto = require('crypto');
const body = JSON.stringify(payload);
const ts = Math.floor(Date.now() / 1000);
const sig = 'sha256=' + crypto.createHmac('sha256', process.env.HELLO_INTAKE_SECRET).update(`${ts}.${body}`).digest('hex');
await fetch(`${TASKS_URL}/api/v1/webhooks/hello/hellodeploy`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Hello-Timestamp': String(ts), 'X-Hello-Event-Id': eventId, 'X-Hello-Signature': sig },
  body
});
```

Versioning: a breaking change will use a new path segment (`/webhooks/hello/v2/...`).
