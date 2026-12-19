/**
 * Phase 6/7 (HT-P06, HT-P07-003): token API, agent checkpoints, webhooks.
 * All integrations are flag-gated; external services are never contacted.
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const request = require('supertest');
const { startDb, stopDb, clearDb } = require('./helpers/testDb');
const { buildWorld, login } = require('./helpers/fixtures');
const makeApp = require('./helpers/app');
const Task = require('../models/Task');
const Project = require('../models/Project');
const ApiToken = require('../models/ApiToken');
const AgentCheckpoint = require('../models/AgentCheckpoint');
const IntegrationEvent = require('../models/IntegrationEvent');
const { verifyHelloSignature, ticketNumbersIn } = require('../services/webhooks');

let app, w;
const FLAGS = ['FEATURE_API', 'FEATURE_GITHUB', 'GITHUB_WEBHOOK_SECRET', 'FEATURE_HELLO_INTAKE', 'HELLO_INTAKE_SECRET'];
before(async () => { await startDb(); app = makeApp(); });
after(async () => { FLAGS.forEach(f => delete process.env[f]); await stopDb(); });
beforeEach(async () => {
  FLAGS.forEach(f => delete process.env[f]);
  await clearDb(); w = await buildWorld();
});

const P = (p) => `/projects/${p._id}`;

async function makeToken(user = w.u.manager, scopes = ['tasks:read', 'tasks:write', 'evidence:write', 'checkpoints:write']) {
  process.env.FEATURE_API = 'true';
  const mgr = await login(app, user);
  const res = await mgr.post(`${P(w.alpha)}/tokens`, { name: 'codex-agent', scopes, days: '7' }).expect(200);
  const m = res.text.match(/(ht_[a-f0-9]{64})/);
  assert.ok(m, 'token value shown once');
  return m[1];
}
const api = (token) => ({
  get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', `Bearer ${token}`),
  post: (url, body = {}) => request(app).post(`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body),
});

test('API is off by default (404) and token pages are hidden', async () => {
  await request(app).get('/api/v1/me').expect(404);
  const mgr = await login(app, w.u.manager);
  await mgr.get(`${P(w.alpha)}/tokens`).expect(404);
});

test('tokens are stored hashed, need a valid bearer and expire/revoke', async () => {
  const token = await makeToken();
  const doc = await ApiToken.findOne().lean();
  assert.notEqual(doc.tokenHash, token);
  assert.equal(JSON.stringify(doc).includes(token), false);

  await request(app).get('/api/v1/me').expect(401);
  await request(app).get('/api/v1/me').set('Authorization', 'Bearer ht_' + '0'.repeat(64)).expect(401);
  const me = await api(token).get('/me').expect(200);
  assert.equal(me.body.project.key, 'ALP');

  await ApiToken.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  await api(token).get('/me').expect(401);
  await ApiToken.updateOne({}, { $set: { expiresAt: new Date(Date.now() + 86400000) } });
  const mgr = await login(app, w.u.manager);
  await mgr.post(`${P(w.alpha)}/tokens/${doc._id}/revoke`).expect(302);
  await api(token).get('/me').expect(401);
});

test('members cannot create tokens; token stops when its creator leaves the project', async () => {
  process.env.FEATURE_API = 'true';
  const dev = await login(app, w.u.dev);
  await dev.post(`${P(w.alpha)}/tokens`, { name: 'x', scopes: ['tasks:read'] }).expect(403);

  const token = await makeToken();
  await Project.updateOne({ _id: w.alpha._id }, { $pull: { members: { user: w.u.manager._id } } });
  await api(token).get('/me').expect(401);
});

test('scopes are enforced and confidential/other-project tasks are invisible', async () => {
  const token = await makeToken(w.u.manager, ['tasks:read']);
  const list = await api(token).get('/tasks').expect(200);
  const titles = list.body.tasks.map(t => t.title);
  assert.ok(titles.includes('Open alpha task'));
  assert.equal(titles.includes('Secret alpha plan'), false);
  assert.equal(titles.some(t => /Beta/.test(t)), false);

  await api(token).get('/tasks/ALP-1').expect(200);
  await api(token).get('/tasks/ALP-2').expect(404); // confidential
  await api(token).get(`/tasks/${w.t.betaOpen._id}`).expect(404);
  await api(token).get('/tasks/BET-1').expect(404);
  await api(token).post('/tasks/ALP-1/status', { status: 'blocked', note: 'x' }).expect(403);
  await api(token).post('/tasks/ALP-1/evidence', { url: 'https://x.test' }).expect(403);
});

test('an agent can submit work with evidence but can never approve or complete it', async () => {
  const token = await makeToken();
  const a = api(token);
  await a.post('/tasks/ALP-1/evidence', { kind: 'pull_request', url: 'https://github.com/x/y/pull/9', label: 'PR 9' }).expect(201);
  const dup = await a.post('/tasks/ALP-1/evidence', { url: 'https://github.com/x/y/pull/9' }).expect(200);
  assert.equal(dup.body.duplicate, true);
  await a.post('/tasks/ALP-1/evidence', { url: 'javascript:alert(1)' }).expect(400);

  await a.post('/tasks/ALP-1/status', { status: 'ready_for_review', note: 'Tests pass' }).expect(200);
  let t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.status, 'ready_for_review');
  assert.equal(t.submittedVia, 'agent:codex-agent');
  assert.match(t.statusHistory.at(-1).note, /\[agent:codex-agent\]/);

  for (const s of ['approved', 'completed', 'returned_for_refinement']) {
    await a.post('/tasks/ALP-1/status', { status: s, note: 'x' }).expect(403);
  }
  t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.status, 'ready_for_review');
});

test('claims are leases: one run at a time, expiring, and status changes respect them', async () => {
  const token = await makeToken();
  const a = api(token);
  await a.post('/tasks/ALP-1/claim', { runId: 'run-1', leaseSeconds: 600 }).expect(200);
  await a.post('/tasks/ALP-1/claim', { runId: 'run-2' }).expect(409);
  await a.post('/tasks/ALP-1/status', { status: 'blocked', note: 'x', runId: 'run-2' }).expect(409);
  await a.post('/tasks/ALP-1/release', { runId: 'run-2' }).expect(409);
  await Task.updateOne({ _id: w.t.open._id }, { $set: { 'agentLease.expiresAt': new Date(Date.now() - 1000) } });
  await a.post('/tasks/ALP-1/claim', { runId: 'run-2' }).expect(200);
  await a.post('/tasks/ALP-1/release', { runId: 'run-2' }).expect(200);
  // Parallel claims: exactly one wins.
  const results = await Promise.all(['r-a', 'r-b', 'r-c'].map(runId => a.post('/tasks/ALP-1/claim', { runId })));
  assert.equal(results.filter(r => r.status === 200).length, 1);
});

test('checkpoints upsert by run and show on the task page', async () => {
  const token = await makeToken();
  const a = api(token);
  await a.post('/checkpoints', { task: 'ALP-1', runId: 'run-7', status: 'in_progress', branch: 'feat/alp-1', commit: 'abc1234', summary: 'Halfway' }).expect(200);
  await a.post('/checkpoints', { task: 'ALP-1', runId: 'run-7', status: 'awaiting_owner', ownerAction: 'OA-009', summary: 'Need secret' }).expect(200);
  await a.post('/checkpoints', { task: 'ALP-1', runId: 'run-7', commit: 'not-hex!' }).expect(400);
  assert.equal(await AgentCheckpoint.countDocuments(), 1);
  const list = await a.get('/checkpoints?task=ALP-1').expect(200);
  assert.equal(list.body.checkpoints[0].status, 'awaiting_owner');
  const mgr = await login(app, w.u.manager);
  assert.match((await mgr.get(`${P(w.alpha)}/tasks/${w.t.open._id}`)).text, /run-7/);
});

/* ── Webhooks ── */

const ghSign = (secret, body) => 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
function github(body, { secret = 'gh-secret', delivery = 'deliv-0001', event = 'pull_request', sig } = {}) {
  const raw = JSON.stringify(body);
  return request(app).post('/api/v1/webhooks/github').set('Content-Type', 'application/json')
    .set('X-GitHub-Event', event).set('X-GitHub-Delivery', delivery)
    .set('X-Hub-Signature-256', sig || ghSign(secret, raw)).send(raw);
}
const prBody = { repository: { full_name: 'Acme/Alpha' }, pull_request: { number: 4, title: 'ALP-1 fix proof check', html_url: 'https://github.com/acme/alpha/pull/4', state: 'open', head: { ref: 'feat/ALP-1' } } };

test('GitHub webhook: off by default, verifies signature, links PR evidence once, never approves', async () => {
  await github(prBody).expect(404);
  process.env.FEATURE_GITHUB = 'true';
  process.env.GITHUB_WEBHOOK_SECRET = 'gh-secret';
  await Project.updateOne({ _id: w.alpha._id }, { $set: { githubRepo: 'acme/alpha' } });

  await github(prBody, { sig: 'sha256=' + '0'.repeat(64) }).expect(401);
  const ok = await github(prBody).expect(200);
  assert.equal(ok.body.linked, 1);
  const replay = await github(prBody).expect(200);
  assert.equal(replay.body.duplicate, true);

  const t = await Task.findById(w.t.open._id).lean();
  assert.equal(t.evidence.filter(e => e.source === 'github').length, 1);
  assert.equal(t.status, 'in_progress');
  assert.equal(await IntegrationEvent.countDocuments({ provider: 'github' }), 1);

  // Unmapped repo is recorded and ignored.
  const other = await github({ ...prBody, repository: { full_name: 'evil/repo' } }, { delivery: 'deliv-0002' }).expect(202);
  assert.equal(other.body.ignored, true);
});

test('GitHub webhook does not link confidential tasks from other projects by ticket text', async () => {
  process.env.FEATURE_GITHUB = 'true';
  process.env.GITHUB_WEBHOOK_SECRET = 'gh-secret';
  await Project.updateOne({ _id: w.alpha._id }, { $set: { githubRepo: 'acme/alpha' } });
  const body = { ...prBody, pull_request: { ...prBody.pull_request, title: 'BET-1 and BET-2', head: { ref: 'feat/bet-1' } } };
  const res = await github(body, { delivery: 'deliv-0003' }).expect(200);
  assert.equal(res.body.linked, 0);
  assert.deepEqual(ticketNumbersIn('ALP-1, alp-2 and XALP-3 ALP-1', 'ALP'), [1, 2]);
});

const helloSign = (secret, ts, raw) => 'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
function hello(body, { secret = 'hello-secret', id = 'evt-000001', ts = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify(body);
  return request(app).post('/api/v1/webhooks/hello/hellodeploy').set('Content-Type', 'application/json')
    .set('X-Hello-Timestamp', String(ts)).set('X-Hello-Event-Id', id).set('X-Hello-Signature', helloSign(secret, ts, raw)).send(raw);
}
const failed = { event: 'deployment.failed', project: 'ALP', externalId: 'dep-42', title: 'Deploy failed: build error', severity: 'high', url: 'https://deploy.example.test/d/42' };

test('Hello intake: signed, fresh, mapped by key + allowed source, creates one draft task', async () => {
  await hello(failed).expect(404);
  process.env.FEATURE_HELLO_INTAKE = 'true';
  process.env.HELLO_INTAKE_SECRET = 'hello-secret';

  await hello(failed).expect(422); // project has not allowed this source
  await Project.updateOne({ _id: w.alpha._id }, { $set: { intakeSources: ['hellodeploy'] } });
  await hello(failed, { secret: 'wrong' }).expect(401);
  await hello(failed, { ts: Math.floor(Date.now() / 1000) - 3600 }).expect(401);

  const r = await hello(failed).expect(201);
  assert.equal(r.body.ticket, 'ALP-3');
  await hello(failed).expect(200); // same event id: duplicate
  const again = await hello(failed, { id: 'evt-000002' }).expect(200); // new event, same externalId: no new task
  assert.equal(again.body.created, false);
  const tasks = await Task.find({ 'externalRef.externalId': 'dep-42' }).lean();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].status, 'draft');
  assert.equal(tasks[0].type, 'deployment');
  assert.equal(tasks[0].priority, 'high');
});

test('Hello signature helper rejects bad timestamps', () => {
  const raw = Buffer.from('{}');
  const ts = Math.floor(Date.now() / 1000);
  assert.equal(verifyHelloSignature('s', raw, ts, helloSign('s', ts, '{}')), true);
  assert.equal(verifyHelloSignature('s', raw, 'abc', helloSign('s', ts, '{}')), false);
  assert.equal(verifyHelloSignature('', raw, ts, helloSign('', ts, '{}')), false);
});
