/**
 * Daily digest (08:15 UTC = 16:15 Manila): one email per person listing
 *  - their overdue tasks, and
 *  - blocked tasks in projects they manage.
 * Sent at most once per person per UTC day (delivery key), respects the
 * "task_overdue" email opt-out, and can be switched off with
 * FEATURE_OVERDUE_DIGEST=false. Recipients only see tasks they may see.
 */
const cron = require('node-cron');
const Task = require('../models/Task');
const Project = require('../models/Project');
const User = require('../models/User');
const { acquireJobLock } = require('../utils/jobLock');
const { deliver } = require('../services/notificationService');
const { escapeHtml: esc } = require('../utils/escapeHtml');
const { features } = require('../config/features');
const { MANAGER_ROLES } = require('../utils/roles');
const { formatTicket } = require('../services/ticketService');

const OPEN = ['draft', 'assigned', 'in_progress', 'ready_for_review', 'returned_for_refinement', 'approved', 'blocked'];

function digestHtml(name, overdue, blocked) {
  const base = process.env.APP_URL || 'http://localhost:3000';
  const row = t => `<li><a href="${esc(base + t.path)}">${esc(t.ticket)} ${esc(t.title)}</a> <span style="color:#64748B">— ${esc(t.project)}${t.extra ? ' · ' + esc(t.extra) : ''}</span></li>`;
  const section = (title, items) => items.length ? `<h3 style="font-size:1rem;margin:1rem 0 .25rem">${esc(title)} (${items.length})</h3><ul>${items.map(row).join('')}</ul>` : '';
  return `<div style="font-family:Inter,system-ui,sans-serif;max-width:560px;margin:0 auto;color:#0F172A;"><p>Hi ${esc(name)},</p><p>Here is what needs attention today.</p>${section('Your overdue tasks', overdue)}${section('Blocked in projects you manage', blocked)}<p style="color:#64748B;font-size:.8rem;margin-top:1.5rem">You can turn this digest off under Notifications → Preferences. — HelloTasks</p></div>`;
}

async function runOverdueDigest(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const startOfDay = new Date(`${day}T00:00:00.000Z`);
  const projects = await Project.find({ status: { $ne: 'archived' } }).select('name key members').lean();
  const projectById = new Map(projects.map(p => [p._id.toString(), p]));
  const projectIds = projects.map(p => p._id);

  const [overdueTasks, blockedTasks] = await Promise.all([
    Task.find({ project: { $in: projectIds }, status: { $in: OPEN }, assignee: { $ne: null }, dueDate: { $lt: startOfDay } })
      .select('title ticketNumber project assignee dueDate').limit(5000).lean(),
    Task.find({ project: { $in: projectIds }, status: 'blocked' })
      .select('title ticketNumber project blockedReason').limit(5000).lean()
  ]);

  const perUser = new Map();
  const bucket = id => {
    const k = id.toString();
    if (!perUser.has(k)) perUser.set(k, { overdue: [], blocked: [] });
    return perUser.get(k);
  };
  const item = (t, extra = '') => {
    const p = projectById.get(t.project.toString());
    return { ticket: formatTicket(p.key, t), title: t.title, project: p.name, path: `/projects/${p._id}/tasks/${t._id}`, extra };
  };

  // The assignee may always see their own task, even a confidential one.
  for (const t of overdueTasks) {
    bucket(t.assignee).overdue.push(item(t, `due ${new Date(t.dueDate).toISOString().slice(0, 10)}`));
  }
  // Managers see every task in their project, confidential included.
  for (const t of blockedTasks) {
    const p = projectById.get(t.project.toString());
    for (const m of p.members) {
      if (MANAGER_ROLES.includes(m.role)) bucket(m.user).blocked.push(item(t, String(t.blockedReason || '').slice(0, 80)));
    }
  }

  const users = await User.find({ _id: { $in: [...perUser.keys()] }, accountStatus: 'active' })
    .select('fullName email accountStatus notificationPrefs').lean();
  let sent = 0;
  for (const u of users) {
    const d = perUser.get(u._id.toString());
    if (!d.overdue.length && !d.blocked.length) continue;
    const r = await deliver({
      recipient: u,
      type: 'task_overdue',
      email: {
        subject: `HelloTasks: ${d.overdue.length} overdue, ${d.blocked.length} blocked`,
        html: digestHtml(u.fullName, d.overdue.slice(0, 50), d.blocked.slice(0, 50))
      },
      key: `digest:${u._id}:${day}`
    });
    if (r.email) sent++;
  }
  return sent;
}

function startOverdueDigest() {
  const job = cron.schedule('15 8 * * *', async () => {
    try {
      if (!features.overdueDigest) return;
      if (!(await acquireJobLock('overdueDigest'))) return;
      const sent = await runOverdueDigest();
      console.log(`[OverdueDigest] Done — ${sent} digest(s) sent.`);
    } catch (err) {
      console.error('[OverdueDigest] Job error:', err.message);
    }
  }, { timezone: 'UTC' });
  console.log('[OverdueDigest] Scheduled — runs daily at 08:15 UTC.');
  return job;
}

module.exports = { startOverdueDigest, runOverdueDigest };
