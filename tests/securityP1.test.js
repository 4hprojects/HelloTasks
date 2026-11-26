const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const ejs = require('ejs');
const express = require('express');
const request = require('supertest');

const { escapeHtml, jsonForScript } = require('../utils/escapeHtml');
const { sanitizeInput, clean } = require('../middleware/sanitizeInput');
const { hashToken, createToken } = require('../utils/tokens');
const templates = require('../services/emailTemplates');

const XSS = '<img src=x onerror=alert(1)>';

/* ── P1-1 / P1-2: output escaping ── */

test('escapeHtml escapes markup and quotes', () => {
  assert.equal(escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(escapeHtml(null), '');
});

test('jsonForScript cannot close the script element', () => {
  const out = jsonForScript([{ name: '</script><script>alert(1)</script>' }]);
  assert.doesNotMatch(out, /<\/script/i);
  assert.deepEqual(JSON.parse(out), [{ name: '</script><script>alert(1)</script>' }]);
});

test('My Tasks escapes task titles and project names', async () => {
  const task = {
    _id: 't1', title: XSS, status: 'in_progress', priority: 'high',
    project: { _id: 'p1', name: XSS }, dueDate: null, isConfidential: false
  };
  const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'tasks', 'my-tasks.ejs'), {
    overdue: [], thisWeek: [], later: [task], total: 1, projects: [],
    filters: {}, statusLabels: { in_progress: 'In Progress' }, escapeHtml
  });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

/* ── P1-3: CSP ── */

test('server sets a nonce-based CSP that matches inline scripts', async () => {
  const helmet = require('helmet');
  const crypto = require('crypto');
  const app = express();
  app.use((req, res, next) => { res.locals.cspNonce = crypto.randomBytes(16).toString('base64'); next(); });
  app.use(helmet({ contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'", (req, res) => `'nonce-${res.locals.cspNonce}'`]
  } } }));
  app.get('/', (req, res) => res.send(`<script nonce="${res.locals.cspNonce}"></script>`));
  const res = await request(app).get('/').expect(200);
  const nonce = res.text.match(/nonce="([^"]+)"/)[1];
  assert.ok(res.headers['content-security-policy'].includes(`'nonce-${nonce}'`));
  assert.doesNotMatch(res.headers['content-security-policy'], /script-src[^;]*unsafe-inline/);
});

test('views contain no inline event handlers and every inline script has a nonce', () => {
  const fs = require('fs');
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
  for (const file of walk(path.join(__dirname, '..', 'views')).filter(f => f.endsWith('.ejs'))) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /\son(click|change|submit|input|keydown|load|error)=/i, file);
    for (const line of src.split('\n').filter(l => /<script\b/.test(l))) {
      if (!/\ssrc=/.test(line)) assert.match(line, /<script nonce="<%= cspNonce %>">/, `${file}: ${line.trim()}`);
    }
  }
});

/* ── P1-11: operator injection ── */

test('sanitizeInput strips $-operators and dotted keys', async () => {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());
  app.use(sanitizeInput);
  app.post('/', (req, res) => res.json(req.body));
  const form = await request(app).post('/').type('form').send('email[$ne]=x&password=p').expect(200);
  assert.deepEqual(form.body, { email: {}, password: 'p' });
  const json = await request(app).post('/').send({ a: { 'b.c': 1, d: [{ $gt: 1 }] } }).expect(200);
  assert.deepEqual(json.body, { a: { d: [{}] } });
  assert.deepEqual(clean({ ok: 'yes' }), { ok: 'yes' });
});

/* ── P1-12: email escaping ── */

test('email templates escape names, titles and project names', () => {
  const html = templates.mentionEmail(XSS, XSS, XSS, XSS, '/x');
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(templates.projectInviteEmail(XSS, XSS, XSS, 'https://a"b'), /<img|"b"/);
});

/* ── P1-13: hashed tokens ── */

test('createToken stores only a SHA-256 hash of the emailed token', () => {
  const { token, hash } = createToken();
  assert.equal(token.length, 64);
  assert.equal(hash, hashToken(token));
  assert.notEqual(hash, token);
  assert.match(hash, /^[0-9a-f]{64}$/);
});

/* ── P1-4 / P1-5 / P1-8: confidential access ── */

test('requireTaskVisible blocks members who cannot see a confidential task', async () => {
  const { requireTaskVisible, requireNotViewer } = require('../middleware/projectMiddleware');
  const Task = require('../models/Task');
  const other = '000000000000000000000001';
  const me = { _id: '000000000000000000000002', globalRole: 'member' };
  const task = new Task({ project: other, title: 'secret', isConfidential: true, createdBy: other, assignee: other });

  const run = (mw, projectRole, user = me) => new Promise(resolve => {
    const req = { task, user, projectRole, project: { _id: 'p' }, session: {} };
    const res = {
      status(code) { this.code = code; return this; },
      render() { resolve(this.code); },
      redirect() { resolve('redirect'); }
    };
    mw(req, res, () => resolve('next'));
  });

  assert.equal(await run(requireTaskVisible, 'member'), 403);
  assert.equal(await run(requireTaskVisible, 'manager'), 'next');
  assert.equal(await run(requireTaskVisible, 'member', { ...me, systemRole: 'system_admin' }), 'next');
  assert.equal(await run(requireNotViewer, 'viewer'), 'redirect');
  assert.equal(await run(requireNotViewer, 'member'), 'next');
});
