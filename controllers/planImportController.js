/**
 * Markdown plan import: paste → preview → confirm.
 * Managers only. The confirm step must submit exactly the text that was
 * previewed (checked by hash), so what the manager saw is what gets applied.
 */
const crypto = require('crypto');
const { isSystemAdmin } = require('../utils/roles');
const { audit } = require('../utils/audit');
const { features } = require('../config/features');
const policy = require('../services/taskPolicy');
const { previewPlan, applyPlan } = require('../services/planImport');
const { LIMITS, FORMAT_VERSION } = require('../services/planParser');

// Browsers resubmit textareas with CRLF and drop a leading newline: normalize first.
const normalize = text => String(text || '').replace(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\s+$/, '');
const hash = text => crypto.createHash('sha256').update(String(text || '')).digest('hex');

function guard(req, res) {
  if (!features.planImport) {
    res.status(404).render('errors/404', { title: '404 Not Found' });
    return false;
  }
  if (!policy.isManagerRole(req.projectRole) && !isSystemAdmin(req.user)) {
    res.status(403).render('errors/403', { title: '403 Forbidden' });
    return false;
  }
  return true;
}

const render = (req, res, extra = {}) => res.render('tasks/import', {
  title: 'Import plan', project: req.project, limits: LIMITS, formatVersion: FORMAT_VERSION,
  text: '', preview: null, result: null, ...extra
});

// GET /projects/:projectId/tasks/import
async function getImport(req, res) {
  if (!guard(req, res)) return;
  render(req, res);
}

// POST /projects/:projectId/tasks/import/preview
async function postImportPreview(req, res) {
  if (!guard(req, res)) return;
  const text = normalize(req.body.plan);
  const preview = await previewPlan(req.project, text);
  req.session.planImport = { projectId: String(req.project._id), hash: hash(text) };
  render(req, res, { text, preview });
}

// POST /projects/:projectId/tasks/import/confirm
async function postImportConfirm(req, res) {
  if (!guard(req, res)) return;
  const text = normalize(req.body.plan);
  const pending = req.session.planImport;
  if (!pending || pending.projectId !== String(req.project._id) || pending.hash !== hash(text)) {
    req.session.flash = { error: 'The plan changed after the preview. Preview it again before importing.' };
    return res.redirect(`/projects/${req.project._id}/tasks/import`);
  }
  delete req.session.planImport;
  try {
    const result = await applyPlan(req.project, text, req.user);
    await audit('plan_imported', req.user, {
      targetType: 'project', targetId: req.project._id, targetName: req.project.name,
      projectId: req.project._id, meta: result
    });
    render(req, res, { result });
  } catch (err) {
    if (err.preview) return render(req, res, { text, preview: err.preview });
    throw err;
  }
}

module.exports = { getImport, postImportPreview, postImportConfirm };
