/**
 * Inbound webhooks: GitHub (code evidence) and signed Hello-service intake.
 *
 * Every delivery is verified (HMAC over the raw body), checked for freshness
 * where the sender provides a timestamp, deduplicated by delivery ID, mapped
 * to a project by explicit project settings (never by sender claims alone),
 * and recorded in ht_integration_events. Webhooks never approve, complete or
 * deploy anything: they link evidence and file draft tasks for people to triage.
 */
const crypto = require('crypto');
const Project = require('../models/Project');
const Task = require('../models/Task');
const IntegrationEvent = require('../models/IntegrationEvent');
const { deliver } = require('./notificationService');
const { ensureProjectKey, allocateTicketNumber, formatTicket } = require('./ticketService');
const { MANAGER_ROLES } = require('../utils/roles');

const MAX_ATTEMPTS = 5;
const MAX_SKEW_SECONDS = 300;

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function hmacHex(secret, data) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

function verifyGithubSignature(secret, rawBody, header) {
  if (!secret || !rawBody || !header) return false;
  return safeEqual(header, `sha256=${hmacHex(secret, rawBody)}`);
}

function verifyHelloSignature(secret, rawBody, timestamp, header, now = Date.now()) {
  if (!secret || !rawBody || !header || !/^\d{9,11}$/.test(String(timestamp || ''))) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  return safeEqual(header, `sha256=${hmacHex(secret, `${timestamp}.${rawBody.toString('utf8')}`)}`);
}

/**
 * Claim a delivery. Returns 'new', 'retry' (earlier attempt failed) or 'duplicate'.
 */
async function claimDelivery(provider, deliveryId, eventType) {
  try {
    await IntegrationEvent.create({ provider, deliveryId, eventType });
    return 'new';
  } catch (err) {
    if (err.code !== 11000) throw err;
    const retried = await IntegrationEvent.findOneAndUpdate(
      { provider, deliveryId, status: 'failed', attempts: { $lt: MAX_ATTEMPTS } },
      { $set: { status: 'received' }, $inc: { attempts: 1 } }
    );
    return retried ? 'retry' : 'duplicate';
  }
}

async function finishDelivery(provider, deliveryId, status, result, projectId = null) {
  await IntegrationEvent.updateOne({ provider, deliveryId }, { $set: { status, result: String(result).slice(0, 500), project: projectId } });
}

const clean = (s, n) => String(s || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, n);

/** Ticket IDs for this project mentioned in some text ("HT-12 fix login" → [12]). */
function ticketNumbersIn(text, key) {
  if (!key) return [];
  const out = new Set();
  const rx = /\b([A-Z][A-Z0-9]{1,9})-(\d{1,9})\b/g;
  let m;
  while ((m = rx.exec(String(text || '').toUpperCase()))) if (m[1] === key) out.add(Number(m[2]));
  return [...out].slice(0, 20);
}

async function linkEvidence(project, numbers, evidence) {
  let linked = 0;
  for (const n of numbers) {
    const r = await Task.updateOne(
      { project: project._id, ticketNumber: n, 'evidence.url': { $ne: evidence.url }, 'evidence.49': { $exists: false } },
      { $push: { evidence: { ...evidence, addedAt: new Date() } } }
    );
    linked += r.modifiedCount;
  }
  return linked;
}

/**
 * GitHub: pull_request and push events link PRs/commits to tasks whose ticket
 * ID appears in the PR title, branch or commit message.
 */
async function handleGithub({ event, deliveryId, payload }) {
  const provider = 'github';
  const claim = await claimDelivery(provider, deliveryId, event);
  if (claim === 'duplicate') return { status: 200, body: { ok: true, duplicate: true } };

  try {
    const repo = clean(payload && payload.repository && payload.repository.full_name, 200).toLowerCase();
    const projects = repo ? await Project.find({ githubRepo: repo }).select('key').lean() : [];
    if (projects.length !== 1) {
      await finishDelivery(provider, deliveryId, 'ignored', projects.length ? 'ambiguous repository mapping' : 'no project mapped to repository');
      return { status: 202, body: { ok: true, ignored: true } };
    }
    const project = projects[0];
    let linked = 0;

    if (event === 'pull_request' && payload.pull_request) {
      const pr = payload.pull_request;
      const url = clean(pr.html_url, 2000);
      if (/^https:\/\/github\.com\//.test(url)) {
        const text = `${pr.title || ''} ${(pr.head && pr.head.ref) || ''}`;
        const state = pr.merged ? 'merged' : clean(pr.state, 20);
        linked = await linkEvidence(project, ticketNumbersIn(text, project.key), {
          kind: 'pull_request', url, label: clean(`PR #${pr.number}: ${pr.title} (${state})`, 200), source: 'github'
        });
      }
    } else if (event === 'push' && Array.isArray(payload.commits)) {
      for (const c of payload.commits.slice(0, 20)) {
        const url = clean(c.url, 2000);
        if (!/^https:\/\/github\.com\//.test(url)) continue;
        const firstLine = clean(String(c.message || '').split('\n')[0], 150);
        linked += await linkEvidence(project, ticketNumbersIn(`${c.message || ''} ${payload.ref || ''}`, project.key), {
          kind: 'commit', url, label: clean(`${String(c.id || '').slice(0, 7)} ${firstLine}`, 200), source: 'github'
        });
      }
    } else {
      await finishDelivery(provider, deliveryId, 'ignored', `event ${clean(event, 40)} not handled`, project._id);
      return { status: 202, body: { ok: true, ignored: true } };
    }

    await finishDelivery(provider, deliveryId, 'processed', `linked ${linked}`, project._id);
    return { status: 200, body: { ok: true, linked } };
  } catch (err) {
    await finishDelivery(provider, deliveryId, 'failed', err.message);
    throw err;
  }
}

const HELLO_EVENTS = ['issue.reported', 'issue.updated', 'deployment.failed', 'deployment.succeeded'];
const SEVERITY = { low: 'low', medium: 'medium', high: 'high', critical: 'critical' };

/**
 * Hello services (HelloDeploy, HelloRun, …): file draft tasks for reported
 * issues and failed deployments; attach evidence for updates and successes.
 * Contract: docs/reference/hello-intake-contract.md
 */
async function handleHelloIntake({ source, deliveryId, payload }) {
  const provider = `hello:${source}`;
  const event = clean(payload && payload.event, 40);
  if (!HELLO_EVENTS.includes(event)) return { status: 400, body: { ok: false, error: `event must be one of ${HELLO_EVENTS.join(', ')}` } };
  const externalId = clean(payload.externalId, 60);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,59}$/.test(externalId)) return { status: 400, body: { ok: false, error: 'externalId is required.' } };
  const url = clean(payload.url, 2000);
  if (url && !/^https:\/\//.test(url)) return { status: 400, body: { ok: false, error: 'url must be https.' } };

  // Explicit mapping: project key AND the project lists this source.
  const key = clean(payload.project, 10).toUpperCase();
  const project = key ? await Project.findOne({ key, intakeSources: source }).populate('members.user', 'fullName email accountStatus notificationPrefs').lean() : null;
  if (!project) return { status: 422, body: { ok: false, error: 'No project accepts this source with that key.' } };

  const claim = await claimDelivery(provider, deliveryId, event);
  if (claim === 'duplicate') return { status: 200, body: { ok: true, duplicate: true } };

  try {
    const ref = { project: project._id, 'externalRef.planId': provider, 'externalRef.externalId': externalId };
    let task = await Task.findOne(ref);
    let created = false;

    if (!task && (event === 'issue.reported' || event === 'deployment.failed')) {
      await ensureProjectKey(project);
      const ticketNumber = await allocateTicketNumber(project._id);
      try {
        task = await Task.create({
          project: project._id,
          ticketNumber,
          title: clean(payload.title, 300) || `${event} from ${source}`,
          description: clean(payload.summary, 5000),
          type: event === 'deployment.failed' ? 'deployment' : 'bug',
          priority: SEVERITY[String(payload.severity || '').toLowerCase()] || (event === 'deployment.failed' ? 'high' : 'medium'),
          labels: [source],
          createdBy: project.createdBy,
          status: 'draft',
          externalRef: { planId: provider, externalId },
          evidence: url ? [{ kind: event === 'deployment.failed' ? 'deployment' : 'link', url, label: clean(`${source}: ${event}`, 200), source: provider }] : [],
          statusHistory: [{ status: 'draft', changedBy: project.createdBy, note: `[intake:${source}] ${event}` }]
        });
        created = true;
      } catch (err) {
        if (err.code !== 11000) throw err; // a parallel delivery created it
        task = await Task.findOne(ref);
      }
    } else if (task && url) {
      await Task.updateOne({ _id: task._id, 'evidence.url': { $ne: url }, 'evidence.49': { $exists: false } }, {
        $push: { evidence: { kind: event.startsWith('deployment') ? 'deployment' : 'link', url, label: clean(`${source}: ${event}`, 200), source: provider, addedAt: new Date() } }
      });
    }

    if (created) {
      const path = `/projects/${project._id}/tasks/${task._id}`;
      const managers = project.members.filter(m => m.user && MANAGER_ROLES.includes(m.role));
      await Promise.all(managers.map(m => deliver({
        recipient: m.user, type: 'integration',
        message: `${source} filed ${formatTicket(project.key, task)} "${task.title}" for triage.`,
        link: { link: path, projectId: project._id, taskId: task._id },
        key: `intake:${provider}:${deliveryId}:${m.user._id}`
      })));
    }

    const result = task ? `${created ? 'created' : 'updated'} ${formatTicket(project.key, task)}` : 'no matching task';
    await finishDelivery(provider, deliveryId, task ? 'processed' : 'ignored', result, project._id);
    return { status: created ? 201 : 200, body: { ok: true, created, ticket: task ? formatTicket(project.key, task) : null } };
  } catch (err) {
    await finishDelivery(provider, deliveryId, 'failed', err.message, project._id);
    throw err;
  }
}

module.exports = {
  verifyGithubSignature, verifyHelloSignature, handleGithub, handleHelloIntake,
  claimDelivery, ticketNumbersIn, hmacHex, MAX_SKEW_SECONDS, HELLO_EVENTS
};
