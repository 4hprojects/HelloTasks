const mongoose = require('mongoose');

/**
 * One record per delivered notification key (event + recipient + window).
 * Inserting the key before sending makes jobs and retries idempotent: a
 * duplicate key means "already sent". Records expire after 45 days.
 */
const deliverySchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  channel: { type: String, enum: ['email', 'in_app'], default: 'email' },
  status: { type: String, enum: ['claimed', 'sent', 'failed'], default: 'claimed' },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 45 }
}, { collection: 'ht_notification_deliveries' });

module.exports = mongoose.model('NotificationDelivery', deliverySchema);
