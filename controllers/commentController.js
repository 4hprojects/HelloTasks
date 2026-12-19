const Comment = require('../models/Comment');
const Task = require('../models/Task');
const { notify, notifyMany } = require('../utils/notify');
const { mentionEmail: mentionEmailHtml } = require('../services/emailTemplates');
const { MANAGER_ROLES, isSystemAdmin } = require('../utils/roles');
const { deliver } = require('../services/notificationService');
const policy = require('../services/taskPolicy');

async function addComment(req, res) {
  const { content } = req.body;
  const { projectId } = req.params;
  const task = req.task;
  const project = req.project;

  if (!content || !content.trim()) {
    req.session.flash = { error: 'Comment cannot be empty.' };
    return res.redirect(`/projects/${projectId}/tasks/${task._id}`);
  }

  const trimmedContent = content.trim().replace(/<[^>]*>/g, '');

  await Comment.create({
    task: task._id,
    project: projectId,
    author: req.user._id,
    content: trimmedContent
  });

  const taskPath = `/projects/${projectId}/tasks/${task._id}#comments`;
  const opts = { link: taskPath, projectId, taskId: task._id };

  // Parse @mentions — match full names of project members (case-insensitive)
  const mentionedIds = new Set();
  const mentionedUsers = [];
  project.members.forEach(m => {
    if (m.user._id.toString() === req.user._id.toString()) return;
    // Only people who may see the task are notified (no confidential title leaks).
    if (!policy.canSeeTask(m.user, m.role, task)) return;
    const escaped = m.user.fullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`@${escaped}`, 'i').test(trimmedContent)) {
      const idStr = m.user._id.toString();
      if (!mentionedIds.has(idStr)) {
        mentionedIds.add(idStr);
        mentionedUsers.push(m.user);
      }
    }
  });

  if (mentionedIds.size > 0) {
    await Promise.all(mentionedUsers.map(u => deliver({
      recipient: u._id,
      type: 'task_mention',
      message: `${req.user.fullName} mentioned you in a comment on "${task.title}".`,
      link: opts,
      email: {
        subject: `${req.user.fullName} mentioned you on "${task.title}"`,
        html: mentionEmailHtml(u.fullName, req.user.fullName, task.title, project.name, taskPath)
      }
    })));
  }

  // Notify assignee and task creator — skip the commenter and anyone already mentioned
  const assigneeId  = task.assignee  ? (task.assignee._id  || task.assignee)  : null;
  const createdById = task.createdBy ? (task.createdBy._id || task.createdBy) : null;
  const notifyIds   = [assigneeId, createdById].filter(
    id => id && id.toString() !== req.user._id.toString() && !mentionedIds.has(id.toString())
  );
  if (notifyIds.length > 0) {
    await notifyMany(notifyIds, 'task_comment',
      `New comment on "${task.title}" by ${req.user.fullName}.`, opts);
  }

  req.session.flash = { success: 'Comment added.' };
  res.redirect(`/projects/${projectId}/tasks/${task._id}#comments`);
}

async function deleteComment(req, res) {
  const { projectId, taskId, commentId } = req.params;
  const comment = await Comment.findOne({ _id: commentId, task: req.task._id });

  if (!comment) {
    req.session.flash = { error: 'Comment not found.' };
    return res.redirect(`/projects/${projectId}/tasks/${taskId}`);
  }

  const isAuthor = comment.author.toString() === req.user._id.toString();
  const isAdmin = MANAGER_ROLES.includes(req.projectRole) || isSystemAdmin(req.user);

  if (!isAuthor && !isAdmin) {
    req.session.flash = { error: 'You cannot delete this comment.' };
    return res.redirect(`/projects/${projectId}/tasks/${taskId}`);
  }

  await Comment.deleteOne({ _id: comment._id });
  req.session.flash = { success: 'Comment deleted.' };
  res.redirect(`/projects/${projectId}/tasks/${taskId}#comments`);
}

module.exports = { addComment, deleteComment };
