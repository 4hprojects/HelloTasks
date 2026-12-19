# Architecture and Data Contracts

## Baseline and boundaries
Keep the actual Node/Express server, EJS views, vanilla JavaScript, existing CSS system, MongoDB/Mongoose and MongoDB authentication. Verify Node/runtime, package manager, middleware order, environment config and actual route conventions before changes. Supabase Storage may hold validated file bytes; MongoDB holds access rules and attachment metadata. Do not assume Supabase Auth or migrate identities. Prefer existing models and services to a parallel greenfield system.

## Logical components
- Web routes/controllers for views and API routes using common service-level authorization and validation.
- Domain services for tasks, project membership, QA transitions, audit history, attachments, notifications and integration jobs.
- Persistence layer with indexed queries and migration scripts; preserve existing schemas where possible.
- Background jobs using existing scheduler/queue, leases and idempotent processing when required.
- Integration adapters with isolated credentials, scoped service principals, normalized event records and disabled defaults.
- Client UI reads server-computed permissions; server remains sole enforcement point.

## Suggested conceptual entities (map to existing models)
Project: stable ID, immutable ticket prefix, name, active/archive, owner/membership.
Task: project ID, persistent ticket number, criteria, labels/type, priority, owners/assignees, dates, status/version, confidentiality, dependencies and parent references where needed.
Review: task ID, review stage, reviewer, decision, rationale, criteria/test evidence, timestamp, revision.
Evidence: task/project ID, kind, link or private storage object key, uploader, size/type, visibility and metadata.
Activity: actor/principal, action, target, timestamp, sanitized changed fields. Do not record credentials.
Integration: provider, scoped project, external IDs, event delivery ID, retry state, timestamps; keep secrets out of documents.
Agent checkpoint: plan revision, task ID, agent/run ID, repository/branch/commit, status, evidence, next action, owner blocker.

Choose unique compound indexes for ticket prefixes/counters and external event mappings, and query indexes based on measured query plans. For concurrency use atomic sequence allocation and version/conditional updates; test races. Validate references have same project and authorized visibility. Prevent dependency loops and unbounded embedded histories.

## API conventions
Inspect existing paths and response shape. Scope every list/get/mutation to project membership and actor capability. Use validated DTO allowlists, bounded pagination/filtering, consistent errors and resource IDs, idempotency for event ingestion. Do not add public anonymous access. Document endpoint methods, permissions, fields, examples, status codes and negative cases in the actual repo API docs. Avoid data leaks in counts, notifications, error messages and search.

## Migration/recovery
Back up test fixtures; create forward migration and rollback or tested compensating/restore procedure. Use additive changes first, compatible reads, dry-run reports and deterministic backfills. Never run destructive or production migrations without explicit authorization. Test existing persisted workflows, old ticket URLs and storage refs.
