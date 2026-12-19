require('dotenv').config();

// config/supabase.js creates its client at require time and throws without these.
const REQUIRED_ENV = ['MONGO_URI', 'SESSION_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
const REQUIRED_IN_PRODUCTION = ['SUPABASE_STORAGE_BUCKET', 'RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL'];
const missing = [
  ...REQUIRED_ENV,
  ...(process.env.APP_ENV === 'production' ? REQUIRED_IN_PRODUCTION : [])
].filter(k => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const { MongoStore } = require('connect-mongo');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { createApp } = require('./app');
const { createShutdown } = require('./utils/shutdown');
const { startDueDateReminder } = require('./jobs/dueDateReminder');
const { startWeeklyReport } = require('./jobs/weeklyReport');
const { startOverdueDigest } = require('./jobs/overdueDigest');

process.on('unhandledRejection', err => {
  console.error('[unhandledRejection]', err && err.stack ? err.stack : err);
});

const PORT = process.env.PORT || 3000;

// One MongoDB connection: the session store reuses Mongoose's client.
const dbReady = connectDB();

const app = createApp({
  sessionStore: MongoStore.create({ clientPromise: dbReady.then(conn => conn.getClient()) })
});

const cronJobs = [];
let server = null;

const shutdown = createShutdown({
  getServer: () => server,
  tasks: cronJobs,
  disconnect: () => mongoose.disconnect()
});
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Accept requests and start scheduled jobs only once MongoDB is connected.
async function start() {
  await dbReady;
  server = app.listen(PORT, () => {
    console.log(`HelloTasks running on http://localhost:${PORT}`);
  });
  cronJobs.push(startDueDateReminder(), startWeeklyReport(), startOverdueDigest());
}

start();
