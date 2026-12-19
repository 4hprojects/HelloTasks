const mongoose = require('mongoose');

/**
 * Progress record from an agent run (Claude Code, Codex, scripts) on one task.
 * Stores sanitized summaries and links only, never raw logs, prompts or secrets.
 */
const STATUSES = ['started', 'in_progress', 'blocked', 'awaiting_owner', 'submitted', 'abandoned'];

const checkpointSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
  token: { type: mongoose.Schema.Types.ObjectId, ref: 'ApiToken', default: null },
  runId: { type: String, required: true, trim: true, maxlength: 100 },
  agent: { type: String, trim: true, default: '', maxlength: 60 },
  planRevision: { type: String, trim: true, default: '', maxlength: 40 },
  repository: { type: String, trim: true, default: '', maxlength: 200 },
  branch: { type: String, trim: true, default: '', maxlength: 200 },
  commit: { type: String, trim: true, default: '', maxlength: 64 },
  status: { type: String, enum: STATUSES, default: 'in_progress' },
  summary: { type: String, trim: true, default: '', maxlength: 2000 },
  testSummary: { type: String, trim: true, default: '', maxlength: 1000 },
  evidenceUrls: [{ type: String, trim: true, maxlength: 2000 }],
  ownerAction: { type: String, trim: true, default: '', maxlength: 40 },
  nextStep: { type: String, trim: true, default: '', maxlength: 500 }
}, { timestamps: true, collection: 'ht_agent_checkpoints' });

checkpointSchema.index({ task: 1, runId: 1 }, { unique: true });
checkpointSchema.index({ project: 1, updatedAt: -1 });

module.exports = mongoose.model('AgentCheckpoint', checkpointSchema);
module.exports.STATUSES = STATUSES;
