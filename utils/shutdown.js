/**
 * createShutdown — returns an idempotent signal handler for SIGTERM/SIGINT.
 * Order: stop cron tasks → stop accepting HTTP connections → disconnect MongoDB → exit(0).
 * If that takes longer than timeoutMs, it forces exit(1).
 */
function createShutdown({ getServer, tasks = [], disconnect, timeoutMs = 10000, exit = code => process.exit(code), log = console.log }) {
  let started = false;

  return async function shutdown(signal) {
    if (started) return;
    started = true;
    log(`[Shutdown] ${signal || 'signal'} received — shutting down.`);

    const timer = setTimeout(() => {
      log('[Shutdown] Timed out — forcing exit.');
      exit(1);
    }, timeoutMs);
    if (timer.unref) timer.unref();

    try {
      for (const task of tasks) if (task && task.stop) task.stop();
      const server = getServer && getServer();
      if (server) await new Promise(resolve => server.close(() => resolve()));
      if (disconnect) await disconnect();
      clearTimeout(timer);
      log('[Shutdown] Clean exit.');
      exit(0);
    } catch (err) {
      clearTimeout(timer);
      log(`[Shutdown] Error: ${err && err.message}`);
      exit(1);
    }
  };
}

module.exports = { createShutdown };
