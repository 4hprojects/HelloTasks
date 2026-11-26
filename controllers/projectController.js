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

function canManageProject(user, project) {
  return roleCanManage(user, project);
}

async function listProjects(req, res) {
  const { search, status } = req.query;
  const { isSystemAdmin } = require('../utils/roles');
  const filter = isSystemAdmin(req.user) ? {} : { 'members.user': req.user._id };
  if (status) filter.status = status;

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

  if (errors.length) {
    return res.render('projects/new', { title: 'New Project', errors, body: req.body });
  }

  try {
    const base = slugify(name);
    const slug = await uniqueSlug(base);

    const project = await Project.create({
      name: name.trim(),
      slug,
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
  const userMember = project.members.find(m => m.user._id.toString() === req.user._id.toString());

  if (!sysAdmin && !userMember) {
    return res.status(403).render('errors/403', { title: '403 Forbidden' });
  }

  const canManage = sysAdmin || (userMember && MANAGER_ROLES.includes(userMember.role));

  const [allUsers, taskTotal, taskInProgress, taskCompleted, taskBlocked] = await Promise.all([
    canManage
      ? User.find({ _id: { $nin: project.members.map(m => m.user._id) }, accountStatus: 'active' })
          .select('fullName email globalRole').lean()
      : Promise.resolve([]),
    Task.countDocuments({ project: project._id, status: { $ne: 'archived' } }),
    Task.countDocuments({ project: project._id, status: 'in_progress' }),
    Task.countDocuments({ project: project._id, status: 'completed' }),
    Task.countDocuments({ project: project._id, status: 'blocked' })
  ]);

  const taskStats = { total: taskTotal, inProgress: taskInProgress, completed: taskCompleted, blocked: taskBlocked };

  res.render('projects/show', { title: project.name, project, canManage, allUsers, userMember, taskStats });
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
  if (errors.length) {
    return res.render('projects/edit', { title: `Edit — ${project.name}`, project: { ...project.toObject(), ...req.body }, errors });
  }

  try {
    const base = slugify(name);
    const slug = await uniqueSlug(base, project._id);

    project.name = name.trim();
    project.slug = slug;
    project.description = description ? description.trim() : '';
    project.status = status || project.status;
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

  const role = project.getMemberRole(req.user._id);
  if (!isSystemAdmin(req.user) && !MANAGER_ROLES.includes(role)) {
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
