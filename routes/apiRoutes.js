/**
 * /api/v1 — machine API and webhooks. JSON only, no cookies, no sessions.
 * Every part is off unless its feature flag is on (config/features.js).
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const ah = require('../utils/asyncHandler');
const { features } = require('../config/features');
const { requireApiToken, requireScope, apiError } = require('../middleware/apiAuth');
const api = require('../controllers/apiController');
const webhooks = require('../services/webhooks');

const router = express.Router();

// Keep the raw body: webhook signatures are computed over the exact bytes.
router.use(express.json({ limit: '512kb', verify: (req, res, buf) => { req.rawBody = buf; } }));
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const webhookLimiter = rateLimit({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });
const tokenLimiter = rateLimit({
  windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false,
  // One bucket per token (by its public prefix), falling back to the client IP.
  keyGenerator: (req) => {
    const h = req.get('authorization') || '';
    return h.startsWith('Bearer ht_') ? h.slice(7, 17) : rateLimit.ipKeyGenerator(req.ip || '');
  }
});

/* ── Webhooks ── */

router.post('/webhooks/github', webhookLimiter, ah(async (req, res) => {
  if (!features.github) return apiError(res, 404, 'Not found.');
  if (!webhooks.verifyGithubSignature(process.env.GITHUB_WEBHOOK_SECRET, req.rawBody, req.get('x-hub-signature-256'))) {
    return apiError(res, 401, 'Invalid signature.');
  }
  const deliveryId = String(req.get('x-github-delivery') || '');
  if (!/^[A-Za-z0-9-]{8,80}$/.test(deliveryId)) return apiError(res, 400, 'Missing delivery ID.');
  const event = String(req.get('x-github-event') || '');
  if (event === 'ping') return res.json({ ok: true, pong: true });
  const out = await webhooks.handleGithub({ event, deliveryId, payload: req.body || {} });
  res.status(out.status).json(out.body);
}));

router.post('/webhooks/hello/:source', webhookLimiter, ah(async (req, res) => {
  if (!features.helloIntake) return apiError(res, 404, 'Not found.');
  const source = String(req.params.source || '').toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(source)) return apiError(res, 400, 'Invalid source.');
  if (!webhooks.verifyHelloSignature(process.env.HELLO_INTAKE_SECRET, req.rawBody, req.get('x-hello-timestamp'), req.get('x-hello-signature'))) {
    return apiError(res, 401, 'Invalid or expired signature.');
  }
  const deliveryId = String(req.get('x-hello-event-id') || '');
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(deliveryId)) return apiError(res, 400, 'Missing event ID.');
  const out = await webhooks.handleHelloIntake({ source, deliveryId, payload: req.body || {} });
  res.status(out.status).json(out.body);
}));

/* ── Token API ── */

router.use((req, res, next) => (features.api ? next() : apiError(res, 404, 'Not found.')));
router.use(tokenLimiter, requireApiToken);

router.get('/me', ah(api.me));
router.get('/tasks', requireScope('tasks:read'), ah(api.listTasks));
router.get('/tasks/:ref', requireScope('tasks:read'), ah(api.getTask));
router.post('/tasks/:ref/status', requireScope('tasks:write'), ah(api.setStatus));
router.post('/tasks/:ref/claim', requireScope('tasks:write'), ah(api.claim));
router.post('/tasks/:ref/release', requireScope('tasks:write'), ah(api.release));
router.post('/tasks/:ref/evidence', requireScope('evidence:write'), ah(api.addEvidence));
router.get('/checkpoints', requireScope('tasks:read'), ah(api.listCheckpoints));
router.post('/checkpoints', requireScope('checkpoints:write'), ah(api.upsertCheckpoint));

router.use((req, res) => apiError(res, 404, 'Not found.'));

// JSON errors (never HTML, never stack traces).
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return apiError(res, 400, 'Body must be valid JSON.');
  if (err && err.type === 'entity.too.large') return apiError(res, 413, 'Body too large.');
  if (err && (err.name === 'CastError' || err.name === 'BSONError')) return apiError(res, 404, 'Not found.');
  console.error(`[api ${req.id || '-'}]`, err && err.stack ? err.stack : err);
  apiError(res, 500, 'Server error.');
});

module.exports = router;
