const mongoose = require('mongoose');

/**
 * Scoped project API token for agents and services.
 * Only a SHA-256 hash is stored; the token is shown once at creation.
 */
const SCOPES = ['tasks:read', 'tasks:write', 'evidence:write', 'checkpoints:write'];

const apiTokenSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  tokenHash: { type: String, required: true, unique: true },
  prefix: { type: String, required: true }, // first characters, for display only
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  scopes: [{ type: String, enum: SCOPES }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  lastUsedAt: { type: Date, default: null }
}, { timestamps: true, collection: 'ht_api_tokens' });

apiTokenSchema.index({ project: 1, revokedAt: 1 });

module.exports = mongoose.model('ApiToken', apiTokenSchema);
module.exports.SCOPES = SCOPES;
