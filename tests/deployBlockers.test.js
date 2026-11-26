const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const express = require('express');
const session = require('express-session');
const layouts = require('express-ejs-layouts');
const mongoose = require('mongoose');
const request = require('supertest');

const { forwardedProto } = require('../middleware/forwardedProto');
const { errorHandler } = require('../middleware/errorHandler');
const asyncHandler = require('../utils/asyncHandler');
const { generateToken, verifyCsrf } = require('../utils/csrf');

function baseApp() {
  const app = express();
  app.set('trust proxy', 2);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(layouts);
  app.set('layout', 'layouts/main');
  app.use((req, res, next) => {
    res.locals.user = null; res.locals.flash = {}; res.locals.currentPath = req.path; res.locals.unreadCount = 0;
    next();
  });
  return app;
}

/* ── Proxy / HTTPS (P0-1, P0-2) ── */

function proxyApp({ production }) {
  const app = baseApp();
  app.use(forwardedProto({ production }));
  app.use(session({
    secret: 'test', resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: true }
  }));
  app.get('/login', (req, res) => {
    req.session.userId = 'u1';
    res.json({ secure: req.secure, ip: req.ip, protocol: req.protocol });
  });
  return app;
}

test('CF-Visitor https overrides Nginx X-Forwarded-Proto http and sets Secure cookie', async () => {
  const res = await request(proxyApp({ production: true }))
    .get('/login')
    .set('X-Forwarded-Proto', 'http')
    .set('CF-Visitor', '{"scheme":"https"}')
    .expect(200);
  assert.equal(res.body.secure, true);
  const cookie = (res.headers['set-cookie'] || []).join(';');
  assert.match(cookie, /connect\.sid=/);
  assert.match(cookie, /Secure/);
});

test('CF-Visitor http redirects to https in production', async () => {
  const res = await request(proxyApp({ production: true }))
    .get('/login?x=1')
    .set('Host', 'hellotasks.online')
    .set('CF-Visitor', '{"scheme":"http"}')
    .expect(301);
  assert.equal(res.headers.location, 'https://hellotasks.online/login?x=1');
});

test('requests without CF-Visitor (health checks) are not redirected', async () => {
  await request(proxyApp({ production: true }))
    .get('/login')
    .set('X-Forwarded-Proto', 'http')
    .expect(200);
});

test('malformed CF-Visitor is ignored', async () => {
  await request(proxyApp({ production: true }))
    .get('/login')
    .set('CF-Visitor', 'not json')
    .expect(200);
});

test('trust proxy 2 resolves the visitor IP behind Cloudflare + Nginx', async () => {
  const res = await request(proxyApp({ production: false }))
    .get('/login')
    .set('X-Forwarded-For', '203.0.113.7, 172.68.1.1')
    .expect(200);
  assert.equal(res.body.ip, '203.0.113.7');
});

/* ── Async errors (P0-3) ── */

function errorApp() {
  const app = baseApp();
  app.get('/boom', asyncHandler(async () => { throw new Error('boom'); }));
  app.get('/projects/:id', asyncHandler(async (req) => {
    // Same error Mongoose raises for a malformed ObjectId.
    throw new mongoose.Error.CastError('ObjectId', req.params.id, '_id');
  }));
  app.use(errorHandler);
  return app;
}

test('rejected async handler returns 500 instead of crashing', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    await request(errorApp()).get('/boom').expect(500);
  } finally {
    console.error = original;
  }
});

test('malformed ObjectId returns 404', async () => {
  await request(errorApp()).get('/projects/abc').expect(404);
});

/* ── CSRF on multipart uploads (P0-6) ── */

function csrfApp() {
  const app = baseApp();
  app.use(express.urlencoded({ extended: true }));
  app.use(session({ secret: 'test', resave: false, saveUninitialized: true }));
  app.use(verifyCsrf);
  app.get('/token', (req, res) => res.json({ token: generateToken(req) }));
  app.post('/form', (req, res) => res.send('ok'));
  app.post('/upload', (req, res) => res.send('ok'));
  return app;
}

async function tokenAgent() {
  const agent = request.agent(csrfApp());
  const { body } = await agent.get('/token');
  return { agent, token: body.token };
}

test('multipart upload passes with token in query string', async () => {
  const { agent, token } = await tokenAgent();
  await agent.post(`/upload?_csrf=${token}`)
    .attach('file', Buffer.from('hello'), 'a.txt')
    .expect(200, 'ok');
});

test('multipart upload without token is rejected', async () => {
  const { agent } = await tokenAgent();
  await agent.post('/upload')
    .attach('file', Buffer.from('hello'), 'a.txt')
    .expect(302);
});

test('urlencoded form still requires body token and ignores query token', async () => {
  const { agent, token } = await tokenAgent();
  await agent.post('/form').type('form').send({ _csrf: token }).expect(200, 'ok');
  await agent.post(`/form?_csrf=${token}`).type('form').send({}).expect(302);
});
