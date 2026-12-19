/**
 * Plan import: compare a parsed plan with the project, then apply it.
 *
 * Idempotency: a task is identified by (project, plan ID, task ID). Re-importing
 * the same plan creates nothing new. A changed task is updated only while it is
 * still at draft/assigned; work that has started, been reviewed or finished is
 * reported as a conflict and left untouched (criteria, approvals, notes and
 * manual edits are never overwritten silently). An older revision never
 * replaces a newer one.
 *
 * Failure handling: if anything fails mid-way, created tasks are removed and
 * updated tasks restored from their snapshot (compensating rollback, which works
 * on standalone MongoDB as well as replica sets).
 */
const Task = require('../models/Task');
const { parsePlan, findCycle } = require('./planParser');
const { ensureProjectKey, allocateTicketNumber, formatTicket } = require('./ticketService');

const EDITABLE_STATUSES = ['draft', 'assigned'];

function sameTask(existing, t) {
  const crit = (existing.acceptanceCriteria || []).map(c => c.text);
  return existing.title === t.title &&
    existing.priority === t.priority &&
    (existing.type || 'task') === t.type &&
    JSON.stringify(crit) === JSON.stringify(t.criteria) &&
    JSON.stringify([...(existing.labels || [])].sort()) === JSON.stringify([...t.labels].sort());
}

/**
 * Build a preview. Each entry gets an action:
 *   create | update | unchanged | conflict | invalid
 * @returns {Promise<{plan, entries, errors, canApply}>}
 */
async function previewPlan(project, text) {
  const { plan, tasks, errors } = parsePlan(text);
  const out = { plan, entries: [], errors: [...errors], canApply: false };
  if (plan.project && project.key && plan.project !== project.key) {
    out.errors.push({ line: 0, message: `Plan is for project ${plan.project}, but this project's prefix is ${project.key}.` });
  }
  if (out.errors.length) return out;

  const existing = await Task.find({ project: project._id, 'externalRef.planId': plan.planId })
    .select('title priority type labels acceptanceCriteria status externalRef ticketNumber dependsOn').lean();
  const byExt = new Map(existing.map(e => [e.externalRef.externalId, e]));
  const planIds = new Set(tasks.map(t => t.externalId));

  // Dependencies must point at tasks in this plan (new or already imported).
  const graph = new Map(tasks.map(t => [t.externalId, t.dependsOn]));
  const cycle = findCycle(graph);
  if (cycle) out.errors.push({ line: 0, message: `Dependency cycle: ${cycle.join(' → ')}` });

  for (const t of tasks) {
    const e = byExt.get(t.externalId);
    const entry = { ...t, existingTicket: e ? formatTicket(project.key, e) : '', status: e ? e.status : null };
    const unknown = t.dependsOn.filter(d => !planIds.has(d) && !byExt.has(d));
    if (unknown.length) {
      entry.action = 'invalid';
      entry.reason = `Unknown dependency: ${unknown.join(', ')}`;
    } else if (!e) {
      entry.action = 'create';
    } else if (sameTask(e, t)) {
      entry.action = 'unchanged';
    } else if ((e.externalRef.revision || 0) > plan.revision) {
      entry.action = 'conflict';
      entry.reason = `Already imported from newer revision ${e.externalRef.revision}.`;
    } else if (!EDITABLE_STATUSES.includes(e.status)) {
      entry.action = 'conflict';
      entry.reason = `Work has started (status: ${e.status}); change it by hand if needed.`;
    } else {
      entry.action = 'update';
    }
    out.entries.push(entry);
  }

  out.canApply = !out.errors.length && !out.entries.some(e => e.action === 'invalid') &&
    out.entries.some(e => e.action === 'create' || e.action === 'update');
  return out;
}

/**
 * Apply a preview produced by previewPlan (same text). Returns counts.
 */
async function applyPlan(project, text, user) {
  const preview = await previewPlan(project, text);
  if (!preview.canApply) {
    const err = new Error('Plan cannot be applied.');
    err.preview = preview;
    throw err;
  }
  const { plan, entries } = preview;
  await ensureProjectKey(project);

  const created = [];
  const snapshots = [];
  try {
    const idByExt = new Map(
      (await Task.find({ project: project._id, 'externalRef.planId': plan.planId }).select('_id externalRef').lean())
        .map(t => [t.externalRef.externalId, t._id])
    );

    for (const e of entries) {
      if (e.action === 'create') {
        const ticketNumber = await allocateTicketNumber(project._id);
        const doc = await Task.create({
          project: project._id,
          ticketNumber,
          title: e.title,
          description: e.description,
          type: e.type,
          priority: e.priority,
          labels: e.labels,
          acceptanceCriteria: e.criteria.map(text => ({ text })),
          createdBy: user._id,
          status: 'draft',
          externalRef: { planId: plan.planId, externalId: e.externalId, revision: plan.revision },
          statusHistory: [{ status: 'draft', changedBy: user._id, note: `Imported from plan ${plan.planId} r${plan.revision}` }]
        });
        created.push(doc._id);
        idByExt.set(e.externalId, doc._id);
      } else if (e.action === 'update') {
        const before = await Task.findOne({ project: project._id, 'externalRef.planId': plan.planId, 'externalRef.externalId': e.externalId }).lean();
        snapshots.push(before);
        // Conditional: only if still editable (someone may have started it since the preview).
        const r = await Task.updateOne(
          { _id: before._id, status: { $in: EDITABLE_STATUSES } },
          {
            $set: {
              title: e.title, priority: e.priority, type: e.type, labels: e.labels,
              acceptanceCriteria: e.criteria.map(text => ({ text, met: false })),
              'externalRef.revision': plan.revision
            },
            $inc: { version: 1 },
            $push: { statusHistory: { status: before.status, changedBy: user._id, note: `Updated from plan ${plan.planId} r${plan.revision}` } }
          }
        );
        if (!r.modifiedCount) e.action = 'conflict';
      }
    }

    // Second pass: dependencies, now that every task has an ID.
    for (const e of entries) {
      if (!['create', 'update'].includes(e.action)) continue;
      const deps = e.dependsOn.map(d => idByExt.get(d)).filter(Boolean);
      await Task.updateOne({ _id: idByExt.get(e.externalId) }, { $set: { dependsOn: deps } });
    }
  } catch (err) {
    await Task.deleteMany({ _id: { $in: created } }).catch(() => {});
    for (const s of snapshots) await Task.replaceOne({ _id: s._id }, s).catch(() => {});
    throw err;
  }

  const count = a => entries.filter(e => e.action === a).length;
  return { planId: plan.planId, revision: plan.revision, created: count('create'), updated: count('update'), unchanged: count('unchanged'), conflicts: count('conflict') };
}

module.exports = { previewPlan, applyPlan, EDITABLE_STATUSES };
