# GitHub and Hello Ecosystem Integrations

## Approach
Start with manual references and a common authenticated integration boundary, then implement adapters in verified priority order. No dependency on paid APIs. Each adapter feature flag defaults disabled until config and tests pass. Existing standalone tasks remain usable without external services. Store normalized external IDs and links, not sensitive raw payloads.

| Platform | Internal purpose | Proposed first scope |
|---|---|---|
| GitHub | Link code evidence | Repo mapping, issue/PR/commit links, read status/events, optional issue sync |
| HelloDeploy | Release/maintenance visibility | Deployment status, failures, release/rollback reference; no automatic deploy |
| HelloRun | Event platform defects/features | Authorized issue intake and status links |
| HelloUniversity | Content/maintenance | Structured task intake or references |
| HelloPay | Integration/operations | Non-sensitive operational incidents only; no payment proof or financial data |
| HelloPera | Development | Bug/feature intake, reference links; no personal finance payload |
| HelloLaunch | Project bootstrap | Import project metadata/plan templates, no credential copy |
| Other Hello projects | Unified work queue | Generic scoped intake; explicit project mapping |

Verify actual external contracts and availability. If an API does not exist, articulate a proposed versioned interface, implement HelloTasks-side adapter/mocks, record dependency on source platform; do not edit outside HelloTasks without authorization. No unverified claims that these platforms already provide APIs.

## Contract pattern
Inbound event: provider, event ID, event type, external resource ID, mapped project key, occurred-at, status and minimized metadata. Verify sender/signature using provider-specific scheme, validate timestamp and payload; dedupe using unique provider/event key; check project mapping and permissions, not sender-supplied project IDs alone. Store receipt/result; respond idempotently. Rate-limit, retry bounded, dead-letter and allow authorized replay after correction. Do not process arbitrary URLs as commands or fetch private resources from untrusted links.
Outbound calls: least-privilege separate credentials, bounded timeout/backoff, sanitized failures and circuit breaker if needed. Avoid update loops in bidirectional sync; define authority per field. Prefer read-only link/status first. Do not create or mutate live external issues until explicitly authorized and configured.
API: reuse existing versioning, service token scoped to project/capability, expiry/revoke, bounded pagination, idempotency key, audit events. Document examples using fake IDs. Avoid exposing full confidential tasks via logs or events.

## Owner setup
For every integration missing setup, list exact non-secret variable names derived from repository, permission scopes, callback URLs and steps in OWNER-ACTIONS.md; use mocks, local fixtures and disabled default so other work continues. Never collect/copy tokens into Markdown.

## Acceptance
Valid configured event links correct task and updates appropriate state, duplicate event produces one effect, invalid signature/unknown mapping/expired credentials denied, retry is bounded and visible, sensitive data omitted, disabled integrations do not break normal flow. External status does not automatically approve tasks. Live end-to-end checks require authorized isolated accounts; label local/mock versus live verification.
