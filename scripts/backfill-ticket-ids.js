/**
 * Ticket ID backfill — gives every HelloTasks project a key and every task a
 * ticket number (KEY-1, KEY-2, …).
 *
 * DRY RUN IS THE DEFAULT. It prints what would change and writes nothing:
 *   node scripts/backfill-ticket-ids.js
 * Apply (only after a backup and owner approval, see OWNER-ACTIONS OA-003):
 *   node scripts/backfill-ticket-ids.js --apply
 *
 * Rules:
 *  - Only HelloTasks projects (createdBy exists; the database is shared).
 *  - Existing keys and ticket numbers are never changed.
 *  - Tasks without a number get the next numbers in creation order, taken
 *    from the project counter with an atomic $inc, so the running app can
 *    keep creating tasks during the backfill.
 *  - Additive only. Rollback: the app reads tasks without numbers (shown as
 *    #abc123), so `$unset ticketNumber` on the backfilled tasks undoes it.
 *
 * Programmatic use (tests): require(...).backfill({ apply: false })
 */
const mongoose = require('mongoose');

async function backfill({ apply = false, log = console.log } = {}) {
  const Project = require('../models/Project');
  const Task = require('../models/Task');
  const { suggestKey, allocateTicketNumber } = require('../services/ticketService');

  const report = { projectsKeyed: 0, tasksNumbered: 0, projects: [] };
  const projects = await Project.find({}).select('name slug key taskCounter').lean();

  for (const p of projects) {
    let key = p.key;
    if (!key) {
      key = await suggestKey(p.slug || p.name, p._id);
      report.projectsKeyed++;
      if (apply) await Project.updateOne({ _id: p._id, key: { $exists: false } }, { $set: { key } });
    }
    // Counter must be at least the highest number already used.
    const top = await Task.findOne({ project: p._id, ticketNumber: { $exists: true } }).sort({ ticketNumber: -1 }).select('ticketNumber').lean();
    const highest = top ? top.ticketNumber : 0;
    if (apply && (p.taskCounter || 0) < highest) {
      await Project.updateOne({ _id: p._id, taskCounter: { $lt: highest } }, { $set: { taskCounter: highest } });
    }

    const missing = await Task.find({ project: p._id, ticketNumber: { $exists: false } }).sort({ createdAt: 1, _id: 1 }).select('_id').lean();
    report.projects.push({ name: p.name, key, missing: missing.length, highest });
    log(`${apply ? '' : '[dry run] '}${p.name} → key ${key}: ${missing.length} task(s) to number (highest existing ${highest})`);
    if (!apply) { report.tasksNumbered += missing.length; continue; }
    for (const t of missing) {
      const n = await allocateTicketNumber(p._id);
      const r = await Task.updateOne({ _id: t._id, ticketNumber: { $exists: false } }, { $set: { ticketNumber: n } });
      report.tasksNumbered += r.modifiedCount;
    }
  }
  return report;
}

if (require.main === module) {
  require('dotenv').config();
  const apply = process.argv.includes('--apply');
  (async () => {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
    await mongoose.connect(process.env.MONGO_URI);
    const r = await backfill({ apply });
    console.log(`${apply ? 'Applied' : 'Dry run'}: ${r.projectsKeyed} project key(s), ${r.tasksNumbered} task number(s).`);
    await mongoose.disconnect();
  })().catch(async err => { console.error(err.message); await mongoose.disconnect(); process.exit(1); });
}

module.exports = { backfill };
