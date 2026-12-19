/**
 * Phase 2 (HT-P02): ticket IDs, task fields, relations, search, backfill.
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, clearDb } = require('./helpers/testDb');
const { buildWorld, login } = require('./helpers/fixtures');
const makeApp = require('./helpers/app');
const Task = require('../models/Task');
const Project = require('../models/Project');
const { allocateTicketNumber, ensureProjectKey, parseTicket, formatTicket, keyBaseFrom } = require('../services/ticketService');
const { backfill } = require('../scripts/backfill-ticket-ids');

let app, w;
before(async () => { await startDb(); app = makeApp(); });
after(stopDb);
beforeEach(async () => { await clearDb(); w = await buildWorld(); });

const P = (p) => `/projects/${p._id}`;

test('ticket numbers are unique under 50 parallel allocations', async () => {
  const nums = await Promise.all(Array.from({ length: 50 }, () => allocateTicketNumber(w.alpha._id)));
  assert.equal(new Set(nums).size, 50);
  assert.equal(Math.min(...nums), 3);
  assert.equal(Math.max(...nums), 52);
});

test('parallel task creation through the app gives distinct ticket IDs', async () => {
  const mgr = await login(app, w.u.manager);
  await Promise.all(Array.from({ length: 8 }, (_, i) => mgr.post(`${P(w.alpha)}/tasks`, { title: `Parallel ${i}` })));
  const tasks = await Task.find({ title: /^Parallel/ }).lean();
  assert.equal(tasks.length, 8);
  assert.equal(new Set(tasks.map(t => t.ticketNumber)).size, 8);
});

test('the unique index rejects a duplicate ticket number in the same project', async () => {
  await assert.rejects(Task.create({ project: w.alpha._id, title: 'dup', createdBy: w.u.manager._id, ticketNumber: 1 }), err => err.code === 11000);
  // Same number in another project is fine.
  await Task.create({ project: w.beta._id, title: 'ok', createdBy: w.u.outsider._id, ticketNumber: 99 });
});

test('legacy projects get a key on first task; key is fixed once tickets exist', async () => {
  const legacy = await Project.create({ name: 'Hello Run', slug: 'hello-run', createdBy: w.u.manager._id, members: [{ user: w.u.manager._id, role: 'manager' }] });
  await Project.collection.updateOne({ _id: legacy._id }, { $unset: { key: '' } });
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(legacy)}/tasks`, { title: 'First' }).expect(302);
  const p = await Project.findById(legacy._id).lean();
  assert.equal(p.key, 'HELLOR');
  assert.equal((await Task.findOne({ title: 'First' })).ticketNumber, 1);

  // Changing the key after tickets exist is ignored.
  await mgr.post(`${P(legacy)}/edit`, { name: 'Hello Run', key: 'NEWKEY', status: 'active' }).expect(302);
  assert.equal((await Project.findById(legacy._id).lean()).key, 'HELLOR');
});

test('key helpers', async () => {
  assert.equal(keyBaseFrom('HelloTasks'), 'HELLOT');
  assert.equal(keyBaseFrom('42'), 'PX');
  assert.deepEqual(parseTicket('alp-12'), { key: 'ALP', number: 12 });
  assert.equal(parseTicket('nope'), null);
  assert.equal(formatTicket('ALP', { ticketNumber: 7 }), 'ALP-7');
  assert.match(formatTicket('ALP', { _id: w.t.open._id }), /^#[0-9a-f]{6}$/);
  const dupe = await Project.create({ name: 'Alpha Two', slug: 'alpha-two', createdBy: w.u.manager._id });
  await Project.collection.updateOne({ _id: dupe._id }, { $unset: { key: '' } });
  assert.equal(await ensureProjectKey(dupe), 'ALPHAT');
});

test('search finds tasks by ticket ID and label', async () => {
  await Task.updateOne({ _id: w.t.open._id }, { $set: { labels: ['backend'] } });
  const mgr = await login(app, w.u.manager);
  assert.match((await mgr.get(`${P(w.alpha)}/tasks?search=ALP-1`)).text, /Open alpha task/);
  assert.doesNotMatch((await mgr.get(`${P(w.alpha)}/tasks?search=ALP-2`)).text, /Open alpha task/);
  assert.match((await mgr.get(`/tasks?search=ALP-1`)).text, /Open alpha task/);
  assert.match((await mgr.get(`${P(w.alpha)}/tasks?search=backend`)).text, /Open alpha task/);
  assert.match((await mgr.get(`${P(w.alpha)}/tasks?label=backend`)).text, /Open alpha task/);
});

test('type, labels, criteria, milestone and subtask are saved on create', async () => {
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(w.alpha)}/milestones`, { name: 'Beta release', dueDate: '2027-01-31' }).expect(302);
  const Milestone = require('../models/Milestone');
  const m = await Milestone.findOne({ name: 'Beta release' });
  await mgr.post(`${P(w.alpha)}/tasks`, {
    title: 'Child', type: 'documentation', labelsText: 'Docs, Help Center, docs',
    acceptanceCriteriaText: '- Page exists\n- Linked from nav', milestoneId: m._id.toString(), parentId: w.t.open._id.toString()
  }).expect(302);
  const t = await Task.findOne({ title: 'Child' }).lean();
  assert.equal(t.type, 'documentation');
  assert.deepEqual(t.labels, ['docs', 'help-center']);
  assert.deepEqual(t.acceptanceCriteria.map(c => c.text), ['Page exists', 'Linked from nav']);
  assert.ok(t.milestone.equals(m._id));
  assert.ok(t.parent.equals(w.t.open._id));
  const page = await mgr.get(`${P(w.alpha)}/tasks/${w.t.open._id}`);
  assert.match(page.text, /Subtasks/);
  assert.match((await mgr.get(P(w.alpha))).text, /Beta release/);
});

test('relations: no cross-project parent, no nested subtasks, no dependency cycles', async () => {
  const mgr = await login(app, w.u.manager);
  const url = `${P(w.alpha)}/tasks/${w.t.open._id}/edit`;
  // Cross-project dependency
  let r = await mgr.post(url, { title: 'Open alpha task', dependsOn: w.t.betaOpen._id.toString() });
  assert.equal(r.status, 422);
  // Cycle: secret depends on open, then open depends on secret
  await mgr.post(`${P(w.alpha)}/tasks/${w.t.secret._id}/edit`, { title: 'Secret alpha plan', dependsOn: w.t.open._id.toString(), isConfidential: 'on' }).expect(302);
  r = await mgr.post(url, { title: 'Open alpha task', dependsOn: w.t.secret._id.toString() });
  assert.equal(r.status, 422);
  assert.match(r.text, /cycle/);
  // Nested subtask
  await Task.updateOne({ _id: w.t.secret._id }, { $set: { parent: w.t.open._id, dependsOn: [] } });
  const grandchild = await Task.create({ project: w.alpha._id, title: 'gc', createdBy: w.u.manager._id, ticketNumber: 40 });
  r = await mgr.post(`${P(w.alpha)}/tasks/${grandchild._id}/edit`, { title: 'gc', parentId: w.t.secret._id.toString() });
  assert.equal(r.status, 422);
});

test('deleting a task removes references from dependents and subtasks', async () => {
  await Task.updateOne({ _id: w.t.secret._id }, { $set: { dependsOn: [w.t.open._id], parent: w.t.open._id } });
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(w.alpha)}/tasks/${w.t.open._id}/delete`).expect(302);
  const s = await Task.findById(w.t.secret._id).lean();
  assert.deepEqual(s.dependsOn, []);
  assert.equal(s.parent, null);
});

test('pin toggles and shows on My Tasks; review queue lists work for reviewers', async () => {
  const qa = await login(app, w.u.qa);
  await qa.post(`${P(w.alpha)}/tasks/${w.t.open._id}/pin`).expect(302);
  await Task.updateOne({ _id: w.t.secret._id }, { $set: { status: 'ready_for_review', submittedBy: w.u.dev2._id } });
  const page = await qa.get('/tasks/my-tasks').expect(200);
  assert.match(page.text, /Pinned/);
  assert.match(page.text, /Open alpha task/);
  assert.match(page.text, /Waiting for your review/);
  assert.match(page.text, /Secret alpha plan/); // QA may see confidential tasks
});

test('portfolio and workload show authorized counts only', async () => {
  await Task.updateOne({ _id: w.t.open._id }, { $set: { status: 'blocked', blockedReason: 'x' } });
  const dev = await login(app, w.u.dev);
  const page = await dev.get('/portfolio').expect(200);
  assert.match(page.text, /Alpha/);
  assert.doesNotMatch(page.text, /Beta/);
  assert.match(page.text, /needs attention/);
  const wl = await dev.get(`${P(w.alpha)}/workload`).expect(200);
  assert.match(wl.text, /Dana Dev/);
  assert.doesNotMatch(wl.text, /Vic Viewer/);
});

test('backfill: dry run writes nothing; apply numbers legacy tasks after existing ones', async () => {
  const legacy = await Task.create({ project: w.alpha._id, title: 'Legacy', createdBy: w.u.manager._id });
  await Project.collection.updateOne({ _id: w.beta._id }, { $unset: { key: '' } });
  const dry = await backfill({ apply: false, log: () => {} });
  assert.equal(dry.tasksNumbered, 1);
  assert.equal(dry.projectsKeyed, 1);
  assert.equal((await Task.findById(legacy._id).lean()).ticketNumber, undefined);

  const applied = await backfill({ apply: true, log: () => {} });
  assert.equal(applied.tasksNumbered, 1);
  assert.equal((await Task.findById(legacy._id).lean()).ticketNumber, 3);
  assert.equal((await Project.findById(w.beta._id).lean()).key, 'BETA');
  // Idempotent
  assert.equal((await backfill({ apply: true, log: () => {} })).tasksNumbered, 0);
});
