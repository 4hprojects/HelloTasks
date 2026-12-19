/**
 * Browser-test server for the main app: disposable in-memory MongoDB seeded
 * with the shared fixtures. Never uses MONGO_URI or real services.
 */
const { startDb } = require('../helpers/testDb');
const { buildWorld } = require('../helpers/fixtures');
const makeApp = require('../helpers/app');
const Task = require('../../models/Task');

(async () => {
  await startDb();
  const w = await buildWorld();
  // A long title checks that cards and tables wrap on narrow screens.
  await Task.updateOne({ _id: w.t.open._id }, { $set: { labels: ['backend', 'very-long-label-name-for-wrapping'] } });
  makeApp().listen(4174, '127.0.0.1', () => console.log('app test server on 4174'));
})().catch(err => { console.error(err); process.exit(1); });
