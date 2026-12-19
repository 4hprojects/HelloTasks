const { isSystemAdmin } = require('../utils/roles');
const mongoose = require('mongoose');

const STATUSES = ['draft', 'assigned', 'in_progress', 'ready_for_review', 'returned_for_refinement', 'approved', 'completed', 'blocked', 'archived'];
const PRIORITIES = ['low', 'medium', 'high', 'critical'];
// Work types: code and non-code work share one workflow.
const TASK_TYPES = ['task', 'feature', 'bug', 'documentation', 'test', 'deployment', 'research', 'content', 'design', 'operations'];
const EVIDENCE_KINDS = ['link', 'pull_request', 'commit', 'test_report', 'deployment', 'document'];

const ObjectId = mongoose.Schema.Types.ObjectId;

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 300 },
  description: { type: String, trim: true, default: '', maxlength: 20000 },
  project: { type: ObjectId, ref: 'Project', required: true },
  // Persistent ticket number, unique within the project (shown as KEY-12).
  // Missing on tasks created before ticket IDs; see scripts/backfill-ticket-ids.js.
  ticketNumber: { type: Number },
  type: { type: String, enum: TASK_TYPES, default: 'task' },
  assignee: { type: ObjectId, ref: 'User', default: null },
  createdBy: { type: ObjectId, ref: 'User', required: true },
  status: { type: String, enum: STATUSES, default: 'draft' },
  priority: { type: String, enum: PRIORITIES, default: 'medium' },
  dueDate: { type: Date, default: null },
  isConfidential: { type: Boolean, default: false },
  requiresLeadApproval: { type: Boolean, default: false },
  externalUrl: { type: String, trim: true, default: '' },
  labels: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
  checklist: [{
    item: { type: String, required: true, trim: true },
    completed: { type: Boolean, default: false }
  }],
  // What "done" means. The reviewer confirms each criterion before approval.
  acceptanceCriteria: [{
    text: { type: String, required: true, trim: true, maxlength: 500 },
    met: { type: Boolean, default: false }
  }],
  // Proof of work: PRs, commits, test reports, deployments, documents.
  evidence: [{
    kind: { type: String, enum: EVIDENCE_KINDS, default: 'link' },
    url: { type: String, trim: true, required: true },
    label: { type: String, trim: true, default: '', maxlength: 200 },
    source: { type: String, default: 'user' }, // user | agent:<label> | github | hello:<source>
    addedBy: { type: ObjectId, ref: 'User', default: null },
    addedAt: { type: Date, default: Date.now }
  }],
  blockedReason: { type: String, trim: true, default: '', maxlength: 1000 },
  // Owner-action reference (e.g. OA-004) when the task waits on the project owner.
  ownerAction: { type: String, trim: true, default: '', maxlength: 40 },
  parent: { type: ObjectId, ref: 'Task', default: null },
  dependsOn: [{ type: ObjectId, ref: 'Task' }],
  milestone: { type: ObjectId, ref: 'Milestone', default: null },
  // Who submitted the current revision for review (independent QA check).
  submittedBy: { type: ObjectId, ref: 'User', default: null },
  submittedAt: { type: Date, default: null },
  submittedVia: { type: String, default: '' }, // '' (web) | agent:<label>
  // Import idempotency: plan ID + external task ID (unique per project).
  externalRef: {
    planId: { type: String, trim: true },
    externalId: { type: String, trim: true },
    revision: { type: Number }
  },
  // Agent work lease: one run owns the task until expiresAt.
  agentLease: {
    runId: { type: String, default: null },
    label: { type: String, default: null },
    expiresAt: { type: Date, default: null }
  },
  // Optimistic concurrency for status transitions.
  version: { type: Number, default: 0 },
  statusHistory: [{
    status: { type: String },
    changedBy: { type: ObjectId, ref: 'User' },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, default: '' }
  }],
  qaReview: {
    reviewedBy: { type: ObjectId, ref: 'User', default: null },
    decision: { type: String, enum: ['approved', 'returned', null], default: null },
    note: { type: String, default: '' },
    reviewedAt: { type: Date, default: null },
    override: { type: Boolean, default: false }
  },
  leadApproval: {
    approvedBy: { type: ObjectId, ref: 'User', default: null },
    note: { type: String, default: '' },
    approvedAt: { type: Date, default: null }
  },
  archivedAt: { type: Date, default: null }
}, { timestamps: true });

taskSchema.index({ project: 1, status: 1 });
taskSchema.index({ assignee: 1, status: 1 });
taskSchema.index({ dueDate: 1, status: 1 });
taskSchema.index({ createdAt: -1 });
taskSchema.index({ project: 1, ticketNumber: 1 }, { unique: true, partialFilterExpression: { ticketNumber: { $exists: true } } });
taskSchema.index(
  { project: 1, 'externalRef.planId': 1, 'externalRef.externalId': 1 },
  { unique: true, partialFilterExpression: { 'externalRef.externalId': { $exists: true } } }
);
taskSchema.index({ project: 1, labels: 1 });
taskSchema.index({ parent: 1 });
taskSchema.index({ milestone: 1 });

taskSchema.methods.isVisibleTo = function (user) {
  if (!this.isConfidential) return true;
  if (isSystemAdmin(user)) return true;
  const uid = user._id.toString();
  const id = v => (v && v._id ? v._id : v);
  if (this.assignee && id(this.assignee).toString() === uid) return true;
  if (this.createdBy && id(this.createdBy).toString() === uid) return true;
  return false;
};

module.exports = mongoose.model('Task', taskSchema);
module.exports.STATUSES = STATUSES;
module.exports.PRIORITIES = PRIORITIES;
module.exports.TASK_TYPES = TASK_TYPES;
module.exports.EVIDENCE_KINDS = EVIDENCE_KINDS;
