const express = require('express');
const mongoose = require('mongoose');

/**
 * GET /healthz — used by the HelloDeploy health check.
 * Returns 200 only while the MongoDB connection is open (readyState 1).
 * getState is injectable for tests.
 */
function healthRouter({ getState = () => mongoose.connection.readyState } = {}) {
  const router = express.Router();
  router.get('/healthz', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getState() === 1) return res.status(200).json({ status: 'ok' });
    res.status(503).json({ status: 'unavailable' });
  });
  return router;
}

module.exports = { healthRouter };
