import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';

import { config } from './config/env.js';
import { morganStream } from './config/logger.js';
import { globalLimiter, authLimiter, mutationLimiter } from './middleware/rateLimit.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { requestId, auditLog } from './middleware/requestContext.js';
import { rlsContext } from './db/rlsContext.js';
import healthRouter from './routes/health.js';
import authRouter from './modules/auth/auth.routes.js';
import farmersRouter from './modules/farmers/farmers.routes.js';
import doctorsRouter from './modules/doctors/doctors.routes.js';
import categoriesRouter from './modules/categories/categories.routes.js';
import enquiriesRouter from './modules/enquiries/enquiries.routes.js';
import tutorialsRouter from './modules/tutorials/tutorials.routes.js';
import notificationsRouter from './modules/notifications/notifications.routes.js';
import adminUsersRouter from './modules/admin-users/admin-users.routes.js';
import adminRolesRouter from './modules/admin-roles/admin-roles.routes.js';
import adminAlertsRouter from './modules/admin-alerts/admin-alerts.routes.js';
import farmerIssuesRouter from './modules/farmer-issues/farmer-issues.routes.js';
import reportsRouter from './modules/reports/reports.routes.js';
import geoRouter from './modules/geo/geo.routes.js';
import uploadsRouter from './modules/uploads/uploads.routes.js';
import webhooksRouter from './modules/webhooks/webhooks.routes.js';
import inboxRouter from './modules/inbox/inbox.routes.js';
import broadcastsRouter from './modules/broadcasts/broadcasts.routes.js';
import siteVisitsRouter from './modules/site-visits/site-visits.routes.js';

export function createApp() {
  const app = express();

  // Behind a reverse proxy (nginx / load balancer) in production.
  app.set('trust proxy', 1);

  // Security headers — explicit CSP, frame denial, HSTS, nosniff.
  // (This API is Express, not Next.js; equivalent of next.config.js headers.)
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      noSniff: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      // Admin dashboard and farmer app call this API from other origins.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // CORS locked to an explicit allow-list - never "*".
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (curl, server-to-server) with no Origin.
        if (!origin || config.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        // Still rejected, but as a 403 rather than a 500 server error.
        const err = new Error(`Origin not allowed by CORS: ${origin}`);
        err.status = 403;
        return callback(err);
      },
      credentials: true,
    }),
  );

  app.use(compression());
  app.use(
    express.json({
      limit: '1mb',
      // Keep the exact bytes for webhook HMAC verification (X-Hub-Signature-256).
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // RLS session claims (JWT / auth body) — after JSON so login/OTP bodies exist.
  app.use(rlsContext);

  // Correlation id first, so every log line below can reference it.
  app.use(requestId);

  // HTTP access logging -> winston -> rotating file. The custom `:id` token is
  // the request id set by the `requestId` middleware above.
  morgan.token('id', (req) => req.id);
  // Path only: query strings carry search terms such as farmer phone numbers.
  morgan.token('path', (req) => (req.originalUrl || req.url || '').split('?')[0]);
  app.use(
    morgan(
      ':id :remote-addr ":method :path" :status :res[content-length] :response-time ms ":user-agent"',
      { stream: morganStream },
    ),
  );

  // Structured audit trail for every state-changing request (records userId,
  // never phone/email). Registered before routes so its `finish` hook fires.
  app.use(auditLog);

  // Website visitor counter: server-to-server with a shared key, and every call
  // comes from the website's one IP, so it sits before the per-IP limiters.
  app.use('/site-visits', siteVisitsRouter);

  // A NUL byte in the URL can never be a valid id or search term, and
  // PostgreSQL rejects it with an error (500). Answer 400 up front instead.
  app.use((req, res, next) => {
    if (/%00|\0/.test(req.originalUrl || '')) {
      return res.status(400).json({ error: { message: 'Invalid characters in URL.', requestId: req.id } });
    }
    return next();
  });

  // Sliding-window rate limits: global, auth, and state-changing routes.
  app.use(globalLimiter);
  app.use(mutationLimiter);
  app.use('/auth', authLimiter);

  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/farmers', farmersRouter);
  app.use('/doctors', doctorsRouter);
  app.use('/categories', categoriesRouter);
  app.use('/enquiries', enquiriesRouter);
  app.use('/tutorials', tutorialsRouter);
  app.use('/notifications', notificationsRouter);
  app.use('/admin-users', adminUsersRouter);
  app.use('/admin-roles', adminRolesRouter);
  app.use('/admin-alerts', adminAlertsRouter);
  app.use('/farmer-issues', farmerIssuesRouter);
  app.use('/reports', reportsRouter);
  app.use('/geo', geoRouter);
  app.use('/uploads', uploadsRouter);
  app.use('/webhooks', webhooksRouter);
  app.use('/inbox', inboxRouter);
  app.use('/whatsapp-broadcasts', broadcastsRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

export default createApp;
