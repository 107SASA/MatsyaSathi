import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';
import { z } from 'zod';

// Always backend/.env, whatever directory the process was started from
// (PM2 / systemd may start it elsewhere). Variables already set in the real
// environment still win over the file.
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') });

// Used when WHATSAPP_AI_MODEL / WHATSAPP_AI_BASE_URL are blank. Empty = must be set.
export const AI_PROVIDER_DEFAULTS = Object.freeze({
  groq: { model: 'openai/gpt-oss-120b', baseUrl: 'https://api.groq.com/openai/v1' },
  anthropic: { model: 'claude-opus-5', baseUrl: '' },
  openai_compatible: { model: '', baseUrl: '' },
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  // Short-lived access token, longer-lived refresh token.
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().min(1).default('30d'),

  // "mock": generate + log the OTP, never call an SMS provider.
  // "sms":  Message Central VerifyNow generates, sends, and verifies the OTP.
  OTP_MODE: z.enum(['mock', 'sms']).default('mock'),

  // App-store review login (Google Play / Apple reviewers cannot receive our
  // SMS). For this ONE number no SMS is sent and REVIEW_LOGIN_OTP is always
  // the code. Both blank = disabled. Every other number uses OTP_MODE.
  REVIEW_LOGIN_PHONE: z
    .string()
    .trim()
    .regex(/^(\+91[6-9]\d{9})?$/, 'REVIEW_LOGIN_PHONE must look like +919XXXXXXXXX')
    .optional()
    .default(''),
  REVIEW_LOGIN_OTP: z
    .string()
    .trim()
    .regex(/^(\d{6})?$/, 'REVIEW_LOGIN_OTP must be 6 digits')
    .optional()
    .default(''),

  // Required when OTP_MODE=sms. Never expose these to the frontend.
  MESSAGE_CENTRAL_CUSTOMER_ID: z.string().trim().optional().default(''),
  MESSAGE_CENTRAL_AUTH_TOKEN: z.string().trim().optional().default(''),
  MESSAGE_CENTRAL_BASE_URL: z
    .string()
    .url()
    .optional()
    .default('https://cpaas.messagecentral.com'),

  // "mock": log outbound WhatsApp messages, never call Meta.
  // "live": send/receive through the WhatsApp Cloud API.
  WHATSAPP_MODE: z.enum(['mock', 'live']).default('mock'),

  // Required when WHATSAPP_MODE=live. Never expose these to the frontend.
  WHATSAPP_PHONE_NUMBER_ID: z.string().trim().optional().default(''),
  WHATSAPP_ACCESS_TOKEN: z.string().trim().optional().default(''),
  WHATSAPP_APP_SECRET: z.string().trim().optional().default(''),
  WHATSAPP_VERIFY_TOKEN: z.string().trim().optional().default(''),
  WHATSAPP_GRAPH_VERSION: z
    .string()
    .trim()
    .regex(/^v\d+\.\d+$/, 'WHATSAPP_GRAPH_VERSION must look like v21.0')
    .default('v21.0'),
  // Approved template used outside Meta's 24h customer-service window. Its body
  // must take exactly one {{1}} parameter (the agent's message text).
  WHATSAPP_TEMPLATE_NAME: z.string().trim().optional().default(''),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().trim().min(2).default('en'),
  // WhatsApp Business Account id (Meta Business Manager -> WhatsApp accounts).
  // Needed to list / submit message templates for broadcasts.
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().trim().optional().default(''),
  // Anti-spam: a farmer gets at most one MARKETING broadcast in this many
  // hours (0 = no limit). UTILITY broadcasts (alerts) are not limited.
  WHATSAPP_BROADCAST_MIN_GAP_HOURS: z.coerce.number().int().min(0).max(720).default(24),

  // "off":  inbound messages wait in the admin inbox (no AI).
  // "live": the AI agent answers BOT conversations. Needs WHATSAPP_AI_API_KEY.
  WHATSAPP_AI_MODE: z.enum(['off', 'live']).default('off'),
  // Model vendor. "openai_compatible" covers any /chat/completions API
  // (OpenAI, OpenRouter, Gemini, Together, Ollama...) via WHATSAPP_AI_BASE_URL.
  WHATSAPP_AI_PROVIDER: z.enum(['groq', 'anthropic', 'openai_compatible']).default('groq'),
  WHATSAPP_AI_API_KEY: z.string().trim().optional().default(''),
  // Blank -> the provider's default (see AI_PROVIDER_DEFAULTS).
  WHATSAPP_AI_MODEL: z.string().trim().optional().default(''),
  WHATSAPP_AI_BASE_URL: z.union([z.literal(''), z.string().trim().url()]).optional().default(''),
  // Alert admins when a handoff has had no agent reply for this long.
  WHATSAPP_HANDOFF_SLA_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

  ALLOWED_ORIGINS: z
    .string()
    .min(1, 'ALLOWED_ORIGINS is required (comma-separated list, never "*")'),

  // Optional sliding-window store shared across instances. When unset, each
  // Node process uses an in-memory window (fine for a single backend replica).
  UPSTASH_REDIS_REST_URL: z.string().trim().optional().default(''),
  UPSTASH_REDIS_REST_TOKEN: z.string().trim().optional().default(''),

  // Shared secret for the website's visitor counter (/site-visits). Only the
  // website server sends it (header X-Site-Key). Blank = endpoint disabled.
  SITE_VISITS_KEY: z
    .string()
    .trim()
    .refine((v) => v === '' || v.length >= 24, 'SITE_VISITS_KEY must be at least 24 characters')
    .optional()
    .default(''),

  // S3-compatible object storage (DigitalOcean Spaces in prod, MinIO in dev).
  S3_ENDPOINT: z.string().url('S3_ENDPOINT must be a valid URL'),
  S3_REGION: z.string().trim().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(1, 'S3_BUCKET is required'),
  S3_ACCESS_KEY_ID: z.string().trim().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().trim().optional().default(''),
  // Public base URL objects are served from, when it differs from
  // S3_ENDPOINT (e.g. a Spaces CDN endpoint). Falls back to
  // "<bucket>.<endpoint-host>" when unset.
  S3_PUBLIC_URL: z.string().url().optional().default(''),

  // Server-side ceiling for any future file upload (pond images, doctor docs).
  // Enforced in code, not just trusted from the client. See src/lib/fileUpload.js.
  MAX_UPLOAD_MB: z.coerce.number().positive().max(50).default(10),
})
  .superRefine((env, ctx) => {
    if (env.OTP_MODE === 'sms') {
      if (!env.MESSAGE_CENTRAL_CUSTOMER_ID) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MESSAGE_CENTRAL_CUSTOMER_ID'],
          message: 'MESSAGE_CENTRAL_CUSTOMER_ID is required when OTP_MODE=sms.',
        });
      }
      if (!env.MESSAGE_CENTRAL_AUTH_TOKEN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MESSAGE_CENTRAL_AUTH_TOKEN'],
          message: 'MESSAGE_CENTRAL_AUTH_TOKEN is required when OTP_MODE=sms.',
        });
      }
    }

    if (env.WHATSAPP_MODE === 'live') {
      for (const key of [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_APP_SECRET',
        'WHATSAPP_VERIFY_TOKEN',
      ]) {
        if (!env[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required when WHATSAPP_MODE=live.`,
          });
        }
      }
    }

    if (env.WHATSAPP_AI_MODE === 'live') {
      const defaults = AI_PROVIDER_DEFAULTS[env.WHATSAPP_AI_PROVIDER];
      const required = [
        ['WHATSAPP_AI_API_KEY', env.WHATSAPP_AI_API_KEY],
        ['WHATSAPP_AI_MODEL', env.WHATSAPP_AI_MODEL || defaults.model],
      ];
      // The Anthropic SDK knows its own endpoint.
      if (env.WHATSAPP_AI_PROVIDER !== 'anthropic') {
        required.push(['WHATSAPP_AI_BASE_URL', env.WHATSAPP_AI_BASE_URL || defaults.baseUrl]);
      }
      for (const [key, value] of required) {
        if (!value) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required when WHATSAPP_AI_MODE=live and WHATSAPP_AI_PROVIDER=${env.WHATSAPP_AI_PROVIDER}.`,
          });
        }
      }
    }

    const upstashUrl = env.UPSTASH_REDIS_REST_URL;
    const upstashToken = env.UPSTASH_REDIS_REST_TOKEN;
    if (upstashUrl || upstashToken) {
      if (!upstashUrl || !upstashToken) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['UPSTASH_REDIS_REST_URL'],
          message:
            'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be set together.',
        });
      } else {
        try {
          // eslint-disable-next-line no-new
          new URL(upstashUrl);
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['UPSTASH_REDIS_REST_URL'],
            message: 'UPSTASH_REDIS_REST_URL must be a valid URL.',
          });
        }
      }
    }

    if (!env.S3_ACCESS_KEY_ID !== !env.S3_SECRET_ACCESS_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_ACCESS_KEY_ID'],
        message: 'S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be set together.',
      });
    }

    if (env.NODE_ENV !== 'production') return;

    if (!env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_ACCESS_KEY_ID'],
        message: 'S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required in production (photo uploads).',
      });
    }

    // Mock OTP prints the code + phone number to the logs - never in production.
    if (env.OTP_MODE === 'mock') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OTP_MODE'],
        message: 'OTP_MODE=mock is not allowed in production (it logs OTP codes).',
      });
    }

    // WHATSAPP_MODE=mock is allowed in production until Meta verification
    // supplies the live credentials. Live mode still requires those secrets.

    // A real, non-placeholder JWT secret.
    const weak =
      env.JWT_SECRET.length < 32 ||
      /change[-_ ]?me|dev[-_ ]?only|secret123|placeholder|example/i.test(
        env.JWT_SECRET,
      );
    if (weak) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message:
          'In production JWT_SECRET must be >= 32 chars and not a placeholder value. Generate one with: openssl rand -base64 48',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('\n❌  Invalid or missing environment variables:\n');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.') || '(root)'}: ${issue.message}`);
  }
  console.error('\nCheck backend/.env against backend/.env.example, then restart.\n');
  process.exit(1);
}

const env = parsed.data;

export const config = Object.freeze({
  nodeEnv: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  port: env.PORT,
  databaseUrl: env.DATABASE_URL,
  jwt: Object.freeze({
    secret: env.JWT_SECRET,
    accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  }),
  otpMode: env.OTP_MODE,
  reviewLogin: Object.freeze({
    enabled: Boolean(env.REVIEW_LOGIN_PHONE && env.REVIEW_LOGIN_OTP),
    phone: env.REVIEW_LOGIN_PHONE,
    otp: env.REVIEW_LOGIN_OTP,
  }),
  messageCentral: Object.freeze({
    customerId: env.MESSAGE_CENTRAL_CUSTOMER_ID,
    authToken: env.MESSAGE_CENTRAL_AUTH_TOKEN,
    baseUrl: env.MESSAGE_CENTRAL_BASE_URL.replace(/\/+$/, ''),
  }),
  whatsapp: Object.freeze({
    mode: env.WHATSAPP_MODE,
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: env.WHATSAPP_ACCESS_TOKEN,
    appSecret: env.WHATSAPP_APP_SECRET,
    verifyToken: env.WHATSAPP_VERIFY_TOKEN,
    graphVersion: env.WHATSAPP_GRAPH_VERSION,
    template: Object.freeze({
      name: env.WHATSAPP_TEMPLATE_NAME,
      language: env.WHATSAPP_TEMPLATE_LANGUAGE,
    }),
    businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
    broadcastMinGapMs: env.WHATSAPP_BROADCAST_MIN_GAP_HOURS * 60 * 60 * 1000,
    aiMode: env.WHATSAPP_AI_MODE,
    ai: Object.freeze({
      provider: env.WHATSAPP_AI_PROVIDER,
      apiKey: env.WHATSAPP_AI_API_KEY,
      model: env.WHATSAPP_AI_MODEL || AI_PROVIDER_DEFAULTS[env.WHATSAPP_AI_PROVIDER].model,
      baseUrl: (env.WHATSAPP_AI_BASE_URL || AI_PROVIDER_DEFAULTS[env.WHATSAPP_AI_PROVIDER].baseUrl).replace(/\/+$/, ''),
    }),
    handoffSlaMs: env.WHATSAPP_HANDOFF_SLA_MINUTES * 60 * 1000,
  }),
  allowedOrigins: Object.freeze(
    env.ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  ),
  s3: Object.freeze({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    publicUrl: env.S3_PUBLIC_URL || '',
  }),
  uploads: Object.freeze({
    maxBytes: env.MAX_UPLOAD_MB * 1024 * 1024,
  }),
  upstash: Object.freeze({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  }),
  siteVisits: Object.freeze({
    key: env.SITE_VISITS_KEY,
  }),
});

export default config;
