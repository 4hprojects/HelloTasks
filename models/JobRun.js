const mongoose = require('mongoose');

/**
 * One document per scheduled job run, keyed "<job>:<YYYY-MM-DD>" (UTC).
 * The unique _id stops two containers (during a HelloDeploy rollout) from
 * running the same job twice. Old records expire after 30 days.
 */
const jobRunSchema = new mongoose.Schema({
  _id: { type: String },
  startedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 }
}, { versionKey: false });

module.exports = mongoose.model('JobRun', jobRunSchema);
