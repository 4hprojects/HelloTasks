const { createToken } = require('../utils/tokens');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Project = require('../models/Project');
const Task = require('../models/Task');
const User = require('../models/User');
const Comment = require('../models/Comment');
const FileRecord = require('../models/FileRecord');
const Notification = require('../models/Notification');
const supabase = require('../config/supabase');
const slugify = require('../utils/slugify');
const { sendEmail } = require('../services/emailService');
const { projectInviteEmail } = require('../services/emailTemplates');
const { audit } = require('../utils/audit');
const { canManage: roleCanManage, normalizeRole, isSystemAdmin, MANAGER_ROLES, ALL_PROJECT_ROLES } = require('../utils/roles');
const { INVITE_EXPIRY_MS } = require('../utils/constants');
const Milestone = require('../models/Milestone');
const { KEY_PATTERN, suggestKey } = require('../services/ticketService');

async function uniqueSlug(base, excludeId = null) {
  let slug = base;
  let i = 2;
  while (true) {
    const query = { slug };
    if (excludeId) query._id = { $ne: excludeId };
    const exists = await Project.findOne(query);
    if (!exists) return slug;
    slug = `${base}-${i++}`;
  }
}

// Project management needs a manager role in this project (or system admin).
// A workspace role alone no longer grants access to projects the user is not in.
function canManageProject(user, project) {
  if (isSystemAdmin(user)) return true;
  const role = project.getMemberRole ? project.getMemberRole(user._id) : null;
  return MANAGER_ROLES.includes(role);
}

function parseSources(text) {
  return [...new Set(String(text || '').split(',').map(x => x.trim().toLowerCase()).filter(x => /^[a-z0-9-]{2,30}$/.test(x)))].slice(0, 10);
}

/** Validate the integration and key fields shared by create and edit. */
async function projectExtras(body, project = null) {
  const errors = [];
  const out = {};
  const repo = String(body.githubRepo || '').trim().toLowerCase();
  if (repo && !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/.test(repo)) errors.push('GitHub repository must look like owner/name.');
  out.githubRepo = repo;
  out.intakeSources = parseSources(body.intakeSources);

  const key = String(body.key || '').trim().toUpperCase();
  const keyLocked = project && project.key && (project.taskCounter || 0) > 0;
  if (key && !keyLocked && (!project || key !== project.key)) {
    if (!KEY_PATTERN.test(key)) errors.push('Ticket prefix must be 2–10 letters or digits, starting with a letter.');
    else if (await Project.exists({ key, ...(project ? { _id: { $ne: project._id } } : {}) })) errors.push(`Ticket prefix ${key} is already used by another project.`);
    else out.key = key;
  }
  return { errors, out };
}

async function listProjects(req, res) {
  const { search, status } = req.query;
  const { isSystemAdmin } = require('../utils/roles');
  const filter = isSystemAdmin(req.user) ? {} : { 'members.user': req.user._id };
  if (status) filter.status = String(status);

  let projects = await Project.find(filter)
    .populate('createdBy', 'fullName')
    .sort({ createdAt: -1 })
    .lean();

  const total = projects.length;

  if (search) {
    const q = search.toLowerCase();
    projects = projects.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.description && p.description.toLowerCase().includes(q))
    );
  }

  res.render('projects/index', {
    title: 'Projects',
    projects,
    total,
    filters: { search: search || '', status: status || '' }
  });
}

async function getNewProject(req, res) {
  res.render('projects/new', { title: 'New Project', errors: [] });
}

async function createProject(req, res) {
  const { name, description, status } = req.body;
  const errors = [];

  if (!name || !name.trim()) errors.push('Project name is required.');
  const extras = await projectExtras(req.body);
  errors.push(...extras.errors);

  if (errors.length) {
    return res.status(422).render('projects/new', { title: 'New Project', errors, body: req.body });
  }

  try {
    const base = slugify(name);
    const slug = await uniqueSlug(base);

    const project = await Project.create({
      name: name.trim(),
      slug,
      key: extras.out.key || await suggestKey(name),
      githubRepo: extras.out.githubRepo,
      intakeSources: extras.out.intakeSources,
      description: description ? description.trim() : '',
      status: status || 'active',
      createdBy: req.user._id,
      members: [{ user: req.user._id, role: 'project_lead' }]
    });

    req.session.flash = { success: `Project "${project.name}" created.` };
    res.redirect(`/projects/${project._id}`);
  } catch (err) {
    console.error(err);
    req.session.flash = { error: 'Failed to create project. Please try again.' };
    res.redirect('/projects/new');
  }
}

async function getProject(req, res) {
  const project = await Project.findById(req.params.id)
    .populate('createdBy', 'fullName email')
    .populate('members.user', 'fullName email globalRole accountStatus')
    .lean();

  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  const sysAdmin = isSystemAdmin(req.user);
  const userMember = project.members.find(m => m.user && m.user._id.toString() === req.user._id.toString());
  project.members = project.members.filter(m => m.user);

  if (!sysAdmin && !userMember) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  const canManage = sysAdmin || (userMember && MANAGER_ROLES.includes(userMember.role));

  const [allUsers, taskTotal, taskInProgress, taskCompleted, taskBlocked, milestones, milestoneCounts] = await Promise.all([
    canManage
      ? User.find({ _id: { $nin: project.members.map(m => m.user._id) }, accountStatus: 'active' })
          .select('fullName email globalRole').lean()
      : Promise.resolve([]),
    Task.countDocuments({ project: project._id, status: { $ne: 'archived' } }),
    Task.countDocuments({ project: project._id, status: 'in_progress' }),
    Task.countDocuments({ project: project._id, status: 'completed' }),
    Task.countDocuments({ project: project._id, status: 'blocked' }),
    Milestone.find({ project: project._id }).sort({ status: -1, dueDate: 1 }).lean(),
    Task.aggregate([
      { $match: { project: project._id, milestone: { $ne: null }, status: { $ne: 'archived' } } },
      { $group: { _id: '$milestone', total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }
    ])
  ]);
  const countsBy = new Map(milestoneCounts.map(c => [c._id.toString(), c]));
  milestones.forEach(m => { const c = countsBy.get(m._id.toString()) || { total: 0, done: 0 }; m.total = c.total; m.done = c.done; });

  const taskStats = { total: taskTotal, inProgress: taskInProgress, completed: taskCompleted, blocked: taskBlocked };

  res.render('projects/show', { title: project.name, project, canManage, allUsers, userMember, taskStats, milestones });
}

async function getEditProject(req, res) {
  const project = await Project.findById(req.params.id).lean();
  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  const role = project.members.find(m => m.user.toString() === req.user._id.toString())?.role;
  if (!isSystemAdmin(req.user) && !MANAGER_ROLES.includes(role)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  res.render('projects/edit', { title: `Edit — ${project.name}`, project, errors: [] });
}

async function updateProject(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  const role = project.getMemberRole(req.user._id);
  if (!isSystemAdmin(req.user) && !MANAGER_ROLES.includes(role)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  const { name, description, status } = req.body;
  const errors = [];
  if (!name || !name.trim()) errors.push('Project name is required.');
  if (status && !['active', 'on_hold', 'completed', 'archived'].includes(status)) errors.push('Invalid status.');
  const extras = await projectExtras(req.body, project);
  errors.push(...extras.errors);
  if (errors.length) {
    return res.status(422).render('projects/edit', { title: `Edit — ${project.name}`, project: { ...project.toObject(), ...req.body, key: project.key, taskCounter: project.taskCounter }, errors });
  }

  try {
    const base = slugify(name);
    const slug = await uniqueSlug(base, project._id);

    project.name = name.trim();
    project.slug = slug;
    project.description = description ? description.trim() : '';
    project.status = status || project.status;
    if (extras.out.key) project.key = extras.out.key;
    project.githubRepo = extras.out.githubRepo;
    project.intakeSources = extras.out.intakeSources;
    await project.save();

    req.session.flash = { success: 'Project updated.' };
    res.redirect(`/projects/${project._id}`);
  } catch (err) {
    console.error(err);
    req.session.flash = { error: 'Failed to update project.' };
    res.redirect(`/projects/${req.params.id}/edit`);
  }
}

async function deleteProject(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  // Permanent project deletion is a system-admin action (PERMISSIONS 'project:delete');
  // managers archive instead.
  if (!isSystemAdmin(req.user)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  const projectId = project._id;
  const tasks = await Task.find({ project: projectId }).select('_id').lean();
  const taskIds = tasks.map(t => t._id);

  // Delete Supabase storage files
  const files = await FileRecord.find({ project: projectId }).select('bucket filePath').lean();
  for (const f of files) {
    try { await supabase.storage.from(f.bucket).remove([f.filePath]); }
    catch (err) { console.error('Storage delete error on project delete:', err.message); }
  }

  await Promise.all([
    Comment.deleteMany({ task: { $in: taskIds } }),
    FileRecord.deleteMany({ project: projectId }),
    Notification.deleteMany({ $or: [{ project: projectId }, { task: { $in: taskIds } }] }),
    Task.deleteMany({ project: projectId }),
    Milestone.deleteMany({ project: projectId }),
  ]);

  await Project.findByIdAndDelete(projectId);

  await audit('project_deleted', req.user, {
    targetType: 'project', targetId: projectId, targetName: project.name
  });

  req.session.flash = { success: `Project "${project.name}" deleted.` };
  res.redirect('/projects');
}

async function archiveProject(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  const role = project.getMemberRole(req.user._id);
  if (!isSystemAdmin(req.user) && !MANAGER_ROLES.includes(role)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  project.status = 'archived';
  await project.save();

  await audit('project_archived', req.user, {
    targetType: 'project', targetId: project._id, targetName: project.name
  });

  req.session.flash = { success: `Project "${project.name}" archived.` };
  res.redirect('/projects');
}

async function addMember(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  if (!canManageProject(req.user, project)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  const { userId, role } = req.body;
  if (!userId || !ALL_PROJECT_ROLES.includes(role)) {
    req.session.flash = { error: 'Invalid user or role.' };
    return res.redirect(`/projects/${project._id}`);
  }

  if (project.hasMember(userId)) {
    req.session.flash = { error: 'User is already a member of this project.' };
    return res.redirect(`/projects/${project._id}`);
  }

  const user = await User.findById(userId);
  if (!user) {
    req.session.flash = { error: 'User not found.' };
    return res.redirect(`/projects/${project._id}`);
  }

  project.members.push({ user: userId, role });
  await project.save();

  req.session.flash = { success: `${user.fullName} added as ${role.replace(/_/g, ' ')}.` };
  res.redirect(`/projects/${project._id}`);
}

async function removeMember(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  if (!canManageProject(req.user, project)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  const { userId } = req.body;

  const leads = project.members.filter(m => MANAGER_ROLES.includes(m.role));
  const targetMember = project.members.find(m => m.user.toString() === userId);

  if (targetMember && MANAGER_ROLES.includes(targetMember.role) && leads.length === 1) {
    req.session.flash = { error: 'Cannot remove the only Project Lead.' };
    return res.redirect(`/projects/${project._id}`);
  }

  project.members = project.members.filter(m => m.user.toString() !== userId);
  await project.save();

  await audit('member_removed', req.user, {
    targetType: 'user', targetId: userId,
    projectId: project._id, meta: { projectName: project.name }
  });

  req.session.flash = { success: 'Member removed.' };
  res.redirect(`/projects/${project._id}`);
}

async function inviteMember(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) return res.status(404).render('errors/404', { title: '404 Not Found' });

  if (!canManageProject(req.user, project)) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  const { email, fullName, role } = req.body;
  if (!email || !email.trim() || !fullName || !fullName.trim() || !ALL_PROJECT_ROLES.includes(role)) {
    req.session.flash = { error: 'Email, name, and a valid role are required.' };
    return res.redirect(`/projects/${project._id}`);
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim();

  let targetUser = await User.findOne({ email: cleanEmail });

  if (targetUser && project.hasMember(targetUser._id)) {
    req.session.flash = { error: 'That person is already a member of this project.' };
    return res.redirect(`/projects/${project._id}`);
  }

  if (targetUser && targetUser.accountStatus === 'suspended') {
    req.session.flash = { error: 'That user account is suspended and cannot be added.' };
    return res.redirect(`/projects/${project._id}`);
  }

  if (targetUser && targetUser.accountStatus === 'active') {
    project.members.push({ user: targetUser._id, role });
    await project.save();
    req.session.flash = { success: `${targetUser.fullName} added as ${role.replace(/_/g, ' ')}.` };
    return res.redirect(`/projects/${project._id}`);
  }

  // New or pending user — generate invite token
  const { token, hash: tokenHash } = createToken();
  const expires = new Date(Date.now() + INVITE_EXPIRY_MS);

  if (targetUser) {
    targetUser.fullName = cleanName;
    targetUser.inviteToken = tokenHash;
    targetUser.inviteExpires = expires;
    await targetUser.save();
  } else {
    const placeholderHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 12);
    targetUser = await User.create({
      fullName: cleanName,
      email: cleanEmail,
      passwordHash: placeholderHash,
      globalRole: 'viewer',
      accountStatus: 'pending',
      inviteToken: tokenHash,
      inviteExpires: expires
    });
  }

  project.members.push({ user: targetUser._id, role });
  await project.save();

  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const acceptLink = `${appUrl}/accept-invite/${token}`;

  try {
    await sendEmail(cleanEmail, `You've been invited to collaborate on ${project.name}`,
      projectInviteEmail(cleanName, req.user.fullName, project.name, acceptLink));
    req.session.flash = { success: `Invitation sent to ${cleanEmail}. They've been added as a pending member.` };
  } catch (err) {
    console.error('Invite email failed:', err);
    req.session.flash = { success: `${cleanEmail} added as a pending member, but the invite email could not be sent.` };
  }

  res.redirect(`/projects/${project._id}`);
}

module.exports = {
  listProjects, getNewProject, createProject,
  getProject, getEditProject, updateProject, deleteProject, archiveProject,
  addMember, removeMember, inviteMember
};
