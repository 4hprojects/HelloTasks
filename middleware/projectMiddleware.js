const Project = require('../models/Project');
const Task = require('../models/Task');
const { isSystemAdmin, normalizeRole } = require('../utils/roles');

async function requireProjectMember(req, res, next) {
  try {
    const project = await Project.findById(req.params.projectId || req.params.id)
      .populate('members.user', 'fullName email globalRole systemRole accountStatus notificationPrefs');
    if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

    const sysAdmin = isSystemAdmin(req.user);
    // Members whose user record is gone populate as null: ignore them.
    const memberEntry = project.members.find(
      m => m.user && m.user._id.toString() === req.user._id.toString()
    );

    if (!sysAdmin && !memberEntry) {
      return res.status(403).render('errors/403', { title: '403 Forbidden' });
    }

    req.project = project;
    req.projectRole = sysAdmin ? 'system_admin' : memberEntry.role;
    next();
  } catch (err) {
    next(err);
  }
}

async function loadTask(req, res, next) {
  try {
    const task = await Task.findOne({ _id: req.params.taskId, project: req.project._id })
      .populate('assignee', 'fullName email')
      .populate('createdBy', 'fullName email')
      .populate('statusHistory.changedBy', 'fullName')
      .populate('qaReview.reviewedBy', 'fullName')
      .populate('leadApproval.approvedBy', 'fullName');

    if (!task) return res.status(404).render('errors/404', { title: '404 Not Found' });
    req.task = task;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Block access to confidential task content for members who cannot see it.
 * Use after loadTask on every route that reads or writes task content.
 */
function canSeeTask(req) {
  return require('../services/taskPolicy').canSeeTask(req.user, req.projectRole, req.task);
}

function requireTaskVisible(req, res, next) {
  if (canSeeTask(req)) return next();
  return res.status(403).render('tasks/locked', { title: 'Confidential Task', project: req.project });
}

/** Viewers have read-only access to a project. */
function requireNotViewer(req, res, next) {
  if (normalizeRole(req.projectRole) !== 'viewer') return next();
  req.session.flash = { error: 'Viewers cannot make changes in this project.' };
  const back = req.task ? `/projects/${req.project._id}/tasks/${req.task._id}` : `/projects/${req.project._id}`;
  return res.redirect(back);
}

module.exports = { requireProjectMember, loadTask, canSeeTask, requireTaskVisible, requireNotViewer };
