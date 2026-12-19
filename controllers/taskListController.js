/**
 * Task list views: project task list, bulk actions, Kanban, all tasks and My Tasks.
 * Visibility rules come from services/taskPolicy.js.
 */
const mongoose = require('mongoose');
const Task = require('../models/Task');
const User = require('../models/User');
const Project = require('../models/Project');
const { isSystemAdmin } = require('../utils/roles');
const { containsFilter } = require('../utils/escapeRegex');
const policy = require('../services/taskPolicy');
const workflow = require('../services/taskWorkflow');
const { parseTicket, formatTicket } = require('../services/ticketService');

const { STATUS_LABELS } = workflow;
const { TASK_TYPES } = Task;
const isId = v => mongoose.isValidObjectId(v);

/**
 * Text search: a ticket ID ("HT-12" or "12") matches the ticket number,
 * anything else matches title or label.
 */
function searchFilter(search, projectKey) {
  const text = String(search || '').trim();
  if (!text) return null;
  const ticket = parseTicket(text);
  if (ticket && (!projectKey || ticket.key === projectKey)) return { ticketNumber: ticket.number };
  if (/^#?\d{1,9}$/.test(text)) return { ticketNumber: Number(text.replace('#', '')) };
  const rx = containsFilter(text);
  return { $or: [{ title: rx }, { labels: text.toLowerCase().slice(0, 40) }] };
}

// GET /projects/:projectId/tasks
async function listTasks(req, res) {
  const { status, priority, search, assigneeId, sort, type, label } = req.query;
  const filter = { project: req.project._id, status: { $ne: 'archived' } };
  if (status && STATUS_LABELS[status]) filter.status = status;
  if (priority) filter.priority = String(priority);
  if (type && TASK_TYPES.includes(type)) filter.type = type;
  if (label) filter.labels = String(label).toLowerCase().slice(0, 40);
  if (assigneeId === 'unassigned') filter.assignee = null;
  else if (assigneeId && isId(assigneeId)) filter.assignee = assigneeId;
  const sf = searchFilter(search, req.project.key);
  if (sf) Object.assign(filter, sf);

  const sortMap = {
    'due_asc': { dueDate: 1 },
    'priority': { priority: -1 },
    'status': { status: 1 },
    'ticket': { ticketNumber: 1 },
    'newest': { createdAt: -1 }
  };
  const sortOrder = sortMap[sort] || { createdAt: -1 };

  const tasks = await Task.find(filter)
    .populate('assignee', 'fullName')
    .populate('createdBy', 'fullName')
    .sort(sortOrder)
    .limit(500)
    .lean();

  const visibleTasks = tasks.map(t => ({
    ...t,
    ticket: formatTicket(req.project.key, t),
    visible: policy.canSeeTask(req.user, req.projectRole, t)
  }));

  // Build assignee list for filter dropdown
  const memberIds = req.project.members.map(m => m.user._id || m.user);
  const assignableUsers = await User.find({ _id: { $in: memberIds }, accountStatus: 'active' })
    .select('fullName').sort({ fullName: 1 }).lean();

  res.render('tasks/list', {
    title: 'Tasks',
    project: req.project,
    tasks: visibleTasks,
    statusLabels: STATUS_LABELS,
    taskTypes: TASK_TYPES,
    bulkStatuses: workflow.BULK_STATUSES,
    assignableUsers,
    filters: {
      status: status || '', priority: priority || '', search: search || '', assigneeId: assigneeId || '',
      sort: sort || '', type: type || '', label: label || ''
    },
    canBulk: policy.isManagerRole(req.projectRole) || isSystemAdmin(req.user),
    projectRole: req.projectRole
  });
}

// POST /projects/:projectId/tasks/bulk
// Status changes go through the workflow one task at a time, and review
// outcomes (approve, return, complete) can never be bulk-applied.
async function bulkUpdateTasks(req, res) {
  const back = `/projects/${req.project._id}/tasks`;
  if (!policy.isManagerRole(req.projectRole) && !isSystemAdmin(req.user)) {
    req.session.flash = { error: 'You do not have permission to bulk update tasks.' };
    return res.redirect(back);
  }

  const { action } = req.body;
  let taskIds = req.body.taskIds;
  if (!taskIds) {
    req.session.flash = { error: 'No tasks selected.' };
    return res.redirect(back);
  }
  if (!Array.isArray(taskIds)) taskIds = [taskIds];
  taskIds = taskIds.filter(isId).slice(0, 200);

  if (action === 'status') {
    const newStatus = req.body.statusValue;
    if (!workflow.BULK_STATUSES.includes(newStatus)) {
      req.session.flash = { error: 'Review outcomes cannot be applied in bulk. Open each task to approve, return or complete it.' };
      return res.redirect(back);
    }
    const tasks = await Task.find({ _id: { $in: taskIds }, project: req.project._id, status: { $ne: 'archived' } });
    let changed = 0;
    const skipped = [];
    for (const task of tasks) {
      if (task.status === newStatus) continue;
      try {
        await workflow.transition({
          task, user: req.user, projectRole: req.projectRole, newStatus,
          note: req.body.note || 'Bulk update'
        });
        changed++;
      } catch (err) {
        if (!(err instanceof workflow.WorkflowError)) throw err;
        skipped.push(task.title);
      }
    }
    const msg = `Updated ${changed} task${changed !== 1 ? 's' : ''} to "${STATUS_LABELS[newStatus]}".`;
    req.session.flash = skipped.length
      ? { error: `${msg} Skipped ${skipped.length} (status change not allowed from their current status).` }
      : { success: msg };
  } else if (action === 'priority') {
    const newPriority = req.body.priorityValue;
    if (!Task.PRIORITIES.includes(newPriority)) {
      req.session.flash = { error: 'Invalid priority.' };
      return res.redirect(back);
    }
    const r = await Task.updateMany(
      { _id: { $in: taskIds }, project: req.project._id, status: { $ne: 'archived' } },
      { $set: { priority: newPriority } }
    );
    req.session.flash = { success: `Updated priority for ${r.modifiedCount} task${r.modifiedCount !== 1 ? 's' : ''}.` };
  } else {
    req.session.flash = { error: 'Unknown bulk action.' };
  }

  res.redirect(back);
}

// GET /projects/:projectId/kanban
async function getKanban(req, res) {
  const COLUMNS = [
    { key: 'draft', label: 'Draft', statuses: ['draft'] },
    { key: 'assigned', label: 'Assigned', statuses: ['assigned'] },
    { key: 'in_progress', label: 'In Progress', statuses: ['in_progress'] },
    { key: 'review', label: 'Review', statuses: ['ready_for_review', 'returned_for_refinement'] },
    { key: 'approved', label: 'Approved', statuses: ['approved'] },
    { key: 'done', label: 'Done', statuses: ['completed'] },
    { key: 'blocked', label: 'Blocked', statuses: ['blocked'] }
  ];

  const tasks = await Task.find({ project: req.project._id, status: { $ne: 'archived' } })
    .populate('assignee', 'fullName')
    .limit(1000)
    .lean();

  const columns = COLUMNS.map(col => ({
    ...col,
    tasks: tasks
      .filter(t => col.statuses.includes(t.status))
      .map(t => {
        const visible = policy.canSeeTask(req.user, req.projectRole, t);
        return {
          ...t,
          visible,
          ticket: formatTicket(req.project.key, t),
          // Keyboard/touch alternative to drag and drop: same server rules.
          transitions: visible ? workflow.getAvailableTransitions(req.projectRole, t.status) : []
        };
      })
  }));

  res.render('projects/kanban', {
    title: `${req.project.name} — Kanban`,
    project: req.project,
    columns,
    statusLabels: STATUS_LABELS,
    projectRole: req.projectRole
  });
}

// GET /tasks — global task search across all accessible projects
async function listAllTasks(req, res) {
  const { search, status, priority, projectId, assigneeId, sort, type } = req.query;

  // Only projects the user can open, and only tasks they may see in each.
  const accessibleProjects = await Project.find(policy.accessibleProjectFilter(req.user))
    .select('_id name key members').sort({ name: 1 }).lean();
  let scope = accessibleProjects;
  if (projectId) scope = accessibleProjects.filter(p => p._id.toString() === String(projectId));

  const filter = { $and: [policy.visibleTaskFilter(req.user, scope), { status: { $ne: 'archived' } }] };
  if (status && STATUS_LABELS[status]) filter.$and.push({ status });
  if (priority) filter.$and.push({ priority: String(priority) });
  if (type && TASK_TYPES.includes(type)) filter.$and.push({ type });
  if (assigneeId === 'mine') filter.$and.push({ assignee: req.user._id });
  else if (assigneeId === 'unassigned') filter.$and.push({ assignee: null });
  if (search) {
    const ticket = parseTicket(search);
    const keyProject = ticket && scope.find(p => p.key === ticket.key);
    if (keyProject) filter.$and.push({ project: keyProject._id, ticketNumber: ticket.number });
    else filter.$and.push({ $or: [{ title: containsFilter(search) }, { labels: String(search).trim().toLowerCase().slice(0, 40) }] });
  }

  const sortMap = {
    'due_asc': { dueDate: 1 },
    'priority': { priority: -1 },
    'status': { status: 1 },
    'newest': { createdAt: -1 }
  };
  const sortOrder = sortMap[sort] || { updatedAt: -1 };

  const PAGE_SIZE = 25;
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const total = await Task.countDocuments(filter);
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  const safePage = Math.min(page, totalPages);

  const tasks = await Task.find(filter)
    .populate('project', 'name key')
    .populate('assignee', 'fullName')
    .sort(sortOrder)
    .skip((safePage - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .lean();
  tasks.forEach(t => { t.ticket = formatTicket(t.project && t.project.key, t); });

  const qp = new URLSearchParams();
  if (search)    qp.set('search', search);
  if (status)    qp.set('status', status);
  if (priority)  qp.set('priority', priority);
  if (projectId) qp.set('projectId', projectId);
  if (assigneeId) qp.set('assigneeId', assigneeId);
  if (sort)      qp.set('sort', sort);
  if (type)      qp.set('type', type);

  res.render('tasks/all', {
    title: 'All Tasks',
    tasks,
    accessibleProjects: accessibleProjects.map(p => ({ _id: p._id, name: p.name })),
    statusLabels: STATUS_LABELS,
    taskTypes: TASK_TYPES,
    filters: { search: search || '', status: status || '', priority: priority || '', projectId: projectId || '', assigneeId: assigneeId || '', sort: sort || '', type: type || '' },
    pagination: { page: safePage, totalPages, total, queryBase: qp.toString() }
  });
}

// GET /tasks/my-tasks
async function getMyTasks(req, res) {
  const { status, project: projectFilter, showCompleted, sort = 'dueDate' } = req.query;

  const query = { assignee: req.user._id };
  if (showCompleted === '1') {
    query.status = { $ne: 'archived' };
  } else {
    query.status = { $nin: ['archived', 'completed'] };
  }
  if (status && STATUS_LABELS[status]) query.status = status;
  if (projectFilter && isId(projectFilter)) query.project = projectFilter;

  const memberProjects = await Project.find({ 'members.user': req.user._id, status: { $ne: 'archived' } })
    .select('name _id key members').sort({ name: 1 }).lean();
  // My Tasks lists only tasks in projects the user still belongs to.
  const memberIds = memberProjects.map(p => p._id);
  if (!isSystemAdmin(req.user)) {
    const allowed = memberIds.map(String);
    query.project = query.project
      ? (allowed.includes(String(query.project)) ? query.project : { $in: [] })
      : { $in: memberIds };
  }

  const tasks = await Task.find(query)
    .populate('project', 'name _id key')
    .sort(sort === 'priority' ? { priority: -1, dueDate: 1 } : { dueDate: 1, createdAt: -1 })
    .limit(500)
    .lean();

  // Review queue: work waiting for this user's review (never their own work).
  const reviewProjectIds = memberProjects
    .filter(p => policy.isElevatedRole(policy.projectRoleOf(req.user, p)))
    .map(p => p._id);
  const reviewQueue = reviewProjectIds.length ? await Task.find({
    project: { $in: reviewProjectIds },
    status: { $in: ['ready_for_review', 'approved'] },
    assignee: { $ne: req.user._id },
    submittedBy: { $ne: req.user._id }
  }).populate('project', 'name _id key').sort({ submittedAt: 1, updatedAt: 1 }).limit(50).lean() : [];
  // Lead sign-off items only for managers; QA reviewers see items awaiting QA.
  const managerProjectIds = new Set(memberProjects
    .filter(p => policy.isManagerRole(policy.projectRoleOf(req.user, p))).map(p => p._id.toString()));
  const queue = reviewQueue.filter(t => t.status === 'ready_for_review' ||
    (t.requiresLeadApproval && managerProjectIds.has(t.project._id.toString())));

  // Pinned tasks the user can still see.
  const pinnedIds = (req.user.pinnedTasks || []).map(String);
  const pinned = pinnedIds.length ? await Task.find({
    $and: [{ _id: { $in: pinnedIds }, status: { $ne: 'archived' } }, policy.visibleTaskFilter(req.user, memberProjects)]
  }).populate('project', 'name _id key').lean() : [];

  const withTicket = t => ({ ...t, ticket: formatTicket(t.project && t.project.key, t) });

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const weekEnd = new Date(now);
  weekEnd.setDate(weekEnd.getDate() + 7);

  const overdue = [], thisWeek = [], later = [], blocked = [];
  for (const raw of tasks) {
    const task = withTicket(raw);
    if (task.status === 'blocked') { blocked.push(task); continue; }
    if (!task.dueDate) { later.push(task); continue; }
    const due = new Date(task.dueDate);
    due.setHours(0, 0, 0, 0);
    if (due < now && task.status !== 'completed') overdue.push(task);
    else if (due <= weekEnd) thisWeek.push(task);
    else later.push(task);
  }

  res.render('tasks/my-tasks', {
    title: 'My Tasks',
    overdue,
    thisWeek,
    later,
    blocked,
    reviewQueue: queue.map(withTicket),
    pinned: pinned.map(withTicket),
    total: tasks.length,
    projects: memberProjects.map(p => ({ _id: p._id, name: p.name })),
    filters: req.query,
    statusLabels: STATUS_LABELS
  });
}

module.exports = { listTasks, bulkUpdateTasks, getKanban, listAllTasks, getMyTasks, searchFilter };
