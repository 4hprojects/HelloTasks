/**
 * Project API tokens for agents and services (FEATURE_API).
 * Managers create and revoke them. The token value is shown once.
 */
const mongoose = require('mongoose');
const ApiToken = require('../models/ApiToken');
const { hashToken } = require('../utils/tokens');
const { audit } = require('../utils/audit');
const { features } = require('../config/features');
const { isSystemAdmin } = require('../utils/roles');
const policy = require('../services/taskPolicy');
const crypto = require('crypto');

const MAX_DAYS = 90;

function guard(req, res) {
  if (!features.api) { res.status(404).render('errors/404', { title: '404 Not Found' }); return false; }
  if (!policy.isManagerRole(req.projectRole) && !isSystemAdmin(req.user)) {
    res.status(403).render('errors/403', { title: '403 Forbidden' }); return false;
  }
  return true;
}

async function renderList(req, res, newToken = null) {
  const tokens = await ApiToken.find({ project: req.project._id }).populate('createdBy', 'fullName').sort({ createdAt: -1 }).lean();
  res.render('projects/tokens', { title: `${req.project.name} — API tokens`, project: req.project, tokens, scopes: ApiToken.SCOPES, newToken, maxDays: MAX_DAYS });
}

async function listTokens(req, res) {
  if (!guard(req, res)) return;
  await renderList(req, res);
}

async function createApiToken(req, res) {
  if (!guard(req, res)) return;
  const name = String(req.body.name || '').trim().slice(0, 60);
  const scopes = [].concat(req.body.scopes || []).filter(s => ApiToken.SCOPES.includes(s));
  const days = Math.min(MAX_DAYS, Math.max(1, parseInt(req.body.days, 10) || 30));
  if (!name || !scopes.length) {
    req.session.flash = { error: 'Give the token a name and at least one scope.' };
    return res.redirect(`/projects/${req.project._id}/tokens`);
  }
  const value = `ht_${crypto.randomBytes(32).toString('hex')}`;
  const token = await ApiToken.create({
    name, scopes, project: req.project._id, createdBy: req.user._id,
    tokenHash: hashToken(value), prefix: value.slice(0, 10),
    expiresAt: new Date(Date.now() + days * 86400000)
  });
  await audit('api_token_created', req.user, { targetType: 'api_token', targetId: token._id, targetName: name, projectId: req.project._id, meta: { scopes, days } });
  res.set('Cache-Control', 'no-store');
  await renderList(req, res, { value, name });
}

async function revokeToken(req, res) {
  if (!guard(req, res)) return;
  if (!mongoose.isValidObjectId(req.params.tokenId)) return res.status(404).render('errors/404', { title: '404 Not Found' });
  const r = await ApiToken.updateOne(
    { _id: req.params.tokenId, project: req.project._id, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedBy: req.user._id } }
  );
  if (r.modifiedCount) await audit('api_token_revoked', req.user, { targetType: 'api_token', targetId: req.params.tokenId, projectId: req.project._id });
  req.session.flash = { success: 'Token revoked.' };
  res.redirect(`/projects/${req.project._id}/tokens`);
}

module.exports = { listTokens, createApiToken, revokeToken };
