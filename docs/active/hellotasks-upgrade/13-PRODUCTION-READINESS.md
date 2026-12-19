# Production Readiness and HelloDeploy

## Deployment posture
Preserve current deployment and access until verified. HelloDeploy is preferred when readiness is established; previous docs referenced Render and HelloDeploy, verify actual target. No production deployment or DNS/visibility changes in this package. Prepare artifacts and instructions for owner-controlled release. Confirm runtime from package manifest/lockfile and actual environment, do not assume a Node version.

## Readiness checklist
- Reproducible install/build/start using correct lockfile, runtime, environment validation and health endpoint; fail clearly without secrets in logs.
- Graceful shutdown; session persistence and forwarded headers/cookies correct behind reverse proxy; authenticated admin health detail and minimal public health if required.
- Scheduler idempotency and multi-instance safety; resource limits, bounded payloads, pagination, indexes verified with representative fixture/query plan.
- MongoDB backup/restore and attachment metadata/storage consistency; automated retention proposed with owner-approved storage and recovery requirements. Verify restore in isolation, record backup age and measured recovery, don't invent recovery guarantees.
- Sanitized structured logs, errors and metrics (availability, latency, failed jobs, integration failures, resource usage) with least-privilege visibility and alerts.
- Environment variable manifest: key name, purpose, required/optional, safe default, secret flag, feature dependency, validation. No credential values.
- Deployment procedure: build revision, isolated smoke, backup, additive migrations, feature flags disabled, health and critical smoke, rollback to prior revision and compatible data/recovery strategy.
- Rollback rehearsal in test: previous code can use compatible schema or safe restoration; avoid irreversible production migration.
- Current auth, confidential tasks/QA, storage, notifications, QR utility and role gates verified after release rehearsal.

## HelloDeploy adapter
Document current deployment contract and resource needs, health, runtime, environment, process model, log and rollback capabilities. Prepare configuration using existing HelloDeploy conventions verified by audit. If host, tunnel, DNS or external API access unavailable, record exact owner setup; local deployment-ready evidence still valuable. Do not migrate live DNS or disable previous host.

## Release gate
Complete tests per 12, no known unresolved release-blocking critical integrity/security issues, migrations/recovery reviewed, flags disabled for unavailable dependencies, updated docs, final release notes (commit, migration, risks, rollback, owner approvals). After explicit deployment authorization, follow actual platform permissions and record smoke/rollback; otherwise final state is prepared not deployed. Stop on security/integrity failure affecting deployment, not independent development.
