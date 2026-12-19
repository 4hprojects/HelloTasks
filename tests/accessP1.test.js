/**
 * Phase 1 (HT-P01): authorization, confidentiality and auth hardening,
 * exercised through the real app on a disposable MongoDB.
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, clearDb } = require('./helpers/testDb');
const { buildWorld, login, csrfFrom, PASSWORD } = require('./helpers/fixtures');
const makeApp = require('./helpers/app');
const request = require('supertest');
const User = require('../models/User');
const Task = require('../models/Task');
const Project = require('../models/Project');
const AppSetting = require('../models/AppSetting');
const Comment = require('../models/Comment');
const Notification = require('../models/Notification');
const { outbox } = require('../services/emailService');

let app, w;
before(async () => { await startDb(); app = makeApp(); });
after(stopDb);
beforeEach(async () => { await clearDb(); outbox.length = 0; w = await buildWorld(); });

const P = (p) => `/projects/${p._id}`;

test('F-01: /tasks?projectId cannot reach a project the user is not in', async () => {
  const dev = await login(app, w.u.dev);
  const res = await dev.get(`/tasks?projectId=${w.beta._id}`).expect(200);
  assert.doesNotMatch(res.text, /Beta public task/);
  assert.doesNotMatch(res.text, /Beta private roadmap/);
});

test('F-02: /tasks hides confidential tasks from members who cannot see them', async () => {
  const dev = await login(app, w.u.dev);
  const res = await dev.get('/tasks').expect(200);
  assert.match(res.text, /Open alpha task/);
  assert.doesNotMatch(res.text, /Secret alpha plan/);

  const assignee = await login(app, w.u.dev2);
  assert.match((await assignee.get('/tasks')).text, /Secret alpha plan/);
  const qa = await login(app, w.u.qa);
  assert.match((await qa.get('/tasks')).text, /Secret alpha plan/);
});

test('confidential task: locked for other members on detail, list, kanban, export and search', async () => {
  const dev = await login(app, w.u.dev);
  const detail = await dev.get(`${P(w.alpha)}/tasks/${w.t.secret._id}`);
  assert.doesNotMatch(detail.text, /Secret alpha plan/);
  assert.match(detail.text, /Confidential/);
  for (const url of [`${P(w.alpha)}/tasks`, `${P(w.alpha)}/kanban`, `${P(w.alpha)}/tasks/export.csv`, `${P(w.alpha)}/tasks/export.md`, `${P(w.alpha)}/tasks/export.json`, `/tasks?search=Secret`]) {
    const r = await dev.get(url);
    assert.equal(r.status, 200, url);
    assert.doesNotMatch(r.text, /Secret alpha plan/, url);
  }
  // Writes are blocked too.
  await dev.post(`${P(w.alpha)}/tasks/${w.t.secret._id}/comments`, { content: 'hi' }).expect(403);
  await dev.post(`${P(w.alpha)}/tasks/${w.t.secret._id}/evidence`, { url: 'https://example.com' }).expect(403);
  await dev.post(`${P(w.alpha)}/tasks/${w.t.secret._id}/duplicate`).expect(403);
});

test('F-19: the assignee of a confidential task can open it (populated assignee check)', async () => {
  const assignee = await login(app, w.u.dev2);
  const res = await assignee.get(`${P(w.alpha)}/tasks/${w.t.secret._id}`).expect(200);
  assert.match(res.text, /Secret alpha plan/);
});

test('non-members get 403 on project pages and task URLs; IDs cannot cross projects', async () => {
  const out = await login(app, w.u.outsider);
  await out.get(P(w.alpha)).expect(403);
  await out.get(`${P(w.alpha)}/tasks`).expect(403);
  await out.get(`${P(w.alpha)}/tasks/${w.t.open._id}`).expect(403);
  // A Beta task ID under the Alpha URL is not found for an Alpha member.
  const mgr = await login(app, w.u.manager);
  await mgr.get(`${P(w.alpha)}/tasks/${w.t.betaOpen._id}`).expect(404);
});

test('F-13: a workspace manager cannot manage a project they are not a member of', async () => {
  const out = await login(app, w.u.outsider); // globalRole manager, not in Alpha
  await out.post(`${P(w.alpha)}/members`, { userId: w.u.outsider._id.toString(), role: 'manager' }).expect(403);
  const alpha = await Project.findById(w.alpha._id).lean();
  assert.equal(alpha.members.some(m => m.user.equals(w.u.outsider._id)), false);
});

test('project delete is system-admin only; managers can archive', async () => {
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(w.alpha)}/delete`).expect(403);
  assert.ok(await Project.exists({ _id: w.alpha._id }));
  const admin = await login(app, w.u.admin);
  await admin.post(`${P(w.beta)}/delete`).expect(302);
  assert.equal(await Project.exists({ _id: w.beta._id }), null);
});

test('viewers cannot create, comment or change status', async () => {
  const v = await login(app, w.u.viewer);
  const before = await Task.countDocuments();
  await v.post(`${P(w.alpha)}/tasks`, { title: 'viewer task' }).expect(302);
  assert.equal(await Task.countDocuments(), before);
  await v.post(`${P(w.alpha)}/tasks/${w.t.open._id}/comments`, { content: 'x' }).expect(302);
  assert.equal(await Comment.countDocuments(), 0);
  const r = await v.xhr(`${P(w.alpha)}/tasks/${w.t.open._id}/status`, { newStatus: 'ready_for_review', note: 'x' });
  assert.equal(r.status, 403);
  assert.equal((await Task.findById(w.t.open._id)).status, 'in_progress');
});

test('F-12: viewers cannot be assigned; members can only assign themselves', async () => {
  const mgr = await login(app, w.u.manager);
  const r = await mgr.post(`${P(w.alpha)}/tasks`, { title: 'For viewer', assigneeId: w.u.viewer._id.toString() });
  assert.equal(r.status, 422);
  assert.equal(await Task.exists({ title: 'For viewer' }), null);

  const dev = await login(app, w.u.dev);
  assert.equal((await dev.post(`${P(w.alpha)}/tasks`, { title: 'For dev2', assigneeId: w.u.dev2._id.toString() })).status, 422);
  await dev.post(`${P(w.alpha)}/tasks`, { title: 'For me', assigneeId: w.u.dev._id.toString() }).expect(302);
  const mine = await Task.findOne({ title: 'For me' });
  assert.ok(mine.assignee.equals(w.u.dev._id));
  assert.equal(mine.status, 'assigned');
});

test('F-08: search input is treated as text, not as a regular expression', async () => {
  const mgr = await login(app, w.u.manager);
  await Task.create({ project: w.alpha._id, title: 'a+b (literal)', createdBy: w.u.manager._id, ticketNumber: 50 });
  const literal = await mgr.get(`${P(w.alpha)}/tasks?search=${encodeURIComponent('a+b (')}`).expect(200);
  assert.match(literal.text, /a\+b \(literal\)/);
  const evil = await mgr.get(`/tasks?search=${encodeURIComponent('(a+)+$')}`).expect(200);
  assert.doesNotMatch(evil.text, /Open alpha task/);
});

test('F-11: suspending a user ends their existing session', async () => {
  const dev = await login(app, w.u.dev);
  await dev.get('/dashboard').expect(200);
  await User.updateOne({ _id: w.u.dev._id }, { $set: { accountStatus: 'suspended' } });
  const res = await dev.get('/dashboard');
  assert.equal(res.status, 302);
  assert.match(res.headers.location, /login/);
});

test('F-10: registration is closed without an explicit setting; open only when enabled', async () => {
  await AppSetting.deleteMany({});
  const agent = request.agent(app);
  let csrf = csrfFrom((await agent.get('/register')).text);
  await agent.post('/register').type('form').send({ _csrf: csrf, firstName: 'New', lastName: 'Person', email: 'new@example.test', password: 'longenough1' });
  assert.equal(await User.exists({ email: 'new@example.test' }), null);

  await AppSetting.create({ _id: 'app', openRegistration: true });
  csrf = csrfFrom((await agent.get('/register')).text);
  await agent.post('/register').type('form').send({ _csrf: csrf, firstName: 'New', lastName: 'Person', email: 'new@example.test', password: 'longenough1' });
  const u = await User.findOne({ email: 'new@example.test' });
  assert.equal(u.accountStatus, 'pending');
});

test('F-09: auth rate limiting is on when no settings record exists', async () => {
  await AppSetting.deleteMany({});
  const agent = request.agent(app);
  const csrf = csrfFrom((await agent.get('/login')).text);
  let limited = false;
  for (let i = 0; i < 22; i++) {
    const r = await agent.post('/login').type('form').send({ _csrf: csrf, email: 'nobody@example.test', password: 'wrong' });
    if (r.status === 429) { limited = true; break; }
  }
  assert.ok(limited, 'expected HTTP 429 after repeated attempts');
});

test('login works; wrong password does not create a session', async () => {
  const agent = request.agent(app);
  const csrf = csrfFrom((await agent.get('/login')).text);
  const bad = await agent.post('/login').type('form').send({ _csrf: csrf, email: w.u.dev.email, password: 'nope' });
  assert.match(bad.headers.location || '', /login/);
  assert.equal((await agent.get('/dashboard')).status, 302);
  await login(app, w.u.dev);
  assert.ok(PASSWORD);
});

test('F-15/F-16: mentions are saved in-app, and people who cannot see the task are not told about it', async () => {
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(w.alpha)}/tasks/${w.t.open._id}/comments`, { content: 'Hey @Quinn QA please look' }).expect(302);
  assert.equal(await Notification.countDocuments({ recipient: w.u.qa._id, type: 'task_mention' }), 1);

  // Dana (member, not assignee/creator) cannot see the confidential task: no notice, no email.
  const beforeN = await Notification.countDocuments({ recipient: w.u.dev._id });
  const beforeE = outbox.filter(m => m.to === w.u.dev.email).length;
  await mgr.post(`${P(w.alpha)}/tasks/${w.t.secret._id}/comments`, { content: 'cc @Dana Dev' }).expect(302);
  assert.equal(await Notification.countDocuments({ recipient: w.u.dev._id }), beforeN);
  assert.equal(outbox.filter(m => m.to === w.u.dev.email).length, beforeE);
  assert.equal(await Notification.countDocuments({ recipient: w.u.dev._id, message: /Secret/ }), 0);
});

test('CSRF: state-changing requests without the token are rejected', async () => {
  const mgr = await login(app, w.u.manager);
  await mgr.agent.post(`${P(w.alpha)}/tasks`).type('form').send({ title: 'no csrf' });
  assert.equal(await Task.exists({ title: 'no csrf' }), null);
});
