/**
 * Planning views: milestones, project workload and the multi-project portfolio.
 * All counts use the same visibility rules as task lists.
 */
const mongoose = require('mongoose');
const Project = require('../models/Project');
const Task = require('../models/Task');
const Milestone = require('../models/Milestone');
const { audit } = require('../utils/audit');
const { isSystemAdmin, normalizeRole } = require('../utils/roles');
const policy = require('../services/taskPolicy');

const OPEN = ['draft', 'assigned', 'in_progress', 'ready_for_review', 'returned_for_refinement', 'approved', 'blocked'];
const isId = v => mongoose.isValidObjectId(v);

function requireManager(req, res) {
  if (policy.isManagerRole(req.projectRole) || isSystemAdmin(req.user)) return true;
  res.status(403).render('errors/403', { title: '403 Forbidden' });
  return false;
}

// POST /projects/:id/milestones
async function createMilestone(req, res) {
  if (!requireManager(req, res)) return;
  const back = `/projects/${req.project._id}#milestones`;
  const name = String(req.body.name || '').trim().slice(0, 120);
  if (!name) {
    req.session.flash = { error: 'Milestone name is required.' };
    return res.redirect(back);
  }
  const dueDate = req.body.dueDate && !isNaN(Date.parse(req.body.dueDate)) ? new Date(req.body.dueDate) : null;
  const m = await Milestone.create({
    project: req.project._id, name, dueDate,
    description: String(req.body.description || '').trim().slice(0, 2000),
    createdBy: req.user._id
  });
  await audit('milestone_created', req.user, { targetType: 'milestone', targetId: m._id, targetName: name, projectId: req.project._id });
  req.session.flash = { success: `Milestone "${name}" added.` };
  res.redirect(back);
}

// POST /projects/:id/milestones/:milestoneId/(close|reopen)
function setMilestoneStatus(status) {
  return async function (req, res) {
    if (!requireManager(req, res)) return;
    if (!isId(req.params.milestoneId)) return res.status(404).render('errors/404', { title: '404 Not Found' });
    const r = await Milestone.updateOne({ _id: req.params.milestoneId, project: req.project._id }, { $set: { status } });
    if (!r.matchedCount) return res.status(404).render('errors/404', { title: '404 Not Found' });
    req.session.flash = { success: status === 'closed' ? 'Milestone closed.' : 'Milestone reopened.' };
    res.redirect(`/projects/${req.project._id}#milestones`);
  };
}

// GET /projects/:id/workload — open work per member, by status.
async function getWorkload(req, res) {
  const now = new Date();
  const rows = await Task.aggregate([
    { $match: { project: req.project._id, status: { $in: OPEN }, assignee: { $ne: null } } },
    { $group: {
      _id: '$assignee',
      open: { $sum: 1 },
      inProgress: { $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] } },
      review: { $sum: { $cond: [{ $in: ['$status', ['ready_for_review', 'approved']] }, 1, 0] } },
      blocked: { $sum: { $cond: [{ $eq: ['$status', 'blocked'] }, 1, 0] } },
      overdue: { $sum: { $cond: [{ $and: [{ $ne: ['$dueDate', null] }, { $lt: ['$dueDate', now] }] }, 1, 0] } },
      critical: { $sum: { $cond: [{ $in: ['$priority', ['high', 'critical']] }, 1, 0] } }
    } }
  ]);
  const byUser = new Map(rows.map(r => [r._id.toString(), r]));
  const empty = { open: 0, inProgress: 0, review: 0, blocked: 0, overdue: 0, critical: 0 };
  const members = req.project.members
    .filter(m => m.user && normalizeRole(m.role) !== 'viewer')
    .map(m => ({ name: m.user.fullName, role: m.role, ...(byUser.get(m.user._id.toString()) || empty) }))
    .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const unassigned = await Task.countDocuments({ project: req.project._id, status: { $in: OPEN }, assignee: null });

  res.render('projects/workload', { title: `${req.project.name} — Workload`, project: req.project, members, unassigned });
}

// GET /portfolio — authorized multi-project overview.
async function getPortfolio(req, res) {
  const projects = await Project.find({ ...policy.accessibleProjectFilter(req.user), status: { $ne: 'archived' } })
    .select('name key status members').sort({ name: 1 }).lean();
  const now = new Date();

  const rows = [];
  for (const p of projects) {
    const filter = { $and: [policy.visibleTaskFilter(req.user, [p]), { status: { $in: OPEN } }] };
    const [counts] = await Task.aggregate([
      { $match: filter },
      { $group: {
        _id: null,
        open: { $sum: 1 },
        blocked: { $sum: { $cond: [{ $eq: ['$status', 'blocked'] }, 1, 0] } },
        review: { $sum: { $cond: [{ $in: ['$status', ['ready_for_review', 'approved']] }, 1, 0] } },
        overdue: { $sum: { $cond: [{ $and: [{ $ne: ['$dueDate', null] }, { $lt: ['$dueDate', now] }] }, 1, 0] } },
        ownerActions: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$ownerAction', ''] } }, 0] }, 1, 0] } },
        oldestReview: { $min: { $cond: [{ $eq: ['$status', 'ready_for_review'] }, { $ifNull: ['$submittedAt', '$updatedAt'] }, null] } }
      } }
    ]);
    const nextMilestone = await Milestone.findOne({ project: p._id, status: 'open' }).sort({ dueDate: 1 }).lean();
    const c = counts || { open: 0, blocked: 0, review: 0, overdue: 0, ownerActions: 0, oldestReview: null };
    const reviewAgeDays = c.oldestReview ? Math.floor((now - new Date(c.oldestReview)) / 86400000) : null;
    // Simple, explainable attention flag (not a score): anything blocked, overdue or waiting on the owner.
    const attention = c.blocked > 0 || c.overdue > 0 || c.ownerActions > 0;
    rows.push({ _id: p._id, name: p.name, key: p.key, status: p.status, role: policy.projectRoleOf(req.user, p), ...c, reviewAgeDays, nextMilestone, attention });
  }

  res.render('portfolio/index', { title: 'Portfolio', rows, generatedAt: now });
}

module.exports = { createMilestone, setMilestoneStatus, getWorkload, getPortfolio, OPEN };
