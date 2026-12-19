// jobs/dueDateReminder loads emailService, which builds a Resend client at require time.
process.env.RESEND_API_KEY = process.env.RESEND_API_KEY || 're_test_dummy';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const express = require('express');
const request = require('supertest');

const { healthRouter } = require('../routes/healthRoutes');
const { acquireJobLock, jobKey } = require('../utils/jobLock');
const { createShutdown } = require('../utils/shutdown');
const { tomorrowUtcRange } = require('../jobs/dueDateReminder');
const { checkRole } = require('../middleware/authMiddleware');
const { can, isSystemAdmin, normalizeRole } = require('../utils/roles');

/* ── /healthz ── */

test('GET /healthz returns 200 when MongoDB is connected', async () => {
  const app = express().use(healthRouter({ getState: () => 1 }));
  const res = await request(app).get('/healthz').expect(200);
  assert.deepEqual(res.body, { status: 'ok' });
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('GET /healthz returns 503 when MongoDB is not connected', async () => {
  for (const state of [0, 2, 3]) {
    const app = express().use(healthRouter({ getState: () => state }));
    const res = await request(app).get('/healthz').expect(503);
    assert.deepEqual(res.body, { status: 'unavailable' });
  }
});

/* ── Cron job lock ── */

function fakeJobRunModel() {
  const ids = new Set();
  return {
    ids,
    async create({ _id }) {
      if (ids.has(_id)) { const err = new Error('E11000 duplicate key'); err.code = 11000; throw err; }
      ids.add(_id);
    }
  };
}

test('acquireJobLock lets only the first caller run a job per UTC day', async () => {
  const Model = fakeJobRunModel();
  const day = new Date('2026-12-07T08:00:00Z');
  assert.equal(await acquireJobLock('weeklyReport', day, Model), true);
  assert.equal(await acquireJobLock('weeklyReport', day, Model), false);
  assert.equal(await acquireJobLock('dueDateReminder', day, Model), true);
  assert.equal(await acquireJobLock('weeklyReport', new Date('2026-12-08T08:00:00Z'), Model), true);
  assert.ok(Model.ids.has('weeklyReport:2026-12-07'));
});

test('acquireJobLock rethrows errors other than duplicate key', async () => {
  const Model = { async create() { throw new Error('network down'); } };
  await assert.rejects(acquireJobLock('x', new Date(), Model), /network down/);
});

test('jobKey uses the UTC date', () => {
  assert.equal(jobKey('a', new Date('2026-12-31T23:30:00-05:00')), 'a:2027-01-01');
});

/* ── Due-date window ── */

test('tomorrowUtcRange covers the whole next UTC day, across month and year ends', () => {
  const r1 = tomorrowUtcRange(new Date('2026-12-31T08:00:00Z'));
  assert.equal(r1.start.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(r1.end.toISOString(), '2027-01-01T23:59:59.999Z');

  const r2 = tomorrowUtcRange(new Date('2026-02-28T08:00:00Z'));
  assert.equal(r2.start.toISOString(), '2026-03-01T00:00:00.000Z');

  // A date-only due date ("2027-01-01" → UTC midnight) falls inside the window.
  const due = new Date('2027-01-01');
  assert.ok(due >= r1.start && due <= r1.end);
});

/* ── Graceful shutdown ── */

function fakes() {
  const calls = [];
  return {
    calls,
    tasks: [{ stop: () => calls.push('task1') }, { stop: () => calls.push('task2') }],
    server: { close(cb) { calls.push('server'); setImmediate(cb); } },
    disconnect: async () => { calls.push('db'); },
    exit: code => calls.push(`exit:${code}`)
  };
}

test('shutdown stops jobs, closes the server, disconnects, then exits 0', async () => {
  const f = fakes();
  const shutdown = createShutdown({ getServer: () => f.server, tasks: f.tasks, disconnect: f.disconnect, exit: f.exit, log: () => {} });
  await shutdown('SIGTERM');
  assert.deepEqual(f.calls, ['task1', 'task2', 'server', 'db', 'exit:0']);
});

test('shutdown runs only once for repeated signals', async () => {
  const f = fakes();
  const shutdown = createShutdown({ getServer: () => f.server, tasks: f.tasks, disconnect: f.disconnect, exit: f.exit, log: () => {} });
  await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
  assert.equal(f.calls.filter(c => c.startsWith('exit')).length, 1);
});

test('shutdown works before the server has started', async () => {
  const f = fakes();
  const shutdown = createShutdown({ getServer: () => null, tasks: [], disconnect: f.disconnect, exit: f.exit, log: () => {} });
  await shutdown('SIGTERM');
  assert.deepEqual(f.calls, ['db', 'exit:0']);
});

test('shutdown forces exit 1 when closing hangs', async () => {
  const f = fakes();
  const hanging = { close() { /* never calls back */ } };
  const shutdown = createShutdown({ getServer: () => hanging, tasks: [], disconnect: f.disconnect, exit: f.exit, timeoutMs: 20, log: () => {} });
  shutdown('SIGTERM');
  await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(f.calls, ['exit:1']);
});

/* ── Role checks ── */

function runCheckRole(mw, user) {
  return new Promise(resolve => {
    const req = { user };
    const res = {
      status(code) { this.code = code; return this; },
      render() { resolve(this.code); },
      redirect(to) { resolve(`redirect:${to}`); }
    };
    mw(req, res, () => resolve('next'));
  });
}

test('checkRole allows listed roles, accepts legacy names and blocks others', async () => {
  const managersOnly = checkRole('manager');
  assert.equal(await runCheckRole(managersOnly, { globalRole: 'manager' }), 'next');
  assert.equal(await runCheckRole(managersOnly, { globalRole: 'project_lead' }), 'next');
  assert.equal(await runCheckRole(managersOnly, { globalRole: 'member' }), 403);
  assert.equal(await runCheckRole(managersOnly, { globalRole: 'viewer' }), 403);
  assert.equal(await runCheckRole(managersOnly, { globalRole: 'member', systemRole: 'system_admin' }), 'next');
  assert.equal(await runCheckRole(managersOnly, null), 'redirect:/login');
});

test('can() and isSystemAdmin() follow the permission table', () => {
  assert.equal(normalizeRole('developer'), 'member');
  assert.equal(can('member', 'task:create'), true);
  assert.equal(can('viewer', 'task:create'), false);
  assert.equal(can('developer', 'task:approve'), false);
  assert.equal(can('quality_manager', 'task:approve'), true);
  assert.equal(can('manager', 'admin:settings'), false);
  assert.equal(can('system_admin', 'admin:settings'), true);
  assert.equal(isSystemAdmin({ globalRole: 'super_admin' }), true);
  assert.equal(isSystemAdmin({ globalRole: 'manager', systemRole: 'user' }), false);
});

/* ── server.js wiring ── */

test('app.js mounts /healthz before sessions; server.js waits for MongoDB before listening', () => {
  // Middleware moved from server.js into app.js (createApp) so tests can build the real app.
  const appSrc = require('fs').readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.ok(appSrc.indexOf('app.use(healthRouter())') < appSrc.indexOf('app.use(morgan('));
  assert.ok(appSrc.indexOf('app.use(healthRouter())') < appSrc.indexOf('app.use(session('));
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(src, /clientPromise: dbReady/);
  assert.doesNotMatch(src, /mongoUrl:/);
  assert.match(src, /await dbReady;\s*\n\s*server = app\.listen/);
  assert.match(src, /process\.on\('SIGTERM'/);
});

test('createApp: /healthz answers without creating a session cookie', async () => {
  require('./helpers/env'); // stub service credentials; never real ones
  const { createApp } = require('../app');
  const session = require('express-session');
  const app = createApp({ sessionStore: new session.MemoryStore(), logRequests: false });
  const res = await request(app).get('/healthz');
  assert.ok([200, 503].includes(res.status));
  assert.equal(res.headers['set-cookie'], undefined);
});
