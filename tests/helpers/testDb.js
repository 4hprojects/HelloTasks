/**
 * Disposable MongoDB for integration tests (mongodb-memory-server).
 * Never touches MONGO_URI or any shared database.
 */
require('./env');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let server = null;

async function startDb() {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'hellotasks_test' });
  // Build indexes up front so unique constraints apply in tests.
  await Promise.all(Object.values(mongoose.models).map(m => m.syncIndexes()));
}

async function stopDb() {
  await mongoose.disconnect();
  if (server) await server.stop();
}

async function clearDb() {
  const cols = await mongoose.connection.db.collections();
  await Promise.all(cols.map(c => c.deleteMany({})));
}

module.exports = { startDb, stopDb, clearDb };
