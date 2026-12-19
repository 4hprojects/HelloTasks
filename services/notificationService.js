/**
 * Notification delivery: in-app notice plus optional email.
 *  - In-app notices are always written (they work while email is down).
 *  - Email respects the recipient's per-type opt-out and account status.
 *  - An optional idempotency key makes a delivery happen at most once,
 *    across retries, restarts and parallel containers.
 *  - Email failures are logged and never break the request.
 */
const User = require('../models/User');
const NotificationDelivery = require('../models/NotificationDelivery');
const { notify } = require('../utils/notify');
const { sendEmail } = require('./emailService');

// Types a user may switch off for email (labels used on the preferences page).
const EMAIL_TYPES = {
  task_assigned: 'A task is assigned to me',
  task_ready_for_review: 'Work is ready for my review',
  task_returned: 'My work is returned for refinement',
  task_approved: 'Work needs my lead sign-off',
  task_completed: 'My task is completed',
  task_mention: 'Someone mentions me in a comment',
  due_reminder: 'A task of mine is due tomorrow',
  task_overdue: 'Daily digest of overdue and blocked work',
  weekly_report: 'Weekly report',
};

async function claim(key, channel = 'email') {
  try {
    await NotificationDelivery.create({ key, channel, attempts: 1 });
    return true;
  } catch (err) {
    if (err && err.code === 11000) return false;
    throw err;
  }
}

async function markDelivery(key, status, error = '') {
  await NotificationDelivery.updateOne({ key }, { $set: { status, lastError: String(error).slice(0, 500) } }).catch(() => {});
}

function emailAllowed(user, type) {
  if (!user || user.accountStatus !== 'active' || !user.email) return false;
  const off = (user.notificationPrefs && user.notificationPrefs.emailOff) || [];
  return !off.includes(type);
}

/**
 * @param {object} p
 * @param {string|object} p.recipient user id or user document
 * @param {string} p.type notification type
 * @param {string} [p.message] in-app text (omit to skip the in-app notice)
 * @param {object} [p.email] { subject, html }
 * @param {object} [p.link] { link, projectId, taskId }
 * @param {string} [p.key] idempotency key
 * @returns {Promise<{inApp: boolean, email: boolean}>}
 */
async function deliver({ recipient, type, message, email, link = {}, key }) {
  const result = { inApp: false, email: false };
  if (!recipient) return result;
  const id = recipient._id || recipient;

  if (key && !(await claim(key))) return result;

  if (message) {
    await notify(id, type, message, link);
    result.inApp = true;
  }

  if (email) {
    const user = recipient.email && recipient.accountStatus && recipient.notificationPrefs !== undefined
      ? recipient
      : await User.findById(id).select('email fullName accountStatus notificationPrefs').lean();
    if (emailAllowed(user, type)) {
      try {
        await sendEmail(user.email, email.subject, email.html);
        result.email = true;
        if (key) await markDelivery(key, 'sent');
      } catch (err) {
        console.error(`[notify] email ${type} failed:`, err.message);
        if (key) await markDelivery(key, 'failed', err.message);
      }
    }
  }
  return result;
}

module.exports = { deliver, claim, emailAllowed, EMAIL_TYPES };
