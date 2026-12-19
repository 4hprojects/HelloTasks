/**
 * Phase 7 (HT-P07): Markdown plan import/export and CSV export safety.
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, clearDb } = require('./helpers/testDb');
const { buildWorld, login } = require('./helpers/fixtures');
const makeApp = require('./helpers/app');
const Task = require('../models/Task');
const { parsePlan, findCycle, writePlan, LIMITS } = require('../services/planParser');
const { csvCell } = require('../controllers/exportController');

let app, w;
before(async () => { await startDb(); app = makeApp(); });
after(stopDb);
beforeEach(async () => { await clearDb(); w = await buildWorld(); });

const P = (p) => `/projects/${p._id}`;

const PLAN = `# Plan: Validation update
Plan ID: VAL-2027
Revision: 1
Project: ALP

## Phase 1
### VAL-001 Validate activity proof
Priority: High
Type: feature
Labels: backend, proof
Depends on: none
Acceptance criteria:
- Invalid evidence is rejected.
- Regression tests pass.
Evidence: test report and PR URL
Check the upload path first.

### VAL-002 Document the proof rules
Type: documentation
Depends on: VAL-001
Acceptance criteria:
- Help page updated.`;

async function importPlan(agent, text) {
  await agent.post(`${P(w.alpha)}/tasks/import/preview`, { plan: text }).expect(200);
  return agent.post(`${P(w.alpha)}/tasks/import/confirm`, { plan: text });
}

test('parser reads format v1 and reports problems with line numbers', () => {
  const out = parsePlan(PLAN);
  assert.deepEqual(out.errors, []);
  assert.equal(out.plan.planId, 'VAL-2027');
  assert.equal(out.tasks.length, 2);
  const [a, b] = out.tasks;
  assert.equal(a.priority, 'high');
  assert.deepEqual(a.labels, ['backend', 'proof', 'phase-1']); // phase becomes a label
  assert.deepEqual(a.criteria, ['Invalid evidence is rejected.', 'Regression tests pass.']);
  assert.match(a.description, /upload path/);
  assert.deepEqual(b.dependsOn, ['VAL-001']);

  const bad = parsePlan('# Plan: x\n### bad id! Title\nPriority: Sky-high');
  assert.ok(bad.errors.some(e => /Plan ID is required/.test(e.message)));
  assert.ok(bad.errors.some(e => /Unknown priority/.test(e.message) && e.line === 3));
  const dup = parsePlan('Plan ID: P1\n### A-1 One\n### A-1 Two');
  assert.ok(dup.errors.some(e => /appears twice/.test(e.message)));
});

test('parser limits size and task count; never evaluates content', () => {
  assert.match(parsePlan('x'.repeat(LIMITS.maxBytes + 1)).errors[0].message, /larger than/);
  const many = 'Plan ID: BIG\n' + Array.from({ length: LIMITS.maxTasks + 5 }, (_, i) => `### T-${i} Task ${i}`).join('\n');
  assert.ok(parsePlan(many).errors.some(e => /at most/.test(e.message)));
  const html = parsePlan('Plan ID: H\n### H-1 <script>alert(1)</script>');
  assert.equal(html.tasks[0].title, '<script>alert(1)</script>'); // stored as text, escaped when shown
  assert.deepEqual(findCycle(new Map([['a', ['b']], ['b', ['a']]])), ['a', 'b', 'a']);
  assert.equal(findCycle(new Map([['a', ['b']], ['b', []]])), null);
});

test('preview → confirm creates draft tasks with dependencies; re-import is idempotent', async () => {
  const mgr = await login(app, w.u.manager);
  const preview = await mgr.post(`${P(w.alpha)}/tasks/import/preview`, { plan: PLAN }).expect(200);
  assert.match(preview.text, /VAL-001/);
  assert.equal(await Task.countDocuments({ 'externalRef.planId': 'VAL-2027' }), 0); // preview writes nothing
  await mgr.post(`${P(w.alpha)}/tasks/import/confirm`, { plan: PLAN }).expect(200);

  const tasks = await Task.find({ 'externalRef.planId': 'VAL-2027' }).sort({ ticketNumber: 1 }).lean();
  assert.equal(tasks.length, 2);
  assert.ok(tasks.every(t => t.status === 'draft' && t.ticketNumber));
  assert.ok(tasks[1].dependsOn[0].equals(tasks[0]._id));
  assert.equal(tasks[0].acceptanceCriteria.length, 2);

  await importPlan(mgr, PLAN);
  assert.equal(await Task.countDocuments({ 'externalRef.planId': 'VAL-2027' }), 2);
});

test('revision update changes drafts but not started work; older revisions conflict', async () => {
  const mgr = await login(app, w.u.manager);
  await importPlan(mgr, PLAN);
  await Task.updateOne({ 'externalRef.externalId': 'VAL-002' }, { $set: { status: 'in_progress' } });

  const r2 = PLAN.replace('Revision: 1', 'Revision: 2').replace('Validate activity proof', 'Validate activity proof v2').replace('Document the proof rules', 'Docs v2');
  const res = await importPlan(mgr, r2);
  assert.equal(res.status, 200);
  assert.equal((await Task.findOne({ 'externalRef.externalId': 'VAL-001' })).title, 'Validate activity proof v2');
  assert.equal((await Task.findOne({ 'externalRef.externalId': 'VAL-002' })).title, 'Document the proof rules');

  const old = await mgr.post(`${P(w.alpha)}/tasks/import/preview`, { plan: PLAN.replace('Validate activity proof', 'Stale title') });
  assert.match(old.text, /newer revision/);
});

test('confirm rejects text that differs from the preview', async () => {
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(w.alpha)}/tasks/import/preview`, { plan: PLAN }).expect(200);
  const res = await mgr.post(`${P(w.alpha)}/tasks/import/confirm`, { plan: PLAN + '\n### VAL-003 Sneaky extra' });
  assert.equal(res.status, 302);
  assert.equal(await Task.countDocuments({ 'externalRef.planId': 'VAL-2027' }), 0);
});

test('cycles and unknown dependencies block the import', async () => {
  const mgr = await login(app, w.u.manager);
  const cyc = 'Plan ID: C1\n### C-1 One\nDepends on: C-2\n### C-2 Two\nDepends on: C-1';
  assert.match((await mgr.post(`${P(w.alpha)}/tasks/import/preview`, { plan: cyc })).text, /Dependency cycle/);
  await mgr.post(`${P(w.alpha)}/tasks/import/confirm`, { plan: cyc });
  const unk = 'Plan ID: U1\n### U-1 One\nDepends on: NOPE-9';
  assert.match((await mgr.post(`${P(w.alpha)}/tasks/import/preview`, { plan: unk })).text, /Unknown dependency/);
  await mgr.post(`${P(w.alpha)}/tasks/import/confirm`, { plan: unk });
  assert.equal(await Task.countDocuments({ 'externalRef.planId': { $in: ['C1', 'U1'] } }), 0);
});

test('members cannot import plans', async () => {
  const dev = await login(app, w.u.dev);
  await dev.post(`${P(w.alpha)}/tasks/import/preview`, { plan: PLAN }).expect(403);
  await dev.post(`${P(w.alpha)}/tasks/import/confirm`, { plan: PLAN }).expect(403);
});

test('Markdown export round-trips through the parser', async () => {
  const mgr = await login(app, w.u.manager);
  await importPlan(mgr, PLAN);
  const md = (await mgr.get(`${P(w.alpha)}/tasks/export.md`).expect(200)).text;
  const out = parsePlan(md);
  assert.deepEqual(out.errors, []);
  assert.ok(out.tasks.some(t => t.title === 'Validate activity proof'));
  assert.equal(writePlan(out.plan, out.tasks).length > 0, true);
});

test('CSV export neutralizes spreadsheet formulas', async () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  for (const p of ['+1', '-1', '@SUM(A1)', '\tx', '\rx']) assert.ok(csvCell(p).startsWith(`"'`), p);
  assert.equal(csvCell('plain'), '"plain"');
  await Task.updateOne({ _id: w.t.open._id }, { $set: { title: '=cmd|calc' } });
  const mgr = await login(app, w.u.manager);
  const csv = (await mgr.get(`${P(w.alpha)}/tasks/export.csv`).expect(200)).text;
  assert.match(csv, /"'=cmd\|calc"/);
  assert.match(csv, /ALP-1/);
});
