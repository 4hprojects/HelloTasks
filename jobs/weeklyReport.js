const cron = require('node-cron');
const AppSetting = require('../models/AppSetting');
const { acquireJobLock } = require('../utils/jobLock');
const { dispatchWeeklyReport } = require('../controllers/adminController');

function startWeeklyReport() {
  // Runs every Monday at 08:00 UTC
  const job = cron.schedule('0 8 * * 1', async () => {
    try {
      if (!(await acquireJobLock('weeklyReport'))) {
        console.log('[WeeklyReport] Already ran today in another instance — skipping.');
        return;
      }
      console.log('[WeeklyReport] Running scheduled send…');
      const settings = await AppSetting.findById('app');
      if (!settings || !settings.weeklyReportAutoSend) {
        console.log('[WeeklyReport] Auto-send disabled — skipping.');
        return;
      }

      const sent = await dispatchWeeklyReport({ idempotent: true });
      console.log(`[WeeklyReport] Done — ${sent} recipient(s) notified.`);
    } catch (err) {
      console.error('[WeeklyReport] Job error:', err.message);
    }
  }, { timezone: 'UTC' });

  console.log('[WeeklyReport] Scheduled — runs every Monday at 08:00 UTC.');
  return job;
}

module.exports = { startWeeklyReport };
