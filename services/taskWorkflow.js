/**
 * Task workflow: the only code path that changes a task's status.
 *
 * Every caller (task page, Kanban drag, keyboard status menu, bulk actions,
 * API tokens) goes through transition(), so the same rules apply everywhere:
 *  - the role transition matrix (TRANSITIONS)
 *  - independent QA: the assignee or submitter cannot approve or sign off
 *    their own work (system admins may override with a recorded reason)
 *  - approval needs every acceptance criterion confirmed
 *  - submission needs evidence or a note when the task has criteria
 *  - unfinished dependencies block submission
 *  - blocking needs a reason
 *  - optimistic concurrency: the update only applies if the task is still in
 *    the state the actor saw, so retries and races cannot double-apply
 */
const Task = require('../models/Task');
const { audit } = require('../utils/audit');
const { isSystemAdmin, MANAGER_ROLES, ELEVATED_ROLES } = require('../utils/roles');
const { sameId, idOf } = require('./taskPolicy');

const STATUS_LABELS = {
  draft: 'Draft',
  assigned: 'Assigned',
  in_progress: 'In Progress',
  ready_for_review: 'Ready for Review',
  returned_for_refinement: 'Returned for Refinement',
  approved: 'Approved',
  completed: 'Completed',
  blocked: 'Blocked',
  archived: 'Archived'
};

const _managerTransitions = {
  draft: ['assigned', 'in_progress', 'blocked'],
  assigned: ['in_progress', 'draft', 'blocked'],
  in_progress: ['ready_for_review', 'assigned', 'blocked'],
  ready_for_review: ['returned_for_refinement', 'approved', 'blocked'],
  returned_for_refinement: ['in_progress', 'ready_for_review'],
  approved: ['completed', 'returned_for_refinement'],
  // Reopen: a manager can send finished work back; review records are reset, history kept.
  completed: ['in_progress'],
  blocked: ['in_progress', 'assigned'],
  archived: []
};
const _memberTransitions = {
  draft: ['in_progress'],
  assigned: ['in_progress'],
  in_progress: ['ready_for_review', 'blocked'],
  ready_for_review: [],
  returned_for_refinement: ['in_progress', 'ready_for_review'],
  approved: [],
  completed: [],
  blocked: ['in_progress'],
  archived: []
};
const _qmTransitions = {
  draft: [], assigned: [], in_progress: [],
  ready_for_review: ['returned_for_refinement', 'approved'],
  returned_for_refinement: [], approved: [], completed: [], blocked: [], archived: []
};
const _none = { draft: [], assigned: [], in_progress: [], ready_for_review: [], returned_for_refinement: [], approved: [], completed: [], blocked: [], archived: [] };

const TRANSITIONS = {
  system_admin:    _managerTransitions,
  owner:           _managerTransitions,
  manager:         _managerTransitions,
  quality_manager: _qmTransitions,
  member:          _memberTransitions,
  viewer:          _none,
  // Agents (API tokens) work like members and can never review.
  agent:           _memberTransitions,
  // Legacy aliases
  super_admin:  _managerTransitions,
  project_lead: _managerTransitions,
  developer:    _memberTransitions,
};

// Statuses bulk actions may set. Review outcomes are never bulk-applied.
const BULK_STATUSES = ['draft', 'assigned', 'in_progress', 'blocked'];

function getAvailableTransitions(projectRole, currentStatus) {
  return (TRANSITIONS[projectRole] || {})[currentStatus] || [];
}

class WorkflowError extends Error {
  constructor(message, code = 'denied') {
    super(message);
    this.code = code;
  }
}

function isAuthorOfWork(task, userId) {
  return sameId(task.assignee, userId) || sameId(task.submittedBy, userId);
}

/**
 * Why the actor cannot apply newStatus, or null if allowed.
 * Pure: used for the transition itself and to explain disabled controls.
 */
function checkTransition({ task, user, projectRole, newStatus, note = '', criteriaMet = null, override = false, overrideReason = '' }) {
  const allowed = getAvailableTransitions(projectRole, task.status);
  if (!allowed.includes(newStatus)) return 'That status change is not allowed.';

  const reviewing = task.status === 'ready_for_review' && newStatus === 'approved';
  const signingOff = task.status === 'approved' && newStatus === 'completed';
  if ((reviewing || signingOff) && user && isAuthorOfWork(task, user._id)) {
    const canOverride = isSystemAdmin(user) && override && String(overrideReason).trim().length >= 10;
    if (!canOverride) {
      return 'Independent review required: you cannot approve work you did or submitted.';
    }
  }

  if (reviewing) {
    const criteria = task.acceptanceCriteria || [];
    if (criteria.length) {
      const met = criteriaMet || criteria.map(c => c.met);
      if (criteria.some((c, i) => !met[i])) return 'Confirm every acceptance criterion before approving.';
    }
  }

  if (newStatus === 'ready_for_review') {
    const hasCriteria = (task.acceptanceCriteria || []).length > 0;
    const hasEvidence = (task.evidence || []).length > 0;
    if (hasCriteria && !hasEvidence && !String(note).trim()) {
      return 'Add evidence or a submission note before submitting for review.';
    }
  }

  if (newStatus === 'blocked' && !String(note).trim()) {
    return 'Say why the task is blocked.';
  }

  if (newStatus === 'returned_for_refinement' && !String(note).trim()) {
    return 'Give the assignee a reason when returning work.';
  }

  return null;
}

async function unfinishedDependencies(task) {
  const ids = (task.dependsOn || []).map(idOf);
  if (!ids.length) return [];
  return Task.find({ _id: { $in: ids }, project: task.project, status: { $nin: ['completed', 'archived'] } })
    .select('title ticketNumber status').lean();
}

/**
 * Apply a status change.
 * @returns {Promise<{task: object, from: string, to: string}>} the updated task (lean)
 * @throws {WorkflowError} code 'denied' | 'conflict'
 */
async function transition({ task, user, projectRole, newStatus, note = '', criteriaMet = null, override = false, overrideReason = '', actorLabel = '' }) {
  note = String(note || '').trim().slice(0, 2000);
  const reason = checkTransition({ task, user, projectRole, newStatus, note, criteriaMet, override, overrideReason });
  if (reason) throw new WorkflowError(reason);

  if (newStatus === 'ready_for_review') {
    const open = await unfinishedDependencies(task);
    if (open.length) throw new WorkflowError(`Finish the tasks this depends on first (${open.length} open).`);
  }

  const from = task.status;
  const now = new Date();
  const elevated = ELEVATED_ROLES.includes(projectRole) || projectRole === 'system_admin';
  const isManager = MANAGER_ROLES.includes(projectRole) || projectRole === 'system_admin' || isSystemAdmin(user);
  const overrideUsed = override && isSystemAdmin(user) && isAuthorOfWork(task, user._id);

  // QA approval completes the task unless lead sign-off is required.
  let to = newStatus;
  if (newStatus === 'approved' && !task.requiresLeadApproval && elevated) to = 'completed';

  const set = { status: to };

  if (from === 'ready_for_review' && ['approved', 'returned_for_refinement'].includes(newStatus) && elevated) {
    set.qaReview = {
      reviewedBy: user._id,
      decision: newStatus === 'returned_for_refinement' ? 'returned' : 'approved',
      note,
      reviewedAt: now,
      override: !!overrideUsed
    };
    if (newStatus === 'approved' && (task.acceptanceCriteria || []).length) {
      set.acceptanceCriteria = task.acceptanceCriteria.map((c, i) => ({
        _id: c._id, text: c.text, met: criteriaMet ? !!criteriaMet[i] : !!c.met
      }));
    }
  }
  if (from === 'approved' && to === 'completed' && isManager) {
    set.leadApproval = { approvedBy: user._id, note, approvedAt: now };
  }
  if (to === 'ready_for_review') {
    set.submittedBy = actorLabel ? null : user._id;
    set.submittedVia = actorLabel ? `agent:${actorLabel}` : '';
    set.submittedAt = now;
  }
  if (to === 'blocked') set.blockedReason = note;
  if (from === 'blocked' && to !== 'blocked') set.blockedReason = '';
  if (from === 'completed' && to === 'in_progress') {
    // Reopen: the old approval no longer covers the new work. History keeps it.
    set.qaReview = { reviewedBy: null, decision: null, note: '', reviewedAt: null, override: false };
    set.leadApproval = { approvedBy: null, note: '', approvedAt: null };
    set['acceptanceCriteria.$[].met'] = false;
  }

  const historyNote = [actorLabel ? `[agent:${actorLabel}]` : '', overrideUsed ? `[override: ${String(overrideReason).trim()}]` : '', note]
    .filter(Boolean).join(' ');

  // Legacy tasks have no version field: treat missing as 0.
  const versionFilter = task.version ? task.version : { $in: [0, null] };
  const updated = await Task.findOneAndUpdate(
    { _id: task._id, status: from, version: versionFilter },
    {
      $set: set,
      $inc: { version: 1 },
      $push: { statusHistory: { status: to, changedBy: user._id, changedAt: now, note: historyNote } }
    },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new WorkflowError('This task changed while you were looking at it. Reload and try again.', 'conflict');
  }

  if (overrideUsed) {
    await audit('qa_override', user, {
      targetType: 'task', targetId: task._id, targetName: task.title,
      projectId: idOf(task.project), meta: { from, to, reason: String(overrideReason).trim() }
    });
  }

  return { task: updated, from, to };
}

module.exports = {
  STATUS_LABELS, TRANSITIONS, BULK_STATUSES,
  getAvailableTransitions, checkTransition, transition, unfinishedDependencies, WorkflowError,
};
