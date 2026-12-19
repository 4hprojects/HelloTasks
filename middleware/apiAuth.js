/**
 * Bearer-token authentication for /api/v1.
 * Checks, on every request: token exists (by hash), not revoked, not expired,
 * project still exists, and the person who created it is still an active,
 * non-viewer member of that project (stale access ends with the membership).
 */
const ApiToken = require('../models/ApiToken');
const Project = require('../models/Project');
const User = require('../models/User');
const { hashToken } = require('../utils/tokens');
const { normalizeRole, isSystemAdmin } = require('../utils/roles');
const { sameId } = require('../services/taskPolicy');

function apiError(res, status, message) {
  return res.status(status).json({ ok: false, error: message });
}

async function requireApiToken(req, res, next) {
  try {
    const header = req.get('authorization') || '';
    const m = header.match(/^Bearer\s+(ht_[a-f0-9]{64})$/);
    if (!m) return apiError(res, 401, 'Missing or malformed bearer token.');

    const token = await ApiToken.findOne({ tokenHash: hashToken(m[1]) }).lean();
    if (!token || token.revokedAt || new Date(token.expiresAt) <= new Date()) {
      return apiError(res, 401, 'Token is invalid, revoked or expired.');
    }

    const [project, creator] = await Promise.all([
      Project.findById(token.project).select('name key members status').lean(),
      User.findById(token.createdBy).select('fullName accountStatus systemRole globalRole').lean()
    ]);
    if (!project || !creator || creator.accountStatus !== 'active') return apiError(res, 401, 'Token owner no longer has access.');
    const member = (project.members || []).find(x => sameId(x.user, creator._id));
    if (!isSystemAdmin(creator) && (!member || normalizeRole(member.role) === 'viewer')) {
      return apiError(res, 401, 'Token owner no longer has access.');
    }

    req.apiToken = token;
    req.project = project;
    req.apiActor = creator; // recorded as changedBy, with an [agent:<name>] note
    ApiToken.updateOne({ _id: token._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
    next();
  } catch (err) {
    next(err);
  }
}

function requireScope(scope) {
  return (req, res, next) => {
    if ((req.apiToken.scopes || []).includes(scope)) return next();
    return apiError(res, 403, `Token lacks the ${scope} scope.`);
  };
}

module.exports = { requireApiToken, requireScope, apiError };
