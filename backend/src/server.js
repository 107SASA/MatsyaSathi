import { createApp } from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { startJobPoller, stopJobPoller } from './lib/jobQueue.js';
import { registerWhatsAppJobs } from './modules/webhooks/whatsapp.jobs.js';

const app = createApp();

const server = app.listen(config.port, () => {
  logger.info(
    `Matsya Sathi backend listening on port ${config.port} [${config.nodeEnv}]`,
  );
});

registerWhatsAppJobs();
startJobPoller();

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received - shutting down gracefully`);
  // Let the in-flight job finish so it is not left locked for LOCK_TIMEOUT_MS.
  await stopJobPoller().catch((err) =>
    logger.error('job.poller.stop_failed', { message: err.message }),
  );
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => shutdown(signal));
}

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    reason: reason instanceof Error ? reason.stack : String(reason),
  });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { stack: err.stack });
  process.exit(1);
});
