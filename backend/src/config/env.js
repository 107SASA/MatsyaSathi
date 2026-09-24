import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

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

  // Required when OTP_MODE=sms. Never expose these to the frontend.
  MESSAGE_CENTRAL_CUSTOMER_ID: z.string().trim().optional().default(''),
  MESSAGE_CENTRAL_AUTH_TOKEN: z.string().trim().optional().default(''),
  MESSAGE_CENTRAL_BASE_URL: z
    .string()
    .url()
    .optional()
    .default('https://cpaas.messagecentral.com'),

  ALLOWED_ORIGINS: z
    .string()
    .min(1, 'ALLOWED_ORIGINS is required (comma-separated list, never "*")'),

  // Optional sliding-window store shared across instances. When unset, each
  // Node process uses an in-memory window (fine for a single backend replica).
  UPSTASH_REDIS_REST_URL: z.string().trim().optional().default(''),
  UPSTASH_REDIS_REST_TOKEN: z.string().trim().optional().default(''),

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
  messageCentral: Object.freeze({
    customerId: env.MESSAGE_CENTRAL_CUSTOMER_ID,
    authToken: env.MESSAGE_CENTRAL_AUTH_TOKEN,
    baseUrl: env.MESSAGE_CENTRAL_BASE_URL.replace(/\/+$/, ''),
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
});

export default config;
