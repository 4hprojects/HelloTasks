/**
 * Persistent ticket IDs (KEY-12).
 * Each project has an immutable key and a counter. Numbers are allocated with
 * an atomic $inc, so concurrent creates never share a number. A unique index on
 * { project, ticketNumber } is the final guard.
 */
const Project = require('../models/Project');

const KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

function keyBaseFrom(text) {
  const clean = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let base = clean.replace(/^[0-9]+/, '').slice(0, 6);
  if (base.length < 2) base = ('P' + base + 'X').slice(0, 2);
  return base;
}

async function keyTaken(key, excludeId) {
  const q = { key };
  if (excludeId) q._id = { $ne: excludeId };
  return !!(await Project.exists(q));
}

/** Suggest a free key from a project name or slug: HELLOR, HELLOR2, … */
async function suggestKey(text, excludeId = null) {
  const base = keyBaseFrom(text);
  if (!(await keyTaken(base, excludeId))) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = (base.slice(0, 10 - String(i).length) + i);
    if (!(await keyTaken(candidate, excludeId))) return candidate;
  }
  throw new Error('Could not find a free project key');
}

/** Give a legacy project a key the first time it needs one. Returns the key. */
async function ensureProjectKey(project) {
  if (project.key) return project.key;
  for (let attempt = 0; attempt < 5; attempt++) {
    const key = await suggestKey(project.slug || project.name, project._id);
    try {
      const updated = await Project.findOneAndUpdate(
        { _id: project._id, key: { $exists: false } },
        { $set: { key } },
        { returnDocument: 'after' }
      ).select('key').lean();
      if (updated) { project.key = updated.key; return updated.key; }
      const current = await Project.findById(project._id).select('key').lean();
      if (current && current.key) { project.key = current.key; return current.key; }
    } catch (err) {
      if (err.code !== 11000) throw err; // lost a race for that key: try the next one
    }
  }
  throw new Error('Could not assign a project key');
}

/** Atomically take the next ticket number for a project. */
async function allocateTicketNumber(projectId) {
  const p = await Project.findOneAndUpdate(
    { _id: projectId },
    { $inc: { taskCounter: 1 } },
    { returnDocument: 'after' }
  ).select('taskCounter').lean();
  if (!p) throw new Error('Project not found');
  return p.taskCounter;
}

function formatTicket(projectKey, task) {
  if (task && task.ticketNumber && projectKey) return `${projectKey}-${task.ticketNumber}`;
  const id = task && task._id ? task._id.toString() : '';
  return id ? `#${id.slice(-6)}` : '';
}

/** Parse "HT-12" → { key: 'HT', number: 12 }, or null. */
function parseTicket(text) {
  const m = String(text || '').trim().toUpperCase().match(/^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/);
  return m ? { key: m[1], number: Number(m[2]) } : null;
}

module.exports = { KEY_PATTERN, keyBaseFrom, suggestKey, ensureProjectKey, allocateTicketNumber, formatTicket, parseTicket };
