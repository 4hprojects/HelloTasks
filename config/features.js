/**
 * Feature flags. Read from the environment on every access, so tests can
 * toggle them. Integrations fail closed: they stay off unless the variable
 * is exactly "true". Local-only features default on and can be turned off
 * with "false".
 */
function on(name) {
  return String(process.env[name] || '').toLowerCase() === 'true';
}
function notOff(name) {
  return String(process.env[name] || '').toLowerCase() !== 'false';
}

const features = {
  /** Scoped bearer-token API under /api/v1 (tasks, evidence, agent checkpoints). */
  get api() { return on('FEATURE_API'); },
  /** GitHub webhook intake (needs GITHUB_WEBHOOK_SECRET). */
  get github() { return on('FEATURE_GITHUB') && !!process.env.GITHUB_WEBHOOK_SECRET; },
  /** Signed intake from other Hello services, e.g. HelloDeploy (needs HELLO_INTAKE_SECRET). */
  get helloIntake() { return on('FEATURE_HELLO_INTAKE') && !!process.env.HELLO_INTAKE_SECRET; },
  /** Markdown plan import/export inside the app (no external service). */
  get planImport() { return notOff('FEATURE_PLAN_IMPORT'); },
  /** Daily overdue/blocked digest email job. */
  get overdueDigest() { return notOff('FEATURE_OVERDUE_DIGEST'); },
};

function featureSummary() {
  return {
    api: features.api,
    github: features.github,
    helloIntake: features.helloIntake,
    planImport: features.planImport,
    overdueDigest: features.overdueDigest,
  };
}

module.exports = { features, featureSummary };
