const { Resend } = require('resend');

// The Resend client is created on first use, so the app can boot (and tests
// can run) without an API key. EMAIL_TRANSPORT=memory keeps messages in
// `outbox` instead of sending them (tests and local fixtures only).
let resend = null;
const outbox = [];

async function sendEmail(to, subject, html) {
  if (process.env.EMAIL_TRANSPORT === 'memory') {
    outbox.push({ to, subject, html, at: new Date() });
    return { id: `mem-${outbox.length}` };
  }
  if (!resend) resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: process.env.EMAIL_FROM,
    to,
    subject,
    html
  });
  if (error) throw new Error(`Email send failed: ${error.message}`);
  return data;
}

module.exports = { sendEmail, outbox };
