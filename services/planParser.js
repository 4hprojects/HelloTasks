/**
 * Markdown plan format v1 — parser and writer.
 *
 *   # Plan: HelloRun validation update
 *   Plan ID: HR-VAL-2027
 *   Revision: 1
 *   Project: HR
 *
 *   ## Phase 1
 *   ### HR-VAL-001 Validate activity proof
 *   Priority: High
 *   Type: feature
 *   Labels: backend, proof
 *   Depends on: none
 *   Acceptance criteria:
 *   - Invalid evidence is rejected.
 *   - Regression tests pass.
 *   Evidence: test report and PR URL
 *   Any other line is kept as description text.
 *
 * The parser reads text only. Nothing in a plan is executed, fetched or
 * evaluated (no YAML, no HTML). Limits keep input bounded.
 */
const LIMITS = { maxBytes: 200 * 1024, maxTasks: 200, maxCriteria: 30, maxDeps: 20, maxTitle: 300, maxDescription: 5000 };
const EXTERNAL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
const PRIORITIES = { low: 'low', medium: 'medium', normal: 'medium', high: 'high', critical: 'critical', urgent: 'critical' };
const TYPES = ['task', 'feature', 'bug', 'documentation', 'test', 'deployment', 'research', 'content', 'design', 'operations'];
const FORMAT_VERSION = 1;

function cleanText(s, max) {
  // Strip control characters; rendering always escapes, but keep stored text tidy.
  return String(s || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

function splitList(value) {
  const v = String(value || '').trim();
  if (!v || /^(none|-|n\/a)$/i.test(v)) return [];
  return v.split(/[,;]/).map(x => x.trim()).filter(Boolean);
}

/**
 * @param {string} text
 * @returns {{ plan: object, tasks: object[], errors: {line:number, message:string}[] }}
 */
function parsePlan(text) {
  const errors = [];
  const plan = { title: '', planId: '', revision: 1, project: '', formatVersion: FORMAT_VERSION };
  const tasks = [];
  const src = String(text || '');

  if (Buffer.byteLength(src, 'utf8') > LIMITS.maxBytes) {
    return { plan, tasks, errors: [{ line: 0, message: `Plan is larger than ${LIMITS.maxBytes / 1024} KB.` }] };
  }

  const lines = src.split(/\r?\n/);
  let phase = '';
  let current = null;
  let inCriteria = false;
  let overflow = false;

  const finish = () => { if (current) tasks.push(current); current = null; inCriteria = false; };

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { inCriteria = false; return; }

    let m;
    if ((m = line.match(/^#\s+Plan:\s*(.+)$/i))) { plan.title = cleanText(m[1], 200); return; }
    if (!current && (m = line.match(/^Plan ID:\s*(.+)$/i))) { plan.planId = cleanText(m[1], 60); return; }
    if (!current && (m = line.match(/^Revision:\s*(.+)$/i))) {
      const n = Number(m[1].trim());
      if (!Number.isInteger(n) || n < 1) errors.push({ line: lineNo, message: 'Revision must be a whole number of 1 or more.' });
      else plan.revision = n;
      return;
    }
    if (!current && (m = line.match(/^Project:\s*(.+)$/i))) { plan.project = cleanText(m[1], 20).toUpperCase(); return; }
    if ((m = line.match(/^##\s+(?!#)(.+)$/))) { finish(); phase = cleanText(m[1], 60); return; }
    if ((m = line.match(/^###\s+(\S+)\s+(.+)$/))) {
      finish();
      if (tasks.length >= LIMITS.maxTasks) {
        if (!overflow) errors.push({ line: lineNo, message: `A plan can hold at most ${LIMITS.maxTasks} tasks.` });
        overflow = true;
        return;
      }
      current = {
        line: lineNo, externalId: m[1], title: cleanText(m[2], LIMITS.maxTitle), phase,
        priority: 'medium', type: 'task', dependsOn: [], labels: [], criteria: [], description: [], evidence: ''
      };
      if (!EXTERNAL_ID.test(current.externalId)) errors.push({ line: lineNo, message: `Task ID "${cleanText(current.externalId, 60)}" must be letters, digits, dot, dash or underscore.` });
      if (!current.title) errors.push({ line: lineNo, message: 'Task title is missing.' });
      return;
    }
    if (!current) return; // text between headings outside a task is ignored

    if ((m = line.match(/^Priority:\s*(.+)$/i))) {
      const p = PRIORITIES[m[1].trim().toLowerCase()];
      if (!p) errors.push({ line: lineNo, message: `Unknown priority "${cleanText(m[1], 20)}".` });
      else current.priority = p;
      inCriteria = false; return;
    }
    if ((m = line.match(/^Type:\s*(.+)$/i))) {
      const t = m[1].trim().toLowerCase();
      if (!TYPES.includes(t)) errors.push({ line: lineNo, message: `Unknown type "${cleanText(t, 20)}".` });
      else current.type = t;
      inCriteria = false; return;
    }
    if ((m = line.match(/^Depends on:\s*(.*)$/i))) { current.dependsOn = splitList(m[1]).slice(0, LIMITS.maxDeps); inCriteria = false; return; }
    if ((m = line.match(/^Labels?:\s*(.*)$/i))) { current.labels = splitList(m[1]).map(l => l.toLowerCase().replace(/[^a-z0-9\-_.]/g, '').slice(0, 40)).filter(Boolean).slice(0, 10); inCriteria = false; return; }
    if ((m = line.match(/^Evidence:\s*(.*)$/i))) { current.evidence = cleanText(m[1], 500); inCriteria = false; return; }
    if (/^(Status|Ticket|Assignee):/i.test(line)) { inCriteria = false; return; } // export-only fields
    if (/^Acceptance criteria:\s*$/i.test(line)) { inCriteria = true; return; }
    if (inCriteria && (m = line.match(/^\s*[-*]\s+(\[[ xX]\]\s*)?(.+)$/))) {
      if (current.criteria.length < LIMITS.maxCriteria) current.criteria.push(cleanText(m[2], 500));
      return;
    }
    inCriteria = false;
    current.description.push(cleanText(line, 1000));
  });
  finish();

  if (!plan.planId) errors.push({ line: 0, message: 'Plan ID is required (e.g. "Plan ID: HR-VAL-2027").' });
  else if (!EXTERNAL_ID.test(plan.planId)) errors.push({ line: 0, message: 'Plan ID must be letters, digits, dot, dash or underscore.' });
  if (!tasks.length) errors.push({ line: 0, message: 'No tasks found. Each task starts with "### <ID> <title>".' });

  // Duplicates inside the plan.
  const seen = new Map();
  for (const t of tasks) {
    if (seen.has(t.externalId)) errors.push({ line: t.line, message: `Task ID ${t.externalId} appears twice (first on line ${seen.get(t.externalId)}).` });
    else seen.set(t.externalId, t.line);
  }

  for (const t of tasks) {
    const desc = t.description.join('\n');
    t.description = (desc + (t.evidence ? `${desc ? '\n\n' : ''}Evidence expected: ${t.evidence}` : '')).slice(0, LIMITS.maxDescription);
    if (t.phase) t.labels = [...new Set([...t.labels, t.phase.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)])].filter(Boolean).slice(0, 10);
  }

  return { plan, tasks, errors };
}

/** Find a dependency cycle among plan tasks (IDs → dependsOn IDs). Returns the cycle or null. */
function findCycle(graph) {
  const state = new Map(); // 1 visiting, 2 done
  const stack = [];
  function visit(id) {
    if (state.get(id) === 2) return null;
    if (state.get(id) === 1) return stack.slice(stack.indexOf(id)).concat(id);
    state.set(id, 1); stack.push(id);
    for (const dep of graph.get(id) || []) {
      if (!graph.has(dep)) continue;
      const c = visit(dep);
      if (c) return c;
    }
    stack.pop(); state.set(id, 2);
    return null;
  }
  for (const id of graph.keys()) {
    const c = visit(id);
    if (c) return c;
  }
  return null;
}

const PRIORITY_LABEL = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };

/**
 * Write tasks back out in format v1. tasks: [{ externalId, title, priority, type, labels,
 * dependsOn (external IDs), criteria: [{text, met}], description, status, ticket }]
 */
function writePlan({ title, planId, revision = 1, project }, tasks) {
  const out = [`# Plan: ${title}`, `Plan ID: ${planId}`, `Revision: ${revision}`, `Project: ${project}`, ''];
  for (const t of tasks) {
    out.push(`### ${t.externalId} ${String(t.title).replace(/\r?\n/g, ' ')}`);
    if (t.ticket) out.push(`Ticket: ${t.ticket}`);
    if (t.status) out.push(`Status: ${t.status}`);
    out.push(`Priority: ${PRIORITY_LABEL[t.priority] || 'Medium'}`);
    if (t.type && t.type !== 'task') out.push(`Type: ${t.type}`);
    if (t.labels && t.labels.length) out.push(`Labels: ${t.labels.join(', ')}`);
    out.push(`Depends on: ${t.dependsOn && t.dependsOn.length ? t.dependsOn.join(', ') : 'none'}`);
    if (t.criteria && t.criteria.length) {
      out.push('Acceptance criteria:');
      t.criteria.forEach(c => out.push(`- [${c.met ? 'x' : ' '}] ${String(c.text).replace(/\r?\n/g, ' ')}`));
    }
    // Description lines that look like plan syntax are indented so they re-import as text.
    if (t.description) {
      out.push('');
      String(t.description).split(/\r?\n/).forEach(l => out.push(/^(#|[A-Za-z ]+:)/.test(l) ? `  ${l}` : l));
    }
    out.push('');
  }
  return out.join('\n');
}

module.exports = { parsePlan, findCycle, writePlan, LIMITS, FORMAT_VERSION, EXTERNAL_ID };
