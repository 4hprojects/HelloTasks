/**
 * /api/v1 handlers for agents and services. JSON in, JSON out.
 * Tokens act like a project member: they can start, submit and block work
 * and attach evidence, but never review, approve or see confidential tasks.
 */
const mongoose = require('mongoose');
const Task = require('../models/Task');
const AgentCheckpoint = require('../models/AgentCheckpoint');
const workflow = require('../services/taskWorkflow');
const { formatTicket, parseTicket } = require('../services/ticketService');
const { apiError } = require('../middleware/apiAuth');

const MAX_LEASE_SECONDS = 3600;
const RUN_ID = /^[A-Za-z0-9._:-]{1,100}$/;

function isHttpUrl(u) {
  try { const p = new URL(u); return p.protocol === 'http:' || p.protocol === 'https:'; } catch { return false; }
}

/** Find a non-confidential task in the token's project by "KEY-12", "12" or ObjectId. */
async function findTask(req, ref) {
  const base = { project: req.project._id, isConfidential: { $ne: true } };
  const t = parseTicket(ref);
  if (t) {
    if (t.key !== req.project.key) return null;
    return Task.findOne({ ...base, ticketNumber: t.number });
  }
  if (/^\d{1,9}$/.test(ref)) return Task.findOne({ ...base, ticketNumber: Number(ref) });
  if (mongoose.isValidObjectId(ref)) return Task.findOne({ ...base, _id: ref });
  return null;
}

function leaseActive(task) {
  return task.agentLease && task.agentLease.runId && task.agentLease.expiresAt && new Date(task.agentLease.expiresAt) > new Date();
}

async function dto(req, t, depTickets = null) {
  if (!depTickets) {
    const deps = (t.dependsOn || []).length
      ? await Task.find({ _id: { $in: t.dependsOn }, project: req.project._id }).select('ticketNumber').lean()
      : [];
    depTickets = deps.map(d => formatTicket(req.project.key, d));
  }
  return {
    id: t._id,
    ticket: formatTicket(req.project.key, t),
    title: t.title,
    description: t.description,
    type: t.type || 'task',
    status: t.status,
    priority: t.priority,
    labels: t.labels || [],
    dueDate: t.dueDate,
    acceptanceCriteria: (t.acceptanceCriteria || []).map(c => ({ text: c.text, met: !!c.met })),
    dependsOn: depTickets,
    evidence: (t.evidence || []).map(e => ({ kind: e.kind, url: e.url, label: e.label, source: e.source, addedAt: e.addedAt })),
    blockedReason: t.blockedReason || '',
    ownerAction: t.ownerAction || '',
    lease: leaseActive(t) ? { runId: t.agentLease.runId, label: t.agentLease.label, expiresAt: t.agentLease.expiresAt } : null,
    version: t.version || 0,
    updatedAt: t.updatedAt
  };
}

// GET /api/v1/me
async function me(req, res) {
  res.json({ ok: true, token: { name: req.apiToken.name, scopes: req.apiToken.scopes, expiresAt: req.apiToken.expiresAt }, project: { name: req.project.name, key: req.project.key } });
}

// GET /api/v1/tasks?status=&type=&label=&limit=&after=
async function listTasks(req, res) {
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const filter = { project: req.project._id, isConfidential: { $ne: true }, status: { $ne: 'archived' } };
  if (req.query.status && workflow.STATUS_LABELS[req.query.status]) filter.status = req.query.status;
  if (req.query.type && Task.TASK_TYPES.includes(req.query.type)) filter.type = req.query.type;
  if (req.query.label) filter.labels = String(req.query.label).toLowerCase().slice(0, 40);
  const after = parseInt(req.query.after, 10);
  if (after > 0) filter.ticketNumber = { $gt: after };
  const tasks = await Task.find(filter).sort({ ticketNumber: 1, _id: 1 }).limit(limit).lean();
  const items = [];
  for (const t of tasks) items.push(await dto(req, t));
  const last = tasks[tasks.length - 1];
  res.json({ ok: true, tasks: items, next: tasks.length === limit && last && last.ticketNumber ? String(last.ticketNumber) : null });
}

// GET /api/v1/tasks/:ref
async function getTask(req, res) {
  const t = await findTask(req, req.params.ref);
  if (!t) return apiError(res, 404, 'Task not found.');
  res.json({ ok: true, task: await dto(req, t.toObject()) });
}

// POST /api/v1/tasks/:ref/status { status, note }
async function setStatus(req, res) {
  const task = await findTask(req, req.params.ref);
  if (!task) return apiError(res, 404, 'Task not found.');
  const runId = req.body.runId ? String(req.body.runId) : null;
  if (leaseActive(task) && task.agentLease.runId !== runId) {
    return apiError(res, 409, `Task is claimed by run ${task.agentLease.runId} until ${new Date(task.agentLease.expiresAt).toISOString()}.`);
  }
  try {
    const result = await workflow.transition({
      task, user: req.apiActor, projectRole: 'agent',
      newStatus: String(req.body.status || ''), note: req.body.note,
      actorLabel: req.apiToken.name
    });
    res.json({ ok: true, task: await dto(req, result.task) });
  } catch (err) {
    if (!(err instanceof workflow.WorkflowError)) throw err;
    return apiError(res, err.code === 'conflict' ? 409 : 403, err.message);
  }
}

// POST /api/v1/tasks/:ref/claim { runId, leaseSeconds }
async function claim(req, res) {
  const runId = String(req.body.runId || '');
  if (!RUN_ID.test(runId)) return apiError(res, 400, 'runId is required (letters, digits, . _ : -).');
  const seconds = Math.min(MAX_LEASE_SECONDS, Math.max(60, parseInt(req.body.leaseSeconds, 10) || 900));
  const task = await findTask(req, req.params.ref);
  if (!task) return apiError(res, 404, 'Task not found.');
  if (['completed', 'archived', 'approved'].includes(task.status)) return apiError(res, 409, `Task is ${task.status}.`);
  const now = new Date();
  // Atomic: only if unclaimed, expired, or already ours.
  const updated = await Task.findOneAndUpdate(
    { _id: task._id, $or: [{ 'agentLease.runId': null }, { 'agentLease.expiresAt': { $lte: now } }, { 'agentLease.runId': runId }, { agentLease: { $exists: false } }] },
    { $set: { agentLease: { runId, label: req.apiToken.name, expiresAt: new Date(now.getTime() + seconds * 1000) } } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) return apiError(res, 409, 'Task is claimed by another run.');
  res.json({ ok: true, task: await dto(req, updated) });
}

// POST /api/v1/tasks/:ref/release { runId }
async function release(req, res) {
  const runId = String(req.body.runId || '');
  const task = await findTask(req, req.params.ref);
  if (!task) return apiError(res, 404, 'Task not found.');
  const updated = await Task.findOneAndUpdate(
    { _id: task._id, 'agentLease.runId': runId },
    { $set: { agentLease: { runId: null, label: null, expiresAt: null } } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) return apiError(res, 409, 'This run does not hold the claim.');
  res.json({ ok: true, task: await dto(req, updated) });
}

// POST /api/v1/tasks/:ref/evidence { kind, url, label }
async function addEvidence(req, res) {
  const task = await findTask(req, req.params.ref);
  if (!task) return apiError(res, 404, 'Task not found.');
  const url = String(req.body.url || '').trim().slice(0, 2000);
  if (!isHttpUrl(url)) return apiError(res, 400, 'url must be an http(s) link.');
  if ((task.evidence || []).length >= 50) return apiError(res, 409, 'Evidence limit reached.');
  if ((task.evidence || []).some(e => e.url === url)) return res.json({ ok: true, duplicate: true, task: await dto(req, task.toObject()) });
  const kind = Task.EVIDENCE_KINDS.includes(req.body.kind) ? req.body.kind : 'link';
  const updated = await Task.findOneAndUpdate(
    { _id: task._id },
    { $push: { evidence: { kind, url, label: String(req.body.label || '').trim().slice(0, 200), source: `agent:${req.apiToken.name}`, addedAt: new Date() } } },
    { returnDocument: 'after' }
  ).lean();
  res.status(201).json({ ok: true, task: await dto(req, updated) });
}

// POST /api/v1/checkpoints
async function upsertCheckpoint(req, res) {
  const b = req.body || {};
  const runId = String(b.runId || '');
  if (!RUN_ID.test(runId)) return apiError(res, 400, 'runId is required (letters, digits, . _ : -).');
  const task = await findTask(req, String(b.task || ''));
  if (!task) return apiError(res, 404, 'Task not found.');
  if (b.status && !AgentCheckpoint.STATUSES.includes(b.status)) return apiError(res, 400, `status must be one of ${AgentCheckpoint.STATUSES.join(', ')}.`);
  const evidenceUrls = [].concat(b.evidenceUrls || []).map(String).filter(isHttpUrl).slice(0, 20);
  const str = (v, n) => String(v || '').trim().slice(0, n);
  const commit = str(b.commit, 64);
  if (commit && !/^[0-9a-f]{7,64}$/i.test(commit)) return apiError(res, 400, 'commit must be a hex SHA.');
  const doc = await AgentCheckpoint.findOneAndUpdate(
    { task: task._id, runId },
    { $set: {
      project: req.project._id, token: req.apiToken._id,
      agent: str(b.agent || req.apiToken.name, 60), planRevision: str(b.planRevision, 40),
      repository: str(b.repository, 200), branch: str(b.branch, 200), commit,
      status: b.status || 'in_progress', summary: str(b.summary, 2000), testSummary: str(b.testSummary, 1000),
      evidenceUrls, ownerAction: str(b.ownerAction, 40).replace(/[^A-Za-z0-9-]/g, ''), nextStep: str(b.nextStep, 500)
    } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean();
  if (doc.status === 'abandoned') {
    await Task.updateOne({ _id: task._id, 'agentLease.runId': runId }, { $set: { agentLease: { runId: null, label: null, expiresAt: null } } });
  }
  res.json({ ok: true, checkpoint: { id: doc._id, runId: doc.runId, ticket: formatTicket(req.project.key, task), status: doc.status, updatedAt: doc.updatedAt } });
}

// GET /api/v1/checkpoints?task=KEY-12  — resume: latest checkpoints for a task.
async function listCheckpoints(req, res) {
  const task = await findTask(req, String(req.query.task || ''));
  if (!task) return apiError(res, 404, 'Task not found.');
  const items = await AgentCheckpoint.find({ task: task._id }).sort({ updatedAt: -1 }).limit(20).lean();
  res.json({ ok: true, ticket: formatTicket(req.project.key, task), checkpoints: items.map(c => ({
    runId: c.runId, agent: c.agent, status: c.status, branch: c.branch, commit: c.commit, repository: c.repository,
    summary: c.summary, testSummary: c.testSummary, evidenceUrls: c.evidenceUrls, ownerAction: c.ownerAction,
    nextStep: c.nextStep, planRevision: c.planRevision, updatedAt: c.updatedAt
  })) });
}

module.exports = { me, listTasks, getTask, setStatus, claim, release, addEvidence, upsertCheckpoint, listCheckpoints, findTask };
