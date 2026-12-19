/**
 * Task create, read, update, duplicate, archive/restore, delete, checklist,
 * evidence and pin handlers.
 * Status changes live in taskWorkflowController.js; list views in taskListController.js.
 */
const mongoose = require('mongoose');
const { escapeHtml: esc } = require('../utils/escapeHtml');
const Task = require('../models/Task');
const User = require('../models/User');
const Comment = require('../models/Comment');
const FileRecord = require('../models/FileRecord');
const Notification = require('../models/Notification');
const Milestone = require('../models/Milestone');
const AgentCheckpoint = require('../models/AgentCheckpoint');
const supabase = require('../config/supabase');
const { formatSize } = require('./fileController');
const { taskEmail: taskEmailHtml } = require('../services/emailTemplates');
const { audit } = require('../utils/audit');
const { deliver } = require('../services/notificationService');
const { isSystemAdmin } = require('../utils/roles');
const policy = require('../services/taskPolicy');
const workflow = require('../services/taskWorkflow');
const { ensureProjectKey, allocateTicketNumber, formatTicket } = require('../services/ticketService');

const { STATUS_LABELS, getAvailableTransitions } = workflow;
const { TASK_TYPES, EVIDENCE_KINDS } = Task;
const FILE_URL_TTL_SECONDS = 60 * 60;
const MAX_CRITERIA = 30;
const MAX_LABELS = 10;
const MAX_EVIDENCE = 50;
const MAX_DEPENDENCIES = 20;
const isId = v => mongoose.isValidObjectId(v);
const taskUrl = (project, task) => `/projects/${project._id}/tasks/${task._id}`;

function validateExternalUrl(url) {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function parseLabels(text) {
  const out = [];
  for (const raw of String(text || '').split(',')) {
    const l = raw.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-_.]/g, '').slice(0, 40);
    if (l && !out.includes(l)) out.push(l);
  }
  return out.slice(0, MAX_LABELS);
}

function parseCriteria(text) {
  return String(text || '').split(/\r?\n/)
    .map(l => l.replace(/^\s*[-*]\s*/, '').trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, MAX_CRITERIA);
}

function asArray(v) {
  if (v === undefined || v === null || v === '') return [];
  return Array.isArray(v) ? v : [v];
}

function parseChecklist(checklistItems) {
  return asArray(checklistItems).map(i => String(i).trim()).filter(Boolean).map(item => ({ item }));
}

/**
 * Validate parent and dependencies: same project, not self, one level of
 * subtasks, no dependency cycles. Returns { errors, parent, dependsOn }.
 */
async function validateRelations(project, taskId, parentId, dependsOnIds) {
  const errors = [];
  let parent = null;
  if (parentId) {
    if (!isId(parentId) || (taskId && String(parentId) === String(taskId))) {
      errors.push('Invalid parent task.');
    } else {
      const p = await Task.findOne({ _id: parentId, project: project._id }).select('parent').lean();
      if (!p) errors.push('Parent task must be in this project.');
      else if (p.parent) errors.push('Subtasks cannot have their own subtasks (one level only).');
      else if (taskId && await Task.exists({ parent: taskId })) errors.push('A task with subtasks cannot become a subtask.');
      else parent = p._id;
    }
  }

  const ids = [...new Set(asArray(dependsOnIds).map(String))].filter(isId).slice(0, MAX_DEPENDENCIES);
  if (taskId && ids.includes(String(taskId))) errors.push('A task cannot depend on itself.');
  const deps = ids.length ? await Task.find({ _id: { $in: ids }, project: project._id }).select('_id').lean() : [];
  if (deps.length !== ids.length) errors.push('Dependencies must be tasks in this project.');

  // Cycle check: walk the dependency graph from each dependency; reaching this task is a cycle.
  if (taskId && deps.length) {
    const seen = new Set();
    let frontier = deps.map(d => String(d._id));
    for (let depth = 0; frontier.length && depth < 50; depth++) {
      if (frontier.includes(String(taskId))) { errors.push('Those dependencies would create a cycle.'); break; }
      frontier.forEach(id => seen.add(id));
      const next = await Task.find({ _id: { $in: frontier }, project: project._id }).select('dependsOn').lean();
      frontier = [...new Set(next.flatMap(n => (n.dependsOn || []).map(String)))].filter(id => !seen.has(id));
    }
  }
  return { errors, parent, dependsOn: deps.map(d => d._id) };
}

async function getAssignableUsers(project, user, role) {
  const ids = project.members
    .filter(m => m.role !== 'viewer')
    .map(m => m.user._id || m.user);
  const users = await User.find({ _id: { $in: ids }, accountStatus: 'active' })
    .select('fullName email').sort({ fullName: 1 }).lean();
  // Only managers assign other people; contributors may take a task themselves.
  if (policy.isManagerRole(role)) return users;
  return users.filter(u => policy.sameId(u._id, user._id));
}

async function formContext(req, task = null) {
  const canManage = policy.isManagerRole(req.projectRole) || isSystemAdmin(req.user);
  const [assignableUsers, milestones, candidates] = await Promise.all([
    getAssignableUsers(req.project, req.user, req.projectRole),
    Milestone.find({ project: req.project._id, status: 'open' }).sort({ dueDate: 1 }).lean(),
    Task.find({ project: req.project._id, status: { $ne: 'archived' }, ...(task ? { _id: { $ne: task._id } } : {}) })
      .select('title ticketNumber parent isConfidential assignee createdBy').sort({ ticketNumber: 1, createdAt: 1 }).limit(300).lean()
  ]);
  const candidateTasks = candidates
    .filter(c => policy.canSeeTask(req.user, req.projectRole, c))
    .map(c => ({ ...c, ticket: formatTicket(req.project.key, c) }));
  return { assignableUsers, milestones, candidateTasks, taskTypes: TASK_TYPES, canManage };
}

async function validMilestone(project, milestoneId) {
  if (!milestoneId) return null;
  if (!isId(milestoneId)) return undefined;
  const m = await Milestone.findOne({ _id: milestoneId, project: project._id }).select('_id').lean();
  return m ? m._id : undefined;
}

async function notifyAssigned(req, task, assigneeId) {
  if (!assigneeId || policy.sameId(assigneeId, req.user._id)) return;
  const path = taskUrl(req.project, task);
  const assignee = await User.findById(assigneeId).select('email fullName accountStatus notificationPrefs').lean();
  await deliver({
    recipient: assignee || assigneeId,
    type: 'task_assigned',
    message: `You have been assigned to "${task.title}" in ${req.project.name}.`,
    link: { link: path, projectId: req.project._id, taskId: task._id },
    email: {
      subject: `You've been assigned to "${task.title}"`,
      html: taskEmailHtml(assignee ? assignee.fullName : '', `You have been assigned to <strong>${esc(task.title)}</strong> in <strong>${esc(req.project.name)}</strong>.`, path)
    }
  });
}

// GET /projects/:projectId/tasks/new
async function getNewTask(req, res) {
  const ctx = await formContext(req);
  let parentTask = null;
  if (req.query.parent && isId(req.query.parent)) {
    parentTask = ctx.candidateTasks.find(c => c._id.toString() === String(req.query.parent) && !c.parent) || null;
  }
  res.render('tasks/new', { title: 'New Task', project: req.project, ...ctx, parentTask, errors: [] });
}

// POST /projects/:projectId/tasks
async function createTask(req, res) {
  const { title, description, assigneeId, priority, dueDate, isConfidential,
    requiresLeadApproval, externalUrl, checklistItems, type } = req.body;
  const canManage = policy.isManagerRole(req.projectRole) || isSystemAdmin(req.user);
  const errors = [];

  if (!title || !String(title).trim()) errors.push('Task title is required.');
  if (externalUrl && !validateExternalUrl(externalUrl)) errors.push('External URL must start with http:// or https://');
  if (assigneeId) {
    if (!isId(assigneeId) || !policy.isAssignableMember(req.project, assigneeId)) {
      errors.push('Assignee must be an active, non-viewer member of this project.');
    } else if (!canManage && !policy.sameId(assigneeId, req.user._id)) {
      errors.push('Only managers can assign tasks to other people.');
    }
  }
  if (type && !TASK_TYPES.includes(type)) errors.push('Invalid task type.');
  if (priority && !Task.PRIORITIES.includes(priority)) errors.push('Invalid priority.');

  let relations = { errors: [], parent: null, dependsOn: [] };
  let milestone = null;
  if (canManage) {
    relations = await validateRelations(req.project, null, req.body.parentId, req.body.dependsOn);
    milestone = await validMilestone(req.project, req.body.milestoneId);
    if (milestone === undefined) errors.push('Milestone must belong to this project.');
  }
  errors.push(...relations.errors);

  if (errors.length) {
    const ctx = await formContext(req);
    return res.status(422).render('tasks/new', { title: 'New Task', project: req.project, ...ctx, parentTask: null, errors, body: req.body });
  }

  const initialStatus = assigneeId ? 'assigned' : 'draft';
  await ensureProjectKey(req.project);
  const ticketNumber = await allocateTicketNumber(req.project._id);

  const task = await Task.create({
    title: String(title).trim(),
    description: description ? String(description).trim() : '',
    project: req.project._id,
    ticketNumber,
    type: type || 'task',
    assignee: assigneeId || null,
    createdBy: req.user._id,
    status: initialStatus,
    priority: priority || 'medium',
    dueDate: dueDate || null,
    isConfidential: isConfidential === 'on',
    requiresLeadApproval: canManage ? requiresLeadApproval === 'on' : false,
    externalUrl: externalUrl ? String(externalUrl).trim() : '',
    labels: parseLabels(req.body.labelsText),
    acceptanceCriteria: parseCriteria(req.body.acceptanceCriteriaText).map(text => ({ text })),
    checklist: parseChecklist(checklistItems),
    parent: relations.parent,
    dependsOn: relations.dependsOn,
    milestone: milestone || null,
    ownerAction: canManage ? String(req.body.ownerAction || '').trim().slice(0, 40) : '',
    statusHistory: [{ status: initialStatus, changedBy: req.user._id }]
  });

  await notifyAssigned(req, task, assigneeId);

  req.session.flash = { success: `Task ${formatTicket(req.project.key, task)} "${task.title}" created.` };
  res.redirect(taskUrl(req.project, task));
}

// GET /projects/:projectId/tasks/:taskId
async function getTask(req, res) {
  const task = req.task;
  if (!policy.canSeeTask(req.user, req.projectRole, task)) {
    return res.render('tasks/locked', { title: 'Confidential Task', project: req.project });
  }

  const canEdit = policy.canEditTask(req.user, req.projectRole, task);
  const canManage = policy.isManagerRole(req.projectRole) || isSystemAdmin(req.user);

  // Explain each available status action, including why it is blocked.
  const transitions = getAvailableTransitions(req.projectRole, task.status).map(s => ({
    status: s,
    label: STATUS_LABELS[s],
    blockedReason: workflow.checkTransition({
      task, user: req.user, projectRole: req.projectRole, newStatus: s,
      note: 'x', criteriaMet: (task.acceptanceCriteria || []).map(() => true)
    })
  }));
  const availableTransitions = transitions.map(t => t.status);
  const selfReview = task.status === 'ready_for_review' &&
    (policy.sameId(task.assignee, req.user._id) || policy.sameId(task.submittedBy, req.user._id));

  const COMMENTS_PAGE_SIZE = 20;
  const showAllComments = req.query.allComments === '1';

  const [totalComments, files, subtasks, dependencies, dependents, milestone, checkpoints, parentTask] = await Promise.all([
    Comment.countDocuments({ task: task._id }),
    FileRecord.find({ task: task._id }).populate('uploadedBy', 'fullName').sort({ createdAt: -1 }).lean(),
    Task.find({ parent: task._id, project: req.project._id }).select('title ticketNumber status isConfidential assignee createdBy').lean(),
    Task.find({ _id: { $in: task.dependsOn || [] }, project: req.project._id }).select('title ticketNumber status isConfidential assignee createdBy').lean(),
    Task.find({ dependsOn: task._id, project: req.project._id }).select('title ticketNumber status isConfidential assignee createdBy').lean(),
    task.milestone ? Milestone.findOne({ _id: task.milestone, project: req.project._id }).lean() : null,
    AgentCheckpoint.find({ task: task._id }).sort({ updatedAt: -1 }).limit(10).lean(),
    task.parent ? Task.findOne({ _id: task.parent, project: req.project._id }).select('title ticketNumber isConfidential assignee createdBy').lean() : null
  ]);

  // Related tasks are listed only if the viewer may see them.
  const related = list => list.map(t => ({
    ...t,
    ticket: formatTicket(req.project.key, t),
    visible: policy.canSeeTask(req.user, req.projectRole, t)
  }));

  let comments;
  if (showAllComments || totalComments <= COMMENTS_PAGE_SIZE) {
    comments = await Comment.find({ task: task._id })
      .populate('author', 'fullName').sort({ createdAt: 1 }).lean();
  } else {
    // Load the most recent COMMENTS_PAGE_SIZE, then reverse to show oldest-first
    comments = await Comment.find({ task: task._id })
      .populate('author', 'fullName').sort({ createdAt: -1 })
      .limit(COMMENTS_PAGE_SIZE).lean();
    comments.reverse();
  }

  const olderCount = showAllComments ? 0 : Math.max(0, totalComments - comments.length);

  // The storage bucket is private: every file link is a short-lived signed URL.
  for (const f of files) {
    f.url = null;
    try {
      const { data, error } = await supabase.storage.from(f.bucket).createSignedUrl(f.filePath, FILE_URL_TTL_SECONDS);
      if (error) throw error;
      f.url = data?.signedUrl || null;
    } catch (err) {
      console.error('Signed URL error:', err.message);
    }
  }

  const pinned = (req.user.pinnedTasks || []).some(id => policy.sameId(id, task._id));

  res.render('tasks/show', {
    title: task.title,
    project: req.project,
    task,
    ticket: formatTicket(req.project.key, task),
    canEdit,
    canManage,
    availableTransitions,
    transitions,
    selfReview,
    isSysAdmin: isSystemAdmin(req.user),
    statusLabels: STATUS_LABELS,
    projectRole: req.projectRole,
    comments,
    totalComments,
    olderCount,
    files,
    formatSize,
    subtasks: related(subtasks),
    dependencies: related(dependencies),
    dependents: related(dependents),
    parentTask: parentTask ? related([parentTask])[0] : null,
    milestone,
    checkpoints,
    pinned,
    evidenceKinds: EVIDENCE_KINDS
  });
}

// GET /projects/:projectId/tasks/:taskId/edit
async function getEditTask(req, res) {
  const task = req.task;
  if (!policy.canEditTask(req.user, req.projectRole, task)) return res.status(403).render('errors/403', { title: '403 Forbidden' });
  const ctx = await formContext(req, task);
  res.render('tasks/edit', { title: `Edit — ${task.title}`, project: req.project, task, ...ctx, errors: [] });
}

const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// POST /projects/:projectId/tasks/:taskId/edit
async function updateTask(req, res) {
  const task = req.task;
  const role = req.projectRole;
  if (!policy.canEditTask(req.user, role, task)) return res.status(403).render('errors/403', { title: '403 Forbidden' });
  const canManage = policy.isManagerRole(role) || isSystemAdmin(req.user);
  const may = field => canManage || policy.canEditField(role, field);

  const { title, description, assigneeId, priority, dueDate, isConfidential,
    requiresLeadApproval, externalUrl, checklistItems, type } = req.body;
  const errors = [];

  if (!title || !String(title).trim()) errors.push('Task title is required.');
  if (externalUrl && !validateExternalUrl(externalUrl)) errors.push('External URL must start with http:// or https://');
  if (may('assigneeId') && assigneeId && (!isId(assigneeId) || !policy.isAssignableMember(req.project, assigneeId))) {
    errors.push('Assignee must be an active, non-viewer member of this project.');
  }
  if (type && !TASK_TYPES.includes(type)) errors.push('Invalid task type.');
  if (priority && !Task.PRIORITIES.includes(priority)) errors.push('Invalid priority.');

  const newTitle = String(title || '').trim();
  const newDescription = description ? String(description).trim() : '';
  const newCriteria = parseCriteria(req.body.acceptanceCriteriaText);
  const oldCriteria = (task.acceptanceCriteria || []).map(c => c.text);
  const materialChange = newTitle !== task.title || newDescription !== (task.description || '') || !sameList(newCriteria, oldCriteria);

  // Finished work is locked: reopen it first so a fresh review covers the change.
  if (task.status === 'completed' && materialChange) {
    errors.push('This task is completed. Reopen it before changing its title, description or criteria.');
  }

  let relations = null;
  let milestone = task.milestone;
  if (canManage) {
    relations = await validateRelations(req.project, task._id, req.body.parentId, req.body.dependsOn);
    errors.push(...relations.errors);
    milestone = await validMilestone(req.project, req.body.milestoneId);
    if (milestone === undefined) errors.push('Milestone must belong to this project.');
  }

  if (errors.length) {
    const ctx = await formContext(req, task);
    return res.status(422).render('tasks/edit', {
      title: `Edit — ${task.title}`, project: req.project,
      task: { ...task.toObject(), ...req.body, assignee: task.assignee }, ...ctx, errors
    });
  }

  const prevAssigneeId = task.assignee ? policy.idOf(task.assignee).toString() : null;

  task.title = newTitle;
  task.description = newDescription;
  task.priority = priority || task.priority;
  task.type = type || task.type || 'task';
  task.dueDate = dueDate || null;
  task.externalUrl = externalUrl ? String(externalUrl).trim() : '';
  task.labels = parseLabels(req.body.labelsText);
  const checklist = parseChecklist(checklistItems);
  if (checklist.length > 0) task.checklist = checklist;
  if (!sameList(newCriteria, oldCriteria)) {
    // Keep "met" only for criteria whose text did not change.
    const metByText = new Map((task.acceptanceCriteria || []).map(c => [c.text, c.met]));
    task.acceptanceCriteria = newCriteria.map(text => ({ text, met: !!metByText.get(text) }));
  }

  if (canManage) {
    task.assignee = assigneeId || null;
    task.isConfidential = isConfidential === 'on';
    task.requiresLeadApproval = requiresLeadApproval === 'on';
    task.parent = relations.parent;
    task.dependsOn = relations.dependsOn;
    task.milestone = milestone || null;
    task.ownerAction = String(req.body.ownerAction || '').trim().slice(0, 40);
  }

  if (task.assignee && task.status === 'draft') {
    task.status = 'assigned';
    task.statusHistory.push({ status: 'assigned', changedBy: req.user._id });
  }

  // A material edit after approval (or during review) needs a fresh review.
  let invalidated = false;
  if (materialChange && ['approved', 'ready_for_review'].includes(task.status) && task.qaReview && task.qaReview.decision) {
    invalidated = true;
  }
  if (materialChange && task.status === 'approved') {
    task.status = 'ready_for_review';
    task.qaReview = { reviewedBy: null, decision: null, note: '', reviewedAt: null, override: false };
    task.acceptanceCriteria.forEach(c => { c.met = false; });
    task.statusHistory.push({ status: 'ready_for_review', changedBy: req.user._id, note: 'Approval reset: task changed after QA approval' });
    invalidated = true;
  }
  task.version = (task.version || 0) + 1;

  await task.save();

  const newAssigneeId = task.assignee ? policy.idOf(task.assignee).toString() : null;
  if (newAssigneeId && newAssigneeId !== prevAssigneeId) await notifyAssigned(req, task, newAssigneeId);

  req.session.flash = { success: invalidated ? 'Task updated. The change needs a fresh QA review.' : 'Task updated.' };
  res.redirect(taskUrl(req.project, task));
}

// POST /projects/:projectId/tasks/:taskId/duplicate
async function duplicateTask(req, res) {
  const src = req.task;
  await ensureProjectKey(req.project);
  const ticketNumber = await allocateTicketNumber(req.project._id);
  const copy = await Task.create({
    project:             req.project._id,
    ticketNumber,
    title:               `Copy of ${src.title}`.slice(0, 300),
    description:         src.description || '',
    type:                src.type || 'task',
    priority:            src.priority,
    dueDate:             src.dueDate,
    externalUrl:         src.externalUrl || '',
    isConfidential:      src.isConfidential,
    requiresLeadApproval: src.requiresLeadApproval,
    labels:              src.labels || [],
    milestone:           src.milestone || null,
    checklist:           (src.checklist || []).map(c => ({ item: c.item, completed: false })),
    acceptanceCriteria:  (src.acceptanceCriteria || []).map(c => ({ text: c.text, met: false })),
    status:              'draft',
    assignee:            null,
    createdBy:           req.user._id,
    statusHistory:       [{ status: 'draft', changedBy: req.user._id, note: `Duplicated from ${formatTicket(req.project.key, src)}` }]
  });
  req.session.flash = { success: `Task duplicated as "${copy.title}".` };
  res.redirect(`/projects/${req.project._id}/tasks/${copy._id}/edit`);
}

// POST /projects/:projectId/tasks/:taskId/archive
async function archiveTask(req, res) {
  if (!policy.isManagerRole(req.projectRole) && !isSystemAdmin(req.user)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }
  const task = req.task;
  if (task.status === 'archived') return res.redirect(`/projects/${req.project._id}/tasks`);
  task.status = 'archived';
  task.archivedAt = new Date();
  task.version = (task.version || 0) + 1;
  task.statusHistory.push({ status: 'archived', changedBy: req.user._id });
  await task.save();
  await audit('task_archived', req.user, { targetType: 'task', targetId: task._id, targetName: task.title, projectId: req.project._id });
  req.session.flash = { success: `Task "${task.title}" archived. Managers can restore it from the task page.` };
  res.redirect(`/projects/${req.project._id}/tasks`);
}

// POST /projects/:projectId/tasks/:taskId/restore
async function restoreTask(req, res) {
  if (!policy.isManagerRole(req.projectRole) && !isSystemAdmin(req.user)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }
  const task = req.task;
  if (task.status !== 'archived') return res.redirect(taskUrl(req.project, task));
  // Back to the last status before archiving.
  const prior = [...(task.statusHistory || [])].reverse().find(h => h.status && h.status !== 'archived');
  const status = prior ? prior.status : 'draft';
  task.status = status;
  task.archivedAt = null;
  task.version = (task.version || 0) + 1;
  task.statusHistory.push({ status, changedBy: req.user._id, note: 'Restored from archive' });
  await task.save();
  await audit('task_restored', req.user, { targetType: 'task', targetId: task._id, targetName: task.title, projectId: req.project._id });
  req.session.flash = { success: `Task restored to "${STATUS_LABELS[status]}".` };
  res.redirect(taskUrl(req.project, task));
}

// POST /projects/:projectId/tasks/:taskId/delete
// Permanent delete stays available to managers (owner decision 2026-06-16) and is audited.
async function deleteTask(req, res) {
  if (!policy.isManagerRole(req.projectRole) && !isSystemAdmin(req.user)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }
  const taskId = req.task._id;
  const title = req.task.title;
  const ticket = formatTicket(req.project.key, req.task);

  const files = await FileRecord.find({ task: taskId }).select('bucket filePath').lean();
  for (const f of files) {
    try { await supabase.storage.from(f.bucket).remove([f.filePath]); }
    catch (err) { console.error('Storage delete error on task delete:', err.message); }
  }

  await Promise.all([
    Comment.deleteMany({ task: taskId }),
    FileRecord.deleteMany({ task: taskId }),
    Notification.deleteMany({ task: taskId }),
    AgentCheckpoint.deleteMany({ task: taskId }),
    // Remove references so no task points at a deleted one.
    Task.updateMany({ project: req.project._id, dependsOn: taskId }, { $pull: { dependsOn: taskId } }),
    Task.updateMany({ project: req.project._id, parent: taskId }, { $set: { parent: null } }),
    Task.findByIdAndDelete(taskId),
  ]);

  await audit('task_deleted', req.user, {
    targetType: 'task', targetId: taskId, targetName: title,
    projectId: req.project._id, meta: { ticket }
  });

  req.session.flash = { success: `Task "${title}" permanently deleted.` };
  res.redirect(`/projects/${req.project._id}/tasks`);
}

// POST /projects/:projectId/tasks/:taskId/checklist/:index/toggle
async function toggleChecklistItem(req, res) {
  const task = req.task;
  if (!policy.canEditTask(req.user, req.projectRole, task)) {
    req.session.flash = { error: 'You cannot edit this task.' };
    return res.redirect(taskUrl(req.project, task));
  }

  const index = parseInt(req.params.index, 10);
  if (isNaN(index) || index < 0 || index >= task.checklist.length) {
    req.session.flash = { error: 'Invalid checklist item.' };
    return res.redirect(taskUrl(req.project, task));
  }

  task.checklist[index].completed = !task.checklist[index].completed;
  await task.save();

  res.redirect(`${taskUrl(req.project, task)}#checklist`);
}

// POST /projects/:projectId/tasks/:taskId/evidence
async function addEvidence(req, res) {
  const task = req.task;
  const back = `${taskUrl(req.project, task)}#evidence`;
  const canAdd = policy.canEditTask(req.user, req.projectRole, task) || policy.isElevatedRole(req.projectRole);
  if (!canAdd) {
    req.session.flash = { error: 'You cannot add evidence to this task.' };
    return res.redirect(back);
  }
  const url = String(req.body.url || '').trim().slice(0, 2000);
  const kind = EVIDENCE_KINDS.includes(req.body.kind) ? req.body.kind : 'link';
  const label = String(req.body.label || '').trim().slice(0, 200);
  if (!url || !validateExternalUrl(url)) {
    req.session.flash = { error: 'Evidence must be an http:// or https:// link.' };
    return res.redirect(back);
  }
  if ((task.evidence || []).length >= MAX_EVIDENCE) {
    req.session.flash = { error: `A task can hold at most ${MAX_EVIDENCE} evidence links.` };
    return res.redirect(back);
  }
  await Task.updateOne({ _id: task._id }, {
    $push: { evidence: { kind, url, label, source: 'user', addedBy: req.user._id, addedAt: new Date() } }
  });
  req.session.flash = { success: 'Evidence added.' };
  res.redirect(back);
}

// POST /projects/:projectId/tasks/:taskId/evidence/:evidenceId/delete
async function deleteEvidence(req, res) {
  const task = req.task;
  const back = `${taskUrl(req.project, task)}#evidence`;
  const item = (task.evidence || []).find(e => e._id.toString() === String(req.params.evidenceId));
  if (!item) return res.redirect(back);
  const canDelete = policy.isManagerRole(req.projectRole) || isSystemAdmin(req.user) || policy.sameId(item.addedBy, req.user._id);
  // Evidence that a completed review relied on stays put.
  if (!canDelete || ['approved', 'completed'].includes(task.status)) {
    req.session.flash = { error: 'This evidence cannot be removed now.' };
    return res.redirect(back);
  }
  await Task.updateOne({ _id: task._id }, { $pull: { evidence: { _id: item._id } } });
  req.session.flash = { success: 'Evidence removed.' };
  res.redirect(back);
}

// POST /projects/:projectId/tasks/:taskId/pin
async function togglePin(req, res) {
  const task = req.task;
  const pinned = (req.user.pinnedTasks || []).some(id => policy.sameId(id, task._id));
  if (pinned) {
    await User.updateOne({ _id: req.user._id }, { $pull: { pinnedTasks: task._id } });
  } else {
    if ((req.user.pinnedTasks || []).length >= 50) {
      req.session.flash = { error: 'You can pin at most 50 tasks.' };
      return res.redirect(taskUrl(req.project, task));
    }
    await User.updateOne({ _id: req.user._id }, { $addToSet: { pinnedTasks: task._id } });
  }
  req.session.flash = { success: pinned ? 'Task unpinned.' : 'Task pinned to My Tasks.' };
  res.redirect(taskUrl(req.project, task));
}

module.exports = {
  getNewTask, createTask, getTask, getEditTask, updateTask,
  duplicateTask, archiveTask, restoreTask, deleteTask, toggleChecklistItem,
  addEvidence, deleteEvidence, togglePin,
  parseLabels, parseCriteria, validateRelations, validateExternalUrl
};
