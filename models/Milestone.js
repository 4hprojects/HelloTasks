const mongoose = require('mongoose');

/** A project milestone: a dated goal that groups tasks. */
const milestoneSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, default: '', maxlength: 2000 },
  dueDate: { type: Date, default: null },
  status: { type: String, enum: ['open', 'closed'], default: 'open' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true, collection: 'ht_milestones' });

milestoneSchema.index({ project: 1, status: 1, dueDate: 1 });

module.exports = mongoose.model('Milestone', milestoneSchema);
