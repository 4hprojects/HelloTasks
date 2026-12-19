/**
 * Phase 5 (HT-P05): notification preferences, idempotent jobs, scoped reports.
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, clearDb } = require('./helpers/testDb');
const { buildWorld, login } = require('./helpers/fixtures');
const makeApp = require('./helpers/app');
const Task = require('../models/Task');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { outbox } = require('../services/emailService');
const { deliver } = require('../services/notificationService');
const { runDueDateReminder } = require('../jobs/dueDateReminder');
const { runOverdueDigest } = require('../jobs/overdueDigest');
const { dispatchWeeklyReport } = require('../controllers/adminController');

let app, w;
before(async () => { await startDb(); app = makeApp(); });
after(stopDb);
beforeEach(async () => { await clearDb(); outbox.length = 0; w = await buildWorld(); });

const P = (p) => `/projects/${p._id}`;
const mailsTo = (u) => outbox.filter(m => m.to === u.email);

test('email opt-out is per type; in-app notices are always written', async () => {
  const dev = await login(app, w.u.dev);
  // Keep only "mention" switched on.
  await dev.post('/notifications/preferences', { emailOn: ['task_mention'] }).expect(302);
  const u = await User.findById(w.u.dev._id).lean();
  assert.ok(u.notificationPrefs.emailOff.includes('task_assigned'));
  assert.equal(u.notificationPrefs.emailOff.includes('task_mention'), false);

  await deliver({ recipient: w.u.dev._id, type: 'task_assigned', message: 'Assigned', email: { subject: 's', html: 'h' } });
  await deliver({ recipient: w.u.dev._id, type: 'task_mention', message: 'Mentioned', email: { subject: 's', html: 'h' } });
  assert.equal(await Notification.countDocuments({ recipient: w.u.dev._id }), 2);
  assert.equal(mailsTo(w.u.dev).length, 1);
});

test('idempotency key delivers once across parallel retries', async () => {
  await Promise.all(Array.from({ length: 5 }, () => deliver({
    recipient: w.u.dev._id, type: 'task_assigned', message: 'once', email: { subject: 's', html: 'h' }, key: 'k:1'
  })));
  assert.equal(await Notification.countDocuments({ message: 'once' }), 1);
  assert.equal(mailsTo(w.u.dev).length, 1);
});

test('due reminder runs once per task/day even when the job repeats', async () => {
  const now = new Date('2027-03-10T09:00:00Z');
  await Task.updateOne({ _id: w.t.open._id }, { $set: { dueDate: new Date('2027-03-11T12:00:00Z') } });
  await runDueDateReminder(now);
  await runDueDateReminder(now);
  assert.equal(mailsTo(w.u.dev).length, 1);
  assert.match(mailsTo(w.u.dev)[0].subject, /Open alpha task/);
});

test('overdue digest: assignees get their own, managers get blocked work, once a day', async () => {
  const now = new Date('2027-03-10T09:00:00Z');
  await Task.updateOne({ _id: w.t.open._id }, { $set: { dueDate: new Date('2027-03-01T00:00:00Z') } });
  await Task.updateOne({ _id: w.t.secret._id }, { $set: { status: 'blocked', blockedReason: 'Waiting on vendor' } });
  await runOverdueDigest(now);
  await runOverdueDigest(now);

  const devMail = mailsTo(w.u.dev);
  assert.equal(devMail.length, 1);
  assert.match(devMail[0].html, /Open alpha task/);
  assert.doesNotMatch(devMail[0].html, /Secret alpha plan/); // dev cannot see the confidential task
  const mgrMail = mailsTo(w.u.manager);
  assert.equal(mgrMail.length, 1);
  assert.match(mgrMail[0].html, /Secret alpha plan/);
  assert.equal(mailsTo(w.u.outsider).length, 0);
});

test('weekly report: managers see only their projects; scheduled send is idempotent', async () => {
  await dispatchWeeklyReport({ idempotent: true });
  await dispatchWeeklyReport({ idempotent: true });
  const out = mailsTo(w.u.outsider);
  assert.equal(out.length, 1);
  assert.match(out[0].html, /Beta/);
  assert.doesNotMatch(out[0].html, /Alpha/);
  const mgr = mailsTo(w.u.manager);
  assert.equal(mgr.length, 1);
  assert.match(mgr[0].html, /Alpha/);
  assert.doesNotMatch(mgr[0].html, /Beta/);
  assert.equal(mailsTo(w.u.admin).length, 1);
  assert.equal(mailsTo(w.u.dev).length, 0);
});

test('weekly report preview is scoped for managers and denied to members', async () => {
  const out = await login(app, w.u.outsider);
  const page = await out.get('/admin/weekly-report/preview');
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.text, /Alpha/);
  const dev = await login(app, w.u.dev);
  assert.notEqual((await dev.get('/admin/weekly-report/preview')).status, 200);
  // Only system admins can trigger a send.
  const mgr = await login(app, w.u.manager);
  await mgr.post('/admin/weekly-report');
  assert.equal(outbox.length, 0);
});

test('status-change notices name the task only for people allowed to see it', async () => {
  const dev2 = await login(app, w.u.dev2);
  await Task.updateOne({ _id: w.t.secret._id }, { $set: { status: 'in_progress' } });
  await dev2.xhr(`${P(w.alpha)}/tasks/${w.t.secret._id}/status`, { newStatus: 'ready_for_review', note: 'done' }).expect(200);
  const notes = await Notification.find({ task: w.t.secret._id }).populate('recipient', 'email').lean();
  assert.ok(notes.length > 0);
  for (const n of notes) {
    assert.ok([w.u.manager.email, w.u.qa.email, w.u.admin.email, w.u.dev2.email].includes(n.recipient.email), n.recipient.email);
  }
  assert.equal(mailsTo(w.u.dev).length, 0);
  assert.equal(mailsTo(w.u.viewer).length, 0);
});
