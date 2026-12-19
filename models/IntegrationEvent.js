const mongoose = require('mongoose');

/**
 * Receipt for every inbound webhook delivery. The unique { provider, deliveryId }
 * index makes processing idempotent: a replayed delivery is acknowledged
 * without a second effect. Only minimized metadata is stored, never raw payloads.
 */
const integrationEventSchema = new mongoose.Schema({
  provider: { type: String, required: true },         // github | hello:<source>
  deliveryId: { type: String, required: true },
  eventType: { type: String, default: '' },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  status: { type: String, enum: ['received', 'processed', 'ignored', 'failed'], default: 'received' },
  result: { type: String, default: '', maxlength: 500 },
  attempts: { type: Number, default: 1 },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 }
}, { collection: 'ht_integration_events' });

integrationEventSchema.index({ provider: 1, deliveryId: 1 }, { unique: true });
integrationEventSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('IntegrationEvent', integrationEventSchema);
