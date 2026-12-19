const { escapeHtml: esc } = require('../utils/escapeHtml');
const AppSetting = require('../models/AppSetting');
const Task = require('../models/Task');
const User = require('../models/User');
const Project = require('../models/Project');
const JobRun = require('../models/JobRun');
const IntegrationEvent = require('../models/IntegrationEvent');
const NotificationDelivery = require('../models/NotificationDelivery');
const AuditLog = require('../models/AuditLog');
const { deliver } = require('../services/notificationService');
const { featureSummary } = require('../config/features');
const { isSystemAdmin, MANAGER_ROLES } = require('../utils/roles');

/**
 * Weekly report data. projectIds limits the report to those projects
 * (managers get only their own projects); null means all projects (system admins).
 */
async function buildWeeklyReportData({ projectIds = null } = {}) {
  const now = new Date();
  const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const match = { status: { $ne: 'archived' } };
  if (projectIds) match.project = { $in: projectIds };

  const [aggResult, settings] = await Promise.all([
    Task.aggregate([
      { $match: match },
      { $facet: {
        overall: [
          { $group: {
            _id: null,
            total: { $sum: 1 },
            blocked:    { $sum: { $cond: [{ $eq: ['$status', 'blocked'] },            1, 0] } },
            inReview:   { $sum: { $cond: [{ $eq: ['$status', 'ready_for_review'] },   1, 0] } },
            ownerActions: { $sum: { $cond: [{ $and: [
              { $gt: [{ $strLenCP: { $ifNull: ['$ownerAction', ''] } }, 0] },
              { $ne: ['$status', 'completed'] }
            ] }, 1, 0] } },
            oldestReview: { $min: { $cond: [{ $eq: ['$status', 'ready_for_review'] }, { $ifNull: ['$submittedAt', '$updatedAt'] }, null] } },
            completedThisWeek: { $sum: { $cond: [
              { $and: [{ $eq: ['$status', 'completed'] }, { $gte: ['$updatedAt', sevenDaysAgo] }] }, 1, 0
            ]}}
          }}
        ],
        byProject: [
          { $group: {
            _id: '$project',
            total:      { $sum: 1 },
            done:       { $sum: { $cond: [{ $eq: ['$status', 'completed'] },          1, 0] } },
            blocked:    { $sum: { $cond: [{ $eq: ['$status', 'blocked'] },            1, 0] } },
            review:     { $sum: { $cond: [{ $eq: ['$status', 'ready_for_review'] },   1, 0] } },
            inProgress: { $sum: { $cond: [{ $eq: ['$status', 'in_progress'] },        1, 0] } }
          }},
          { $lookup: { from: 'projects', localField: '_id', foreignField: '_id', as: 'proj' } },
          { $unwind: '$proj' },
          { $match: { 'proj.createdBy': { $exists: true } } },
          { $project: { name: '$proj.name', total: 1, done: 1, blocked: 1, review: 1, inProgress: 1 } },
          { $sort: { name: 1 } }
        ]
      }}
    ]),
    AppSetting.findById('app')
  ]);

  const s = settings || { appName: 'HelloTasks', weeklyReportNote: '' };
  const overall = aggResult[0]?.overall[0] || {};
  const reportDate = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });

  return {
    settings: s,
    totalTasks: overall.total || 0,
    completedThisWeek: overall.completedThisWeek || 0,
    blockedCount: overall.blocked || 0,
    inReviewCount: overall.inReview || 0,
    ownerActionCount: overall.ownerActions || 0,
    oldestReviewDays: overall.oldestReview ? Math.floor((now - new Date(overall.oldestReview)) / 86400000) : null,
    projectRows: aggResult[0]?.byProject || [],
    reportDate,
    scoped: !!projectIds,
    // Kept for callers that only need a count of who would receive the report.
    recipients: await weeklyRecipients()
  };
}

/**
 * Who receives the weekly report: system admins (all projects) and project
 * managers (only the projects they manage). Canonical and legacy roles count.
 */
async function weeklyRecipients() {
  const admins = await User.find({
    accountStatus: 'active',
    $or: [{ systemRole: 'system_admin' }, { globalRole: { $in: ['super_admin', 'system_admin'] } }]
  }).select('email fullName accountStatus notificationPrefs').lean();
  const adminIds = new Set(admins.map(a => a._id.toString()));
  const projects = await Project.find({ status: { $ne: 'archived' } }).select('members').lean();
  const managed = new Map();
  for (const p of projects) {
    for (const m of p.members) {
      if (!MANAGER_ROLES.includes(m.role) || adminIds.has(m.user.toString())) continue;
      const k = m.user.toString();
      if (!managed.has(k)) managed.set(k, []);
      managed.get(k).push(p._id);
    }
  }
  const managers = managed.size
    ? await User.find({ _id: { $in: [...managed.keys()] }, accountStatus: 'active' }).select('email fullName accountStatus notificationPrefs').lean()
    : [];
  return [
    ...admins.map(u => ({ ...u, projectIds: null })),
    ...managers.map(u => ({ ...u, projectIds: managed.get(u._id.toString()) }))
  ];
}

async function getSettings(req, res) {
  let settings = await AppSetting.findById('app');
  if (!settings) settings = await AppSetting.create({ _id: 'app' });

  res.render('admin/settings', {
    title: 'Admin Settings',
    settings
  });
}

async function postSettings(req, res) {
  const { appName, supportEmail, openRegistration, weeklyReportNote, weeklyReportAutoSend, authRateLimitEnabled } = req.body;

  await AppSetting.findByIdAndUpdate(
    'app',
    {
      appName: appName?.trim() || 'HelloTasks',
      supportEmail: supportEmail?.trim() || '',
      openRegistration: openRegistration === 'on',
      weeklyReportNote: weeklyReportNote?.trim() || '',
      weeklyReportAutoSend: weeklyReportAutoSend === 'on',
      authRateLimitEnabled: authRateLimitEnabled === 'on'
    },
    { upsert: true, returnDocument: 'after' }
  );

  req.session.flash = { success: 'Settings saved.' };
  res.redirect('/admin/settings');
}

async function managedProjectIds(user) {
  const projects = await Project.find({ members: { $elemMatch: { user: user._id, role: { $in: MANAGER_ROLES } } } }).select('_id').lean();
  return projects.map(p => p._id);
}

async function getWeeklyReportPreview(req, res) {
  try {
    const data = await buildWeeklyReportData({ projectIds: isSystemAdmin(req.user) ? null : await managedProjectIds(req.user) });
    res.render('admin/weekly-report-preview', {
      title: 'Weekly Report Preview',
      ...data
    });
  } catch (err) {
    console.error(err);
    req.session.flash = { error: 'Failed to load report preview.' };
    res.redirect('/admin/settings');
  }
}

function weeklyReportHtml({ settings, totalTasks, completedThisWeek, blockedCount, inReviewCount, ownerActionCount = 0, oldestReviewDays = null, projectRows, reportDate, scoped = false }) {

  const projectRowsHtml = projectRows.map(r => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${esc(r.name)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">${r.total}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">${r.inProgress}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;color:#1d4ed8;">${r.review}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;color:#16a34a;">${r.done}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;color:#dc2626;">${r.blocked}</td>
    </tr>
  `).join('');

  const noteHtml = settings.weeklyReportNote
    ? `<p style="background:#eff6ff;border-left:3px solid #1e40af;padding:10px 14px;border-radius:4px;color:#1e40af;font-size:14px;margin-bottom:20px;">${esc(settings.weeklyReportNote)}</p>`
    : '';

  const html = `
    <div style="font-family:sans-serif;max-width:640px;margin:0 auto;color:#0f172a;">
      <div style="background:#1e40af;padding:24px 32px;border-radius:8px 8px 0 0;">
        <h1 style="color:#fff;margin:0;font-size:22px;">${esc(settings.appName)} — Weekly Report</h1>
        <p style="color:#bfdbfe;margin:6px 0 0;font-size:14px;">${esc(reportDate)}${scoped ? ' · your projects' : ''}</p>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;padding:28px 32px;border-radius:0 0 8px 8px;">
        ${noteHtml}
        <h2 style="font-size:16px;margin:0 0 12px;color:#1e40af;">Overall Summary</h2>
        <table style="border-collapse:collapse;width:100%;margin-bottom:28px;">
          <tr style="background:#eff6ff;">
            <td style="padding:10px 14px;font-weight:600;">Total Projects (with tasks)</td>
            <td style="padding:10px 14px;text-align:right;font-weight:700;">${projectRows.length}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;font-weight:600;">Total Active Tasks</td>
            <td style="padding:10px 14px;text-align:right;font-weight:700;">${totalTasks}</td>
          </tr>
          <tr style="background:#eff6ff;">
            <td style="padding:10px 14px;font-weight:600;">Completed This Week</td>
            <td style="padding:10px 14px;text-align:right;font-weight:700;color:#16a34a;">${completedThisWeek}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;font-weight:600;">Ready for Review</td>
            <td style="padding:10px 14px;text-align:right;font-weight:700;color:#1d4ed8;">${inReviewCount}</td>
          </tr>
          <tr style="background:#eff6ff;">
            <td style="padding:10px 14px;font-weight:600;">Blocked</td>
            <td style="padding:10px 14px;text-align:right;font-weight:700;color:#dc2626;">${blockedCount}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;font-weight:600;">Oldest item waiting for review</td>
            <td style="padding:10px 14px;text-align:right;font-weight:700;">${oldestReviewDays === null ? '—' : oldestReviewDays + ' days'}</td>
          </tr>
          <tr style="background:#eff6ff;">
            <td style="padding:10px 14px;font-weight:600;">Waiting on owner actions</td>
            <td style="padding:10px 14px;text-align:right;font-weight:700;">${ownerActionCount}</td>
          </tr>
        </table>

        ${projectRows.length > 0 ? `
        <h2 style="font-size:16px;margin:0 0 12px;color:#1e40af;">Project Breakdown</h2>
        <table style="border-collapse:collapse;width:100%;font-size:14px;">
          <thead>
            <tr style="background:#1e40af;color:#fff;">
              <th style="padding:8px 12px;text-align:left;">Project</th>
              <th style="padding:8px 12px;text-align:center;">Total</th>
              <th style="padding:8px 12px;text-align:center;">In Progress</th>
              <th style="padding:8px 12px;text-align:center;color:#bfdbfe;">Review</th>
              <th style="padding:8px 12px;text-align:center;color:#bbf7d0;">Done</th>
              <th style="padding:8px 12px;text-align:center;color:#fecaca;">Blocked</th>
            </tr>
          </thead>
          <tbody>${projectRowsHtml}</tbody>
        </table>
        ` : ''}
      </div>
      <p style="font-size:12px;color:#94a3b8;text-align:center;margin-top:16px;">Sent from ${esc(settings.appName)} · Do not reply</p>
    </div>
  `;

  return html;
}

/**
 * Send the weekly report: each recipient gets the report for the projects they
 * may see. idempotent=true (scheduled job) sends at most once per person per day.
 */
async function dispatchWeeklyReport({ idempotent = false } = {}) {
  const recipients = await weeklyRecipients();
  if (recipients.length === 0) {
    console.warn('[WeeklyReport] No active system admins or project managers — skipping send.');
    return 0;
  }
  const day = new Date().toISOString().slice(0, 10);
  let sent = 0;
  for (const r of recipients) {
    if (r.projectIds && !r.projectIds.length) continue;
    const data = await buildWeeklyReportData({ projectIds: r.projectIds });
    const result = await deliver({
      recipient: r,
      type: 'weekly_report',
      email: { subject: `${data.settings.appName} — Weekly Report (${data.reportDate})`, html: weeklyReportHtml(data) },
      key: idempotent ? `weekly:${r._id}:${day}` : undefined
    });
    if (result.email) sent++;
  }
  return sent;
}
async function sendWeeklyReport(req, res) {
  try {
    if (!isSystemAdmin(req.user)) {
      return res.status(403).render('errors/403', { title: '403 Forbidden' });
    }
    const sent = await dispatchWeeklyReport();
    if (!sent) {
      req.session.flash = { error: 'No report was sent (no recipients, or all of them turned the weekly report email off).' };
      return res.redirect('/admin/settings');
    }
    req.session.flash = { success: `Weekly report sent to ${sent} recipient${sent === 1 ? '' : 's'}.` };
    res.redirect('/admin/settings');
  } catch (err) {
    console.error(err);
    req.session.flash = { error: 'Failed to send weekly report. Please try again.' };
    res.redirect('/admin/settings');
  }
}

// GET /admin/operations — health of jobs, integrations and deliveries (system admins).
async function getOperations(req, res) {
  const since = new Date(Date.now() - 7 * 86400000);
  const [jobRuns, failedEvents, eventCounts, failedDeliveries, deliveryCounts, recentAudit, settings] = await Promise.all([
    JobRun.find({}).sort({ createdAt: -1 }).limit(20).lean(),
    IntegrationEvent.find({ status: 'failed' }).sort({ createdAt: -1 }).limit(20).lean(),
    IntegrationEvent.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: { provider: '$provider', status: '$status' }, n: { $sum: 1 } } }]),
    NotificationDelivery.find({ status: 'failed' }).sort({ createdAt: -1 }).limit(20).lean(),
    NotificationDelivery.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    AuditLog.find({ action: { $in: ['qa_override', 'task_deleted', 'project_deleted', 'api_token_created', 'api_token_revoked', 'plan_imported'] } })
      .populate('performedBy', 'fullName').sort({ createdAt: -1 }).limit(25).lean(),
    AppSetting.findById('app').lean()
  ]);
  res.render('admin/operations', {
    title: 'Operations',
    features: featureSummary(),
    jobRuns, failedEvents, eventCounts, failedDeliveries, deliveryCounts, recentAudit,
    settings: settings || {},
    runtime: { node: process.version, uptimeMinutes: Math.round(process.uptime() / 60), rssMb: Math.round(process.memoryUsage().rss / 1048576) }
  });
}

module.exports = { getSettings, postSettings, getWeeklyReportPreview, sendWeeklyReport, buildWeeklyReportData, dispatchWeeklyReport, weeklyRecipients, weeklyReportHtml, getOperations };
