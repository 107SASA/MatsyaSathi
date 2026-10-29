import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { safeUserId } from './requestContext.js';

// 404 handler - mount after all routes, before errorHandler.
export function notFound(req, res, next) {
  res.status(404).json({
    error: {
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      requestId: req.id,
    },
  });
}

// Centralised error handler. Must keep the 4-arg signature for Express.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // A unique-constraint race the service did not turn into its own 409
  // (e.g. the same farmer onboarding twice at once) is a conflict, not a crash.
  const uniqueRace = !err.status && !err.statusCode && err.code === 'P2002';
  const status = err.status || err.statusCode || (uniqueRace ? 409 : 500);

  const logMeta = {
    requestId: req.id,
    method: req.method,
    path: req.originalUrl.split('?')[0],
    userId: safeUserId(req.user),
  };
  if (status >= 500) {
    logger.error(err.message, { ...logMeta, stack: err.stack });
  } else {
    logger.warn(err.message, logMeta);
  }

  const exposeMessage = status < 500 || !config.isProduction;
  // Prisma's own text names tables / fields; the log keeps it, the client gets a plain line.
  const clientMessage = uniqueRace ? 'This record already exists.' : err.message;

  const body = {
    error: {
      message: exposeMessage ? clientMessage : 'Internal Server Error',
      // The request id lets a user quote a failure without exposing internals.
      requestId: req.id,
    },
  };

  // Never leak stack traces in production.
  if (!config.isProduction && err.stack) {
    body.error.stack = err.stack;
  }

  res.status(status).json(body);
}
