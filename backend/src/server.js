import { createApp } from './app.js';

const { app, db, config, runBackgroundReconcile } = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[qube-backend] Express API listening on http://${config.host}:${config.port} (SQLite: ${config.sqliteDbPath})`,
  );
});

const pollTimer = setInterval(() => {
  runBackgroundReconcile().catch((err) => {
    console.warn(`[qube-backend] Background reconcile error: ${err.message}`);
  });
}, config.healthPollIntervalMs);

function shutdown(signal) {
  console.log(`[qube-backend] Received ${signal}, shutting down cleanly...`);
  clearInterval(pollTimer);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore close errors
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
