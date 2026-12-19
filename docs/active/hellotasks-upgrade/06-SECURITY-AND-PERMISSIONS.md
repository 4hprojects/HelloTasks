# Security, Privacy and Permissions

## Baseline requirements
Use app-specific MongoDB auth, secure password/session lifecycle and existing validated middleware. Review cookies, session rotation, CSRF, rate limiting, Turnstile where already appropriate, reset/invite expiry and single-use tokens, logout, duplicate users, account disable/revocation and trust proxy assumptions. Public self-registration disabled by default; invitation/admin-created users and existing approved accounts preserved. Apply feature flags with fail-closed defaults.

## Capability model
Map existing roles to capabilities rather than blindly replacing. Owner manages projects/settings/members; leads manage assigned projects and approval stage; contributors edit assigned/permitted items and submit evidence; QA independently reviews; viewers read permitted non-confidential content only; agents use narrowly scoped per-project tokens. No global access solely because another Hello account exists. Confidential tasks require explicit permission; preserve stricter current behavior. Owner exceptional override must specify reason and emit audit event; never silently bypass review.

## Enforcement
For every project-task route, service and background operation check authentication, project membership and object-level permission, then role/capability. Test direct object IDs, stale membership, list/counts, dashboard/search, exports, reports, notifications, attachments, comments, project moves, bulk operations, integration feeds and guest/agent tokens. Access denied must not leak private task metadata. No self-approval where independent QA is required, including managers. Separate reviewer authority from submitter. Revalidate authorization before privileged transitions and asynchronous deliveries.

Validate schema and inputs; avoid mass assignment, injection, unescaped user Markdown or HTML, unsafe redirects and arbitrary remote fetches. Limit request/upload sizes, check content type and validate actual content. Private storage, short-lived authorized URLs/access checks, cleanup of failed uploads; no unauthenticated public URL for confidential files. Avoid rendering unsanitized HTML. Apply least-privilege credentials, secure secret storage and redaction of logs, webhooks, task evidence and error messages.

## Additional controls
- API/service tokens: scoped, expiry/revoke, hashed or otherwise appropriately protected, never expose in logs. Rate-limit and audit.
- Webhooks: provider verification, replay window, deduplication, payload validation, strict provider/project mapping. No arbitrary redirect or shell execution.
- AI input is untrusted data. Do not forward confidential data, secrets or source without approved access; no AI-triggered permission changes or production commands.
- Define retention and archive policy; use archive/soft delete by default. Hard-delete or purging live data requires owner-approved procedure.
- Dependency/license audit, secure backups, recovery and operational access review.

## Acceptance
Build negative tests for every role across projects and confidentiality boundaries; test invalid/expired invite/token, CSRF, validation, review bypass, race conditions, file access and webhook replay. Log results in tracker. No unresolved critical issue in released scope; keep impacted feature disabled if verification is blocked. Do not test against live users.
