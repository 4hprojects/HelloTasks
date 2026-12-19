const { escapeHtml: esc } = require('../utils/escapeHtml');
const cron = require('node-cron');
const { DUE_DATE_REMINDER_CRON } = require('../utils/constants');
const Task = require('../models/Task');
const { deliver } = require('../services/notificationService');
const { acquireJobLock } = require('../utils/jobLock');

function reminderEmailHtml(assigneeName, taskTitle, projectName, dueDate, taskPath) {
  const url = `${process.env.APP_URL || 'http://localhost:3000'}${taskPath}`;
  const formatted = new Date(dueDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  return `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;color:#0F172A;"><p>Hi ${esc(assigneeName)},</p><p>This is a reminder that <strong>${esc(taskTitle)}</strong> in <strong>${esc(projectName)}</strong> is due <strong>tomorrow, ${formatted}</strong>.</p><p style="margin:1.5rem 0;"><a href="${esc(url)}" style="display:inline-block;padding:10px 24px;background:#1E40AF;color:#fff;border-radius:6px;text-decoration:none;font-weight:600;">View Task</a></p><p style="color:#64748B;font-size:0.875rem;">— HelloTasks</p></div>`;
}

// Date-only due dates are stored as UTC midnight, so "tomorrow" is a UTC day.
function tomorrowUtcRange(now = new Date()) {
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() + 1);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCHours(23, 59, 59, 999);
  return { start, end };
}

/**
 * Send one reminder per task, assignee and due day. The delivery key makes a
 * re-run (restart, second container, manual retry) skip what was already sent.
 */
async function runDueDateReminder(now = new Date()) {
  const { start, end } = tomorrowUtcRange(now);
  const day = start.toISOString().slice(0, 10);

  const tasks = await Task.find({
    dueDate: { $gte: start, $lte: end },
    status: { $nin: ['completed', 'archived'] },
    assignee: { $ne: null }
  })
    .populate('assignee', 'fullName email accountStatus notificationPrefs')
    .populate('project', 'name')
    .lean();

  let sent = 0;
  for (const task of tasks) {
    if (!task.assignee || !task.project) continue;
    const taskPath = `/projects/${task.project._id}/tasks/${task._id}`;
    const r = await deliver({
      recipient: task.assignee,
      type: 'due_reminder',
      email: {
        subject: `Reminder: "${task.title}" is due tomorrow`,
        html: reminderEmailHtml(task.assignee.fullName, task.title, task.project.name, task.dueDate, taskPath)
      },
      key: `due:${task._id}:${task.assignee._id}:${day}`
    });
    if (r.email) sent++;
  }
  return sent;
}

function startDueDateReminder() {
  const job = cron.schedule(DUE_DATE_REMINDER_CRON, async () => {
    try {
      if (!(await acquireJobLock('dueDateReminder'))) {
        console.log('[DueDateReminder] Already ran today in another instance — skipping.');
        return;
      }
      console.log('[DueDateReminder] Running…');
      const sent = await runDueDateReminder();
      console.log(`[DueDateReminder] Done — ${sent} reminder(s) sent.`);
    } catch (err) {
      console.error('[DueDateReminder] Job error:', err.message);
    }
  }, { timezone: 'UTC' });

  console.log('[DueDateReminder] Scheduled — runs daily at 08:00 UTC.');
  return job;
}

module.exports = { startDueDateReminder, runDueDateReminder, tomorrowUtcRange };
