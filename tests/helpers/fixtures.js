/**
 * Fixture world: two projects, one user per role, confidential tasks.
 * Password for every fixture user: "Password123!".
 */
const bcrypt = require('bcryptjs');
const request = require('supertest');
const User = require('../../models/User');
const Project = require('../../models/Project');
const Task = require('../../models/Task');
const AppSetting = require('../../models/AppSetting');

const PASSWORD = 'Password123!';
let hash = null;

async function makeUser(name, extra = {}) {
  hash = hash || await bcrypt.hash(PASSWORD, 4);
  return User.create({
    fullName: name, email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.test`,
    passwordHash: hash, accountStatus: 'active', globalRole: 'member', ...extra
  });
}

async function buildWorld() {
  await AppSetting.create({ _id: 'app', authRateLimitEnabled: false });
  const u = {
    admin: await makeUser('Sys Admin', { systemRole: 'system_admin', globalRole: 'system_admin' }),
    manager: await makeUser('Mia Manager', { globalRole: 'manager' }),
    qa: await makeUser('Quinn QA', { globalRole: 'quality_manager' }),
    dev: await makeUser('Dana Dev'),
    dev2: await makeUser('Devon Dev'),
    viewer: await makeUser('Vic Viewer', { globalRole: 'viewer' }),
    outsider: await makeUser('Olly Outsider', { globalRole: 'manager' }),
  };
  const alpha = await Project.create({
    name: 'Alpha', slug: 'alpha', key: 'ALP', createdBy: u.manager._id,
    members: [
      { user: u.manager._id, role: 'manager' },
      { user: u.qa._id, role: 'quality_manager' },
      { user: u.dev._id, role: 'member' },
      { user: u.dev2._id, role: 'member' },
      { user: u.viewer._id, role: 'viewer' },
    ]
  });
  const beta = await Project.create({
    name: 'Beta', slug: 'beta', key: 'BET', createdBy: u.outsider._id,
    members: [{ user: u.outsider._id, role: 'manager' }]
  });
  let n = 0;
  const task = (project, fields) => Task.create({
    project: project._id, ticketNumber: ++n, createdBy: project.createdBy, title: `Task ${n}`,
    statusHistory: [{ status: fields.status || 'draft', changedBy: project.createdBy }], ...fields
  });
  const t = {
    open: await task(alpha, { title: 'Open alpha task', assignee: u.dev._id, status: 'in_progress' }),
    secret: await task(alpha, { title: 'Secret alpha plan', isConfidential: true, assignee: u.dev2._id, status: 'assigned' }),
    betaSecret: await task(beta, { title: 'Beta private roadmap', isConfidential: true, status: 'draft' }),
    betaOpen: await task(beta, { title: 'Beta public task', status: 'draft' }),
  };
  await Project.updateOne({ _id: alpha._id }, { $set: { taskCounter: 2 } });
  await Project.updateOne({ _id: beta._id }, { $set: { taskCounter: 4 } });
  return { u, alpha, beta, t };
}

function csrfFrom(html) {
  const m = String(html).match(/name="_csrf" value="([^"]+)"/);
  return m ? m[1] : null;
}

/** Log in through the real form; returns { agent, csrf, get, post }. */
async function login(app, user) {
  const agent = request.agent(app);
  const page = await agent.get('/login');
  let csrf = csrfFrom(page.text);
  const res = await agent.post('/login').type('form').send({ email: user.email, password: PASSWORD, _csrf: csrf });
  if (res.status !== 302 || !/dashboard/.test(res.headers.location || '')) {
    throw new Error(`login failed for ${user.email}: ${res.status} ${res.headers.location}`);
  }
  const dash = await agent.get('/dashboard');
  csrf = csrfFrom(dash.text) || csrf;
  return {
    agent,
    csrf,
    get: (url) => agent.get(url),
    post: (url, body = {}) => agent.post(url).type('form').send({ _csrf: csrf, ...body }),
    xhr: (url, body = {}) => agent.post(url).type('form').set('X-Requested-With', 'XMLHttpRequest').set('Accept', 'application/json').send({ _csrf: csrf, ...body }),
  };
}

module.exports = { buildWorld, login, makeUser, csrfFrom, PASSWORD };
