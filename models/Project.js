const mongoose = require('mongoose');
const ownRecordsOnly = require('./plugins/ownRecordsOnly');

const memberSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: {
    type: String,
    // Canonical: manager | quality_manager | member | viewer
    // Legacy (kept valid): project_lead → manager, developer → member
    enum: ['project_lead', 'manager', 'quality_manager', 'developer', 'member', 'viewer'],
    default: 'viewer'
  },
  addedAt: { type: Date, default: Date.now }
}, { _id: false });

const projectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  // Ticket prefix (e.g. HT → HT-12). Set once; editable only while no ticket was issued.
  key: { type: String, uppercase: true, trim: true, match: /^[A-Z][A-Z0-9]{1,9}$/ },
  taskCounter: { type: Number, default: 0 },
  // Integration mappings (explicit, owner/manager-controlled).
  githubRepo: { type: String, trim: true, lowercase: true, default: '' }, // owner/name
  intakeSources: [{ type: String, trim: true, lowercase: true }],          // e.g. hellodeploy, hellorun
  description: { type: String, trim: true, default: '' },
  status: {
    type: String,
    enum: ['active', 'on_hold', 'completed', 'archived'],
    default: 'active'
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members: [memberSchema]
}, { timestamps: true });

projectSchema.index({ status: 1 });
projectSchema.index({ 'members.user': 1 });
// $exists (not $type) so equality lookups by key can use this partial index.
projectSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { key: { $exists: true } } });
projectSchema.index({ githubRepo: 1 });

projectSchema.methods.getMemberRole = function (userId) {
  const m = this.members.find(m => m.user.toString() === userId.toString());
  return m ? m.role : null;
};

projectSchema.methods.hasMember = function (userId) {
  return this.members.some(m => m.user.toString() === userId.toString());
};

// Shared database: ignore documents written by HelloDeploy. HelloDeploy projects have ownerId, never createdBy.
projectSchema.plugin(ownRecordsOnly, { marker: { createdBy: { $exists: true } } });

module.exports = mongoose.model('Project', projectSchema);
