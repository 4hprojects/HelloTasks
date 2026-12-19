/**
 * Phase 3 (HT-P03): QA workflow — the acceptance scenarios from
 * docs/active/hellotasks-upgrade/07-TASK-AND-QA-WORKFLOW.md.
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, clearDb } = require('./helpers/testDb');
const { buildWorld, login } = require('./helpers/fixtures');
const makeApp = require('./helpers/app');
const Task = require('../models/Task');
const AuditLog = require('../models/AuditLog');
const workflow = require('../services/taskWorkflow');

let app, w;
before(async () => { await startDb(); app = makeApp(); });
after(stopDb);
beforeEach(async () => { await clearDb(); w = await buildWorld(); });

const P = (p) => `/projects/${p._id}`;
const status = async (id) => (await Task.findById(id).lean()).status;

test('scenario 1: create with criteria → submit → return → revise → independent approval → lead sign-off', async () => {
  const mgr = await login(app, w.u.manager);
  const dev = await login(app, w.u.dev);
  const qa = await login(app, w.u.qa);

  await mgr.post(`${P(w.alpha)}/tasks`, {
    title: 'Validate proof', assigneeId: w.u.dev._id.toString(), requiresLeadApproval: 'on',
    acceptanceCriteriaText: 'Invalid evidence is rejected.\nRegression tests pass.'
  }).expect(302);
  const task = await Task.findOne({ title: 'Validate proof' });
  assert.equal(task.ticketNumber, 3); // Alpha counter was at 2
  assert.equal(task.acceptanceCriteria.length, 2);
  const url = `${P(w.alpha)}/tasks/${task._id}`;

  await dev.post(`${url}/status`, { newStatus: 'in_progress' }).expect(302);
  // Submitting with criteria needs evidence or a note.
  let r = await dev.xhr(`${url}/status`, { newStatus: 'ready_for_review' });
  assert.equal(r.status, 403);
  assert.match(r.body.error, /evidence or a submission note/);
  await dev.post(`${url}/evidence`, { kind: 'pull_request', url: 'https://github.com/x/y/pull/1', label: 'PR 1' }).expect(302);
  await dev.xhr(`${url}/status`, { newStatus: 'ready_for_review' }).expect(200);
  assert.ok((await Task.findById(task._id)).submittedBy.equals(w.u.dev._id));

  // Returning needs a reason.
  r = await qa.xhr(`${url}/status`, { newStatus: 'returned_for_refinement' });
  assert.equal(r.status, 403);
  await qa.xhr(`${url}/status`, { newStatus: 'returned_for_refinement', note: 'Add a test for empty input' }).expect(200);
  assert.equal((await Task.findById(task._id)).qaReview.decision, 'returned');

  await dev.xhr(`${url}/status`, { newStatus: 'ready_for_review', note: 'Added the test' }).expect(200);

  // Approval needs every criterion confirmed.
  r = await qa.xhr(`${url}/status`, { newStatus: 'approved', criteriaMet: ['0'] });
  assert.equal(r.status, 403);
  await qa.xhr(`${url}/status`, { newStatus: 'approved', criteriaMet: ['0', '1'] }).expect(200);
  let t = await Task.findById(task._id).lean();
  assert.equal(t.status, 'approved'); // lead sign-off required
  assert.ok(t.qaReview.reviewedBy.equals(w.u.qa._id));
  assert.ok(t.acceptanceCriteria.every(c => c.met));

  await mgr.xhr(`${url}/status`, { newStatus: 'completed', note: 'Signed off' }).expect(200);
  t = await Task.findById(task._id).lean();
  assert.equal(t.status, 'completed');
  assert.ok(t.leadApproval.approvedBy.equals(w.u.manager._id));
  assert.deepEqual(t.statusHistory.map(h => h.status),
    ['assigned', 'in_progress', 'ready_for_review', 'returned_for_refinement', 'ready_for_review', 'approved', 'completed']);
});

test('scenario 2: unauthorized transitions are denied by direct POST, board XHR and bulk', async () => {
  const dev2 = await login(app, w.u.dev2);
  const url = `${P(w.alpha)}/tasks/${w.t.open._id}`;
  await Task.updateOne({ _id: w.t.open._id }, { $set: { status: 'ready_for_review', submittedBy: w.u.dev._id } });
  // Members cannot approve.
  const r = await dev2.xhr(`${url}/status`, { newStatus: 'approved' });
  assert.equal(r.status, 403);
  await dev2.post(`${url}/status`, { newStatus: 'completed' }).expect(302);
  assert.equal(await status(w.t.open._id), 'ready_for_review');
  // Members cannot bulk update at all.
  await dev2.post(`${P(w.alpha)}/tasks/bulk`, { action: 'status', statusValue: 'completed', taskIds: w.t.open._id.toString() }).expect(302);
  assert.equal(await status(w.t.open._id), 'ready_for_review');
});

test('F-03: bulk cannot apply review outcomes, even for managers', async () => {
  const mgr = await login(app, w.u.manager);
  for (const s of ['approved', 'completed', 'ready_for_review', 'returned_for_refinement']) {
    await mgr.post(`${P(w.alpha)}/tasks/bulk`, { action: 'status', statusValue: s, taskIds: w.t.open._id.toString() }).expect(302);
    assert.equal(await status(w.t.open._id), 'in_progress', s);
  }
  // Allowed bulk statuses still go through the transition rules and history.
  await mgr.post(`${P(w.alpha)}/tasks/bulk`, { action: 'status', statusValue: 'blocked', note: 'Waiting on API', taskIds: w.t.open._id.toString() }).expect(302);
  const t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.status, 'blocked');
  assert.equal(t.blockedReason, 'Waiting on API');
});

test('scenario 3 / F-04: no self-approval, including managers; admin override is audited', async () => {
  // Manager is the assignee and submitter.
  await Task.updateOne({ _id: w.t.open._id }, { $set: { assignee: w.u.manager._id, status: 'in_progress' } });
  const mgr = await login(app, w.u.manager);
  const url = `${P(w.alpha)}/tasks/${w.t.open._id}`;
  await mgr.xhr(`${url}/status`, { newStatus: 'ready_for_review', note: 'done' }).expect(200);
  const r = await mgr.xhr(`${url}/status`, { newStatus: 'approved' });
  assert.equal(r.status, 403);
  assert.match(r.body.error, /Independent review/);
  assert.equal(await status(w.t.open._id), 'ready_for_review');

  // System admin who submitted their own work: override needs a real reason.
  await Task.updateOne({ _id: w.t.open._id }, { $set: { assignee: w.u.admin._id, submittedBy: w.u.admin._id } });
  const admin = await login(app, w.u.admin);
  assert.equal((await admin.xhr(`${url}/status`, { newStatus: 'approved', override: 'on', overrideReason: 'short' })).status, 403);
  await admin.xhr(`${url}/status`, { newStatus: 'approved', override: 'on', overrideReason: 'Only reviewer is on leave this week' }).expect(200);
  const t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.status, 'completed');
  assert.equal(t.qaReview.override, true);
  const log = await AuditLog.findOne({ action: 'qa_override' }).lean();
  assert.ok(log);
  assert.match(log.meta.reason, /on leave/);
});

test('scenario 4 / F-06: concurrent approvals apply once and history has one entry', async () => {
  await Task.updateOne({ _id: w.t.open._id }, { $set: { status: 'ready_for_review', submittedBy: w.u.dev._id } });
  const task = await Task.findById(w.t.open._id);
  const results = await Promise.allSettled([
    workflow.transition({ task, user: w.u.qa, projectRole: 'quality_manager', newStatus: 'approved' }),
    workflow.transition({ task, user: w.u.manager, projectRole: 'manager', newStatus: 'approved' }),
    workflow.transition({ task, user: w.u.qa, projectRole: 'quality_manager', newStatus: 'returned_for_refinement', note: 'x' }),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.ok(results.filter(r => r.status === 'rejected').every(r => r.reason.code === 'conflict'));
  const t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.statusHistory.filter(h => ['completed', 'returned_for_refinement'].includes(h.status)).length, 1);
});

test('stale form: a transition from an outdated view is rejected (version check)', async () => {
  const stale = await Task.findById(w.t.open._id);
  await workflow.transition({ task: await Task.findById(w.t.open._id), user: w.u.dev, projectRole: 'member', newStatus: 'blocked', note: 'waiting' });
  await assert.rejects(
    workflow.transition({ task: stale, user: w.u.dev, projectRole: 'member', newStatus: 'ready_for_review', note: 'x' }),
    err => err.code === 'conflict'
  );
});

test('reopen and archive/restore keep the ticket ID and review history', async () => {
  const mgr = await login(app, w.u.manager);
  const url = `${P(w.alpha)}/tasks/${w.t.open._id}`;
  await Task.updateOne({ _id: w.t.open._id }, { $set: { status: 'completed', qaReview: { reviewedBy: w.u.qa._id, decision: 'approved', reviewedAt: new Date() } } });
  await mgr.xhr(`${url}/status`, { newStatus: 'in_progress', note: 'Regression found' }).expect(200);
  let t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.status, 'in_progress');
  assert.equal(t.qaReview.decision, null);
  assert.equal(t.ticketNumber, 1);

  await mgr.post(`${url}/archive`).expect(302);
  assert.equal(await status(w.t.open._id), 'archived');
  await mgr.post(`${url}/restore`).expect(302);
  t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.status, 'in_progress');
  assert.equal(t.ticketNumber, 1);
  assert.ok(t.statusHistory.some(h => h.note === 'Restored from archive'));

  // Members cannot archive or restore.
  const dev = await login(app, w.u.dev);
  await dev.post(`${url}/archive`).expect(403);
});

test('F-05: assignees cannot change approval gates, confidentiality or assignee', async () => {
  await Task.updateOne({ _id: w.t.open._id }, { $set: { requiresLeadApproval: true } });
  const dev = await login(app, w.u.dev);
  await dev.post(`${P(w.alpha)}/tasks/${w.t.open._id}/edit`, {
    title: 'Open alpha task', assigneeId: w.u.dev2._id.toString(), isConfidential: 'on', priority: 'high'
    // requiresLeadApproval omitted = unchecked
  }).expect(302);
  const t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.requiresLeadApproval, true);
  assert.equal(t.isConfidential, false);
  assert.ok(t.assignee.equals(w.u.dev._id));
  assert.equal(t.priority, 'high'); // ordinary fields still editable
});

test('F-07: a material edit after QA approval sends the task back to review; completed tasks are locked', async () => {
  await Task.updateOne({ _id: w.t.open._id }, { $set: {
    status: 'approved', requiresLeadApproval: true,
    qaReview: { reviewedBy: w.u.qa._id, decision: 'approved', reviewedAt: new Date() },
    acceptanceCriteria: [{ text: 'Works', met: true }]
  } });
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(w.alpha)}/tasks/${w.t.open._id}/edit`, { title: 'Open alpha task v2', acceptanceCriteriaText: 'Works' }).expect(302);
  let t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.status, 'ready_for_review');
  assert.equal(t.qaReview.decision, null);
  assert.equal(t.acceptanceCriteria[0].met, false);

  await Task.updateOne({ _id: w.t.open._id }, { $set: { status: 'completed' } });
  const r = await mgr.post(`${P(w.alpha)}/tasks/${w.t.open._id}/edit`, { title: 'Sneaky change', acceptanceCriteriaText: 'Works' });
  assert.equal(r.status, 422);
  t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.title, 'Open alpha task v2');
});

test('unfinished dependencies block submission for review', async () => {
  await Task.updateOne({ _id: w.t.open._id }, { $set: { dependsOn: [w.t.secret._id] } });
  const dev = await login(app, w.u.dev);
  const r = await dev.xhr(`${P(w.alpha)}/tasks/${w.t.open._id}/status`, { newStatus: 'ready_for_review', note: 'done' });
  assert.equal(r.status, 403);
  assert.match(r.body.error, /depends on/);
  await Task.updateOne({ _id: w.t.secret._id }, { $set: { status: 'completed' } });
  await dev.xhr(`${P(w.alpha)}/tasks/${w.t.open._id}/status`, { newStatus: 'ready_for_review', note: 'done' }).expect(200);
});

test('task page explains unavailable actions', async () => {
  await Task.updateOne({ _id: w.t.open._id }, { $set: { status: 'ready_for_review', submittedBy: w.u.manager._id } });
  const mgr = await login(app, w.u.manager);
  const res = await mgr.get(`${P(w.alpha)}/tasks/${w.t.open._id}`).expect(200);
  assert.match(res.text, /someone else must review it/);
  assert.match(res.text, /Independent review required/);
});
