const mongoose = require('mongoose');

const appSettingSchema = new mongoose.Schema({
  _id: { type: String, default: 'app' },
  appName: { type: String, default: 'HelloTasks' },
  supportEmail: { type: String, default: '' },
  // Invite-only by default (HT-PLAN D-007). Existing settings documents keep their stored value.
  openRegistration: { type: Boolean, default: false },
  weeklyReportNote: { type: String, default: '' },
  weeklyReportAutoSend: { type: Boolean, default: false },
  authRateLimitEnabled: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('AppSetting', appSettingSchema);
