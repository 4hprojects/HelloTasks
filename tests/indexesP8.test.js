/**
 * Phase 8 (HT-P08-002): the hot queries added by the upgrade use indexes
 * (no collection scans), checked with explain() on a disposable database.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb } = require('./helpers/testDb');
const { buildWorld } = require('./helpers/fixtures');
const Task = require('../models/Task');
const Project = require('../models/Project');
const ApiToken = require('../models/ApiToken');
const IntegrationEvent = require('../models/IntegrationEvent');
const NotificationDelivery = require('../models/NotificationDelivery');
const AgentCheckpoint = require('../models/AgentCheckpoint');

let w;
before(async () => { await startDb(); w = await buildWorld(); });
after(stopDb);

function stages(plan) {
  const out = [];
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (n.stage) out.push(n.stage);
    for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v);
  })(plan.queryPlanner ? plan.queryPlanner.winningPlan : plan);
  return out;
}
async function assertIndexed(query, label) {
  const plan = await query.explain('queryPlanner');
  const s = stages(Array.isArray(plan) ? plan[0] : plan);
  assert.ok(s.includes('IXSCAN') || s.includes('IDHACK') || s.includes('EXPRESS_IXSCAN') || s.includes('EXPRESS_IDHACK'), `${label}: ${s.join(' > ')}`);
  assert.equal(s.includes('COLLSCAN'), false, `${label}: ${s.join(' > ')}`);
}

test('task queries use indexes', async () => {
  const p = w.alpha._id;
  await assertIndexed(Task.find({ project: p, status: { $ne: 'archived' } }), 'project list');
  await assertIndexed(Task.find({ project: p, ticketNumber: 3 }), 'ticket lookup');
  await assertIndexed(Task.find({ project: p, labels: 'backend' }), 'label filter');
  await assertIndexed(Task.find({ assignee: w.u.dev._id, status: { $nin: ['completed', 'archived'] } }), 'my tasks');
  await assertIndexed(Task.find({ dueDate: { $lt: new Date() }, status: { $in: ['assigned', 'in_progress'] } }), 'overdue digest');
  await assertIndexed(Task.find({ parent: w.t.open._id }), 'subtasks');
  await assertIndexed(Task.find({ project: p, 'externalRef.planId': 'X', 'externalRef.externalId': 'Y' }), 'plan import');
});

test('integration lookups use indexes', async () => {
  await assertIndexed(Project.find({ key: 'ALP' }), 'project key');
  await assertIndexed(Project.find({ githubRepo: 'acme/alpha' }), 'repo mapping');
  await assertIndexed(Project.find({ 'members.user': w.u.dev._id }), 'membership');
  await assertIndexed(ApiToken.find({ tokenHash: 'x' }), 'token by hash');
  await assertIndexed(IntegrationEvent.find({ provider: 'github', deliveryId: 'd' }), 'webhook dedupe');
  await assertIndexed(NotificationDelivery.find({ key: 'k' }), 'delivery key');
  await assertIndexed(AgentCheckpoint.find({ task: w.t.open._id }).sort({ updatedAt: -1 }), 'checkpoints');
});
