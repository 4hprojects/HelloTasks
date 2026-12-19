/**
 * Task access policy: one place for "who can see / edit / assign" rules.
 * Controllers, list views, exports, reports and the API all use these helpers,
 * so a rule cannot drift between screens. The server is the only enforcement
 * point; views only read the results.
 */
const { isSystemAdmin, normalizeRole, ELEVATED_ROLES, MANAGER_ROLES } = require('../utils/roles');

const idOf = v => (v && v._id ? v._id : v);
const sameId = (a, b) => !!a && !!b && idOf(a).toString() === idOf(b).toString();

/** Project role of a user: 'system_admin', the member role, or null for non-members. */
function projectRoleOf(user, project) {
  if (!user) return null;
  if (isSystemAdmin(user)) return 'system_admin';
  const m = (project.members || []).find(x => sameId(x.user, user._id));
  return m ? m.role : null;
}

function isManagerRole(role) {
  return role === 'system_admin' || MANAGER_ROLES.includes(role);
}

/** Elevated project roles (managers, QA) see confidential task content. */
function isElevatedRole(role) {
  return role === 'system_admin' || ELEVATED_ROLES.includes(role);
}

function canSeeTask(user, role, task) {
  if (!task.isConfidential) return true;
  if (isSystemAdmin(user) || isElevatedRole(role)) return true;
  return sameId(task.assignee, user._id) || sameId(task.createdBy, user._id);
}

/** Managers edit any task; members and QA edit tasks assigned to them. */
function canEditTask(user, role, task) {
  if (isSystemAdmin(user) || isManagerRole(role)) return true;
  const r = normalizeRole(role);
  return (r === 'member' || r === 'quality_manager') && sameId(task.assignee, user._id);
}

/**
 * Fields only managers may change: they control who does the work, who can see
 * it and which approval gates apply.
 */
const MANAGER_ONLY_FIELDS = ['assigneeId', 'isConfidential', 'requiresLeadApproval', 'milestoneId', 'parentId', 'dependsOn', 'ownerAction'];

function canEditField(role, field) {
  if (isManagerRole(role)) return true;
  return !MANAGER_ONLY_FIELDS.includes(field);
}

/** Assignees must be active, non-viewer members of the project. */
function isAssignableMember(project, userId) {
  const m = (project.members || []).find(x => sameId(x.user, userId));
  if (!m || normalizeRole(m.role) === 'viewer') return false;
  const u = m.user;
  return !(u && u.accountStatus && u.accountStatus !== 'active');
}

/**
 * Mongo filter for tasks a user may see across projects, without loading them.
 * projects: [{ _id, members }] the user can access.
 */
function visibleTaskFilter(user, projects) {
  if (isSystemAdmin(user)) return { project: { $in: projects.map(p => p._id) } };
  const full = [], limited = [];
  for (const p of projects) {
    (isElevatedRole(projectRoleOf(user, p)) ? full : limited).push(p._id);
  }
  const or = [];
  if (full.length) or.push({ project: { $in: full } });
  if (limited.length) {
    or.push({
      project: { $in: limited },
      $or: [{ isConfidential: { $ne: true } }, { assignee: user._id }, { createdBy: user._id }]
    });
  }
  return or.length ? { $or: or } : { _id: null };
}

/** Projects a user can open: all for system admins, otherwise memberships. */
function accessibleProjectFilter(user) {
  return isSystemAdmin(user) ? {} : { 'members.user': user._id };
}

module.exports = {
  idOf, sameId, projectRoleOf, isManagerRole, isElevatedRole,
  canSeeTask, canEditTask, canEditField, MANAGER_ONLY_FIELDS,
  isAssignableMember, visibleTaskFilter, accessibleProjectFilter,
};
