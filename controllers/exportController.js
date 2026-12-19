/**
 * Task export (CSV, Markdown plan, JSON). Exports contain only tasks the
 * requester may see, and CSV cells are protected against formula injection.
 */
const Task = require('../models/Task');
const Milestone = require('../models/Milestone');
const policy = require('../services/taskPolicy');
const { formatTicket } = require('../services/ticketService');
const { writePlan } = require('../services/planParser');

const FORMATS = ['csv', 'md', 'json'];

/** Spreadsheet apps execute cells starting with = + - @ (and tab/CR); prefix them. */
function csvCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(rows) {
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

async function exportTasks(req, res) {
  const format = String(req.params.format || '').toLowerCase();
  if (!FORMATS.includes(format)) return res.status(404).render('errors/404', { title: '404 Not Found' });

  const includeArchived = req.query.archived === '1';
  const all = await Task.find({ project: req.project._id, ...(includeArchived ? {} : { status: { $ne: 'archived' } }) })
    .populate('assignee', 'fullName')
    .sort({ ticketNumber: 1, createdAt: 1 })
    .limit(5000)
    .lean();
  const tasks = all.filter(t => policy.canSeeTask(req.user, req.projectRole, t));
  const milestones = new Map((await Milestone.find({ project: req.project._id }).select('name').lean()).map(m => [m._id.toString(), m.name]));
  const key = req.project.key;
  const ticketOf = t => formatTicket(key, t);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `${(key || req.project.slug || 'project').toLowerCase()}-tasks-${stamp}`;
  res.set('Cache-Control', 'no-store');

  if (format === 'csv') {
    const rows = [['Ticket', 'Title', 'Type', 'Status', 'Priority', 'Assignee', 'Due date', 'Labels', 'Milestone', 'Criteria met', 'Evidence links', 'Confidential', 'Created', 'Updated']];
    for (const t of tasks) {
      const crit = t.acceptanceCriteria || [];
      rows.push([
        ticketOf(t), t.title, t.type || 'task', t.status, t.priority,
        t.assignee ? t.assignee.fullName : '',
        t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : '',
        (t.labels || []).join(' '),
        t.milestone ? milestones.get(t.milestone.toString()) || '' : '',
        crit.length ? `${crit.filter(c => c.met).length}/${crit.length}` : '',
        (t.evidence || []).length,
        t.isConfidential ? 'yes' : 'no',
        new Date(t.createdAt).toISOString(), new Date(t.updatedAt).toISOString()
      ]);
    }
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${base}.csv"`);
    return res.send('\uFEFF' + toCsv(rows));
  }

  // External IDs: the imported plan ID where present, otherwise the ticket.
  const extId = new Map(tasks.map(t => [t._id.toString(), (t.externalRef && t.externalRef.externalId) || ticketOf(t).replace('#', 'T')]));
  const items = tasks.map(t => ({
    externalId: extId.get(t._id.toString()),
    ticket: ticketOf(t),
    title: t.title,
    type: t.type || 'task',
    status: t.status,
    priority: t.priority,
    labels: t.labels || [],
    dependsOn: (t.dependsOn || []).map(d => extId.get(d.toString())).filter(Boolean),
    criteria: (t.acceptanceCriteria || []).map(c => ({ text: c.text, met: !!c.met })),
    description: t.description || '',
    assignee: t.assignee ? t.assignee.fullName : null,
    dueDate: t.dueDate,
    evidence: (t.evidence || []).map(e => ({ kind: e.kind, url: e.url, label: e.label })),
    milestone: t.milestone ? milestones.get(t.milestone.toString()) || null : null
  }));

  if (format === 'json') {
    res.set('Content-Disposition', `attachment; filename="${base}.json"`);
    return res.json({ project: { name: req.project.name, key }, exportedAt: new Date().toISOString(), formatVersion: 1, tasks: items });
  }

  const planIds = [...new Set(tasks.map(t => t.externalRef && t.externalRef.planId).filter(Boolean))];
  const md = writePlan({
    title: `${req.project.name} tasks`,
    planId: planIds.length === 1 ? planIds[0] : `${key || 'PROJECT'}-EXPORT`,
    revision: 1,
    project: key || ''
  }, items);
  res.set('Content-Type', 'text/markdown; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${base}.md"`);
  res.send(md);
}

module.exports = { exportTasks, csvCell, toCsv };
