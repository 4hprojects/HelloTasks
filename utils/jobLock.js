/**
 * acquireJobLock(name, date) — returns true for the first caller of a job on a
 * given UTC day and false for every later caller. Other errors are rethrown.
 */
function jobKey(name, date = new Date()) {
  return `${name}:${date.toISOString().slice(0, 10)}`;
}

async function acquireJobLock(name, date = new Date(), Model = require('../models/JobRun')) {
  try {
    await Model.create({ _id: jobKey(name, date) });
    return true;
  } catch (err) {
    if (err && err.code === 11000) return false;
    throw err;
  }
}

module.exports = { acquireJobLock, jobKey };
