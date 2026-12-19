/**
 * Task status HTTP handler. The rules live in services/taskWorkflow.js;
 * this file turns a request into a transition and sends notifications.
 */
const { escapeHtml: esc } = require('../utils/escapeHtml');
const { sendEmail } = require('../services/emailService');
const { taskEmail: taskEmailHtml } = require('../services/emailTemplates');
const { deliver } = require('../services/notificationService');
const { MANAGER_ROLES } = require('../utils/roles');
const workflow = require('../services/taskWorkflow');
const { sameId, idOf } = require('../services/taskPolicy');

const { TRANSITIONS, STATUS_LABELS, getAvailableTransitions } = workflow;

async function sendTaskEmail(to, subject, html) {
  try { await sendEmail(to, subject, html); }
  catch (err) { console.error('Task email failed:', err.message); }
}

/**
 * Notify the people a status change concerns. Recipients are the assignee and
 * the project's reviewers/leads, all of whom may see the task (confidential
 * tasks are visible to elevated roles and the assignee).
 */
async function notifyStatusChange({ task, project, actor, to, note }) {
  const taskPath = `/projects/${project._id}/tasks/${task._id}`;
  const link = { link: taskPath, projectId: project._id, taskId: task._id };
  const title = task.title;
  const where = `<strong>${esc(title)}</strong> in <strong>${esc(project.name)}</strong>`;
  const notMe = id => id && !sameId(id, actor._id);
  const assigneeId = task.assignee ? idOf(task.assignee) : null;
  const memberUser = id => (project.members.find(m => sameId(m.user, id)) || {}).user;

  const toAssignee = async (type, message, subject, body) => {
    if (!notMe(assigneeId)) return;
    const u = memberUser(assigneeId) || assigneeId;
    await deliver({
      recipient: u, type, message, link,
      email: { subject, html: taskEmailHtml(u.fullName || '', body, taskPath) }
    });
  };
  const toMembers = async (roles, type, message, subject, body) => {
    const members = project.members.filter(m => roles.includes(m.role) && notMe(idOf(m.user)));
    await Promise.all(members.map(m => deliver({
      recipient: m.user, type, message, link,
      email: subject ? { subject, html: taskEmailHtml(m.user.fullName || '', body, taskPath) } : undefined
    })));
  };

  if (to === 'assigned') {
    await toAssignee('task_assigned', `You were assigned to "${title}".`,
      `You've been assigned to "${title}"`, `You have been assigned to ${where}.`);
  }
  if (to === 'ready_for_review') {
    await toMembers(['quality_manager', 'manager', 'owner', 'project_lead'], 'task_ready_for_review',
      `"${title}" is ready for review.`, `"${title}" is ready for review`, `${where} has been submitted for review.`);
  }
  if (to === 'returned_for_refinement') {
    const qaNote = note ? ` The reviewer noted: <em>${esc(note)}</em>` : '';
    await toAssignee('task_returned', `"${title}" was returned for refinement.`,
      `"${title}" was returned for refinement`, `${where} has been returned for refinement.${qaNote}`);
  }
  if (to === 'approved' && task.requiresLeadApproval) {
    await toMembers(MANAGER_ROLES, 'task_approved', `"${title}" was approved by QA and needs your sign-off.`,
      `"${title}" needs your sign-off`, `${where} was approved by QA and needs your final sign-off.`);
  }
  if (to === 'completed') {
    await toAssignee('task_completed', `"${title}" has been completed.`,
      `"${title}" has been completed`, `${where} has been completed.`);
  }
  if (to === 'blocked') {
    await toMembers(MANAGER_ROLES, 'task_blocked', `"${title}" is blocked: ${note}`, null, null);
  }
}

function criteriaFromBody(body, task) {
  const n = (task.acceptanceCriteria || []).length;
  if (!n) return null;
  let met = body.criteriaMet;
  if (met === undefined) return null;
  if (!Array.isArray(met)) met = [met];
  const set = new Set(met.map(String));
  return Array.from({ length: n }, (_, i) => set.has(String(i)));
}

// POST /projects/:projectId/tasks/:taskId/status
async function updateStatus(req, res) {
  const task = req.task;
  const { newStatus, note, overrideReason } = req.body;
  const isXhr = req.xhr || (req.get('accept') || '').includes('application/json');
  const back = `/projects/${req.project._id}/tasks/${task._id}`;

  let result;
  try {
    result = await workflow.transition({
      task, user: req.user, projectRole: req.projectRole,
      newStatus: String(newStatus || ''), note,
      criteriaMet: criteriaFromBody(req.body, task),
      override: req.body.override === 'on' || req.body.override === true,
      overrideReason
    });
  } catch (err) {
    if (!(err instanceof workflow.WorkflowError)) throw err;
    if (isXhr) return res.status(err.code === 'conflict' ? 409 : 403).json({ ok: false, error: err.message });
    req.session.flash = { error: err.message };
    return res.redirect(back);
  }

  const updated = { ...result.task, assignee: task.assignee };
  await notifyStatusChange({ task: updated, project: req.project, actor: req.user, to: result.to, note: String(note || '').trim() });

  if (isXhr) return res.json({ ok: true, status: result.to });
  req.session.flash = { success: `Status updated to "${STATUS_LABELS[result.to]}".` };
  res.redirect(back);
}

module.exports = {
  TRANSITIONS, STATUS_LABELS, getAvailableTransitions, sendTaskEmail, updateStatus, notifyStatusChange
};
