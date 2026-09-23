# Matsya Sathi — Security Controls

Scope: `backend/` (Node.js + Express + Prisma API), with notes on how the
`admin-dashboard/` and `farmer-app/` clients handle credentials. This document
records what is implemented in code today and what is deliberately deferred
pending a business decision. It is written to support the ISO 27001
technical-readiness goal; Annex A references are indicative, not a formal SoA.

This platform is **not** Next.js / Supabase. Equivalent controls live on
Express (`helmet` + route middleware), PostgreSQL RLS, and Vite (admin SPA
headers). There is no `service_role` key and no React Server Actions.

Last reviewed: 2026-09-12.
Baseline established: 2026-09-03 (Stage 6 hardening pass).

## ISO 27001 Annex A — control mapping (audit paper trail)

| Annex A area | Control IDs (indicative) | What is implemented |
| --- | --- | --- |
| **Access control** | A.5.15, A.5.18, A.8.2, A.8.3, A.8.5 | JWT access/refresh (`iss` + `typ`); `authGuard` / `requireRole` / `requirePermission`; farmers scoped to own rows; admins re-checked from DB on every request. PostgreSQL **RLS is ENABLE + FORCE** on every table; tenant policies never use `USING (true)` — they bind to `app.role` / `app.user_id` / `app.farmer_id` / `app.phone`. |
| **Logging & monitoring** | A.8.15, A.8.16 | Correlation id (`X-Request-Id`); winston `type:"audit"` on every POST/PUT/PATCH/DELETE; **`AuditLog` row** on every CUD of assets (Doctor, Tutorial, Category), users (AdminUser, Farmer) and roles (AdminRoleProfile). Rotating files, 14 days. |
| **Cryptography** | A.8.24, A.5.17 | TLS at the reverse proxy (`trust proxy`); HSTS 1 year; bcrypt cost 12 (passwords + OTP hashes); JWT HS256 with production secret strength gate; tokens never in `localStorage` (admin) / Keychain-only (farmer). |
| **Secure development** | A.8.25, A.8.26, A.8.27, A.8.28, A.8.29 | Parameterised Prisma only; **zod `.strict()` on every mutation** (and almost every query); sliding-window rate limits on global / auth / mutations (optional Upstash Redis); explicit CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`; gitleaks + `npm audit`; secrets (`JWT_SECRET`, `DATABASE_URL`, Message Central, Upstash) are server-only — never imported into the Vite admin app or Expo farmer app. |

### Review history

| Date | Change |
| --- | --- |
| 2026-09-03 | Stage 6 baseline — §§1–7 below. |
| 2026-09-04 | Stages 7–12 review. Admin self-service management module now exists (closes gap 5). Client credential-handling documented (§8). Notifications delivery reviewed — in-app only, no third-party processor (§9). No regressions to §§1–7. |
| 2026-09-12 | Security pass: explicit API + SPA headers; sliding-window rate limit (in-memory or Upstash); Postgres RLS on all tables; `AuditLog` CUD inserts; confirmed no privileged DB key in clients; zod on remaining body-less mutations. |

---

## 1. Database access — no injection surface

**Status: implemented.**

- Every database call goes through the Prisma Client
  ([`src/db/prisma.js`](../backend/src/db/prisma.js)). Prisma sends
  parameterised queries; user input is never concatenated into SQL.
- No `$queryRaw`, `$queryRawUnsafe`, `$executeRaw`, `$executeRawUnsafe` or
  string-built SQL anywhere in `backend/` (verified by grep; add a lint/CI grep
  if this needs to be enforced continuously).
- No `eval`, `new Function`, or `child_process` in the backend.
- Search filters use Prisma operators (`contains`, `in`, `gte`/`lte`), not raw
  `LIKE` strings.

_A.8.28 (secure coding), A.8.26 (application security requirements)._

## 2. Input validation — allow-list, reject-unknown

**Status: implemented.**

- Every route validates `body`, `query` and route `params` with a zod schema via
  [`validate(schema, source)`](../backend/src/lib/validate.js) before the handler
  runs.
- All request schemas are `.strict()` — unknown / unexpected fields are rejected
  with `400`, not silently stripped. This blocks mass-assignment (e.g. a farmer
  trying to send `"blocked": false`, or `"isActive"` on a doctor create).
- Body size is capped at `1mb` (`express.json` / `express.urlencoded`).
- Input-free GETs (`/health`, `/auth/me`, `/auth/admin/ping`, unread-count,
  weather, role list) have no body. Body-less **mutations** use
  `emptyBodySchema` (`.strict()` empty object) so extra fields are still 400.
- Environment variables are themselves validated with zod at boot
  ([`src/config/env.js`](../backend/src/config/env.js)); the process exits on a
  bad/missing value.

_A.8.28, A.5.14 (information transfer controls)._

## 3. Secrets & credentials

**Status: implemented.**

- **JWT secret** is read only from `process.env.JWT_SECRET` via `config.jwt.secret`
  ([`src/config/env.js`](../backend/src/config/env.js),
  [`src/modules/auth/tokens.js`](../backend/src/modules/auth/tokens.js)). No
  hard-coded fallback anywhere.
- In `NODE_ENV=production` the boot config **refuses to start** if
  `JWT_SECRET` is < 32 chars or matches a placeholder pattern
  (`change-me`, `dev-only`, `example`, …).
- In `NODE_ENV=production` the boot config also refuses `OTP_MODE=mock`
  (mock mode logs OTP codes — dev/test only).
- **Passwords / OTP codes are never logged.**
  - Admin login never logs the password. A failed login logs
    `auth.admin_login.failed` with **no e-mail** (avoids log-based account
    enumeration); a successful login logs `auth.admin_login.ok` with the
    internal `userId` only.
  - OTP codes are bcrypt-hashed at rest (cost 12) and never stored or logged in
    plaintext — except the local `OTP_MODE=mock` console banner, which is
    blocked in production (above).
  - Passwords are bcrypt-hashed at cost 12; login uses a constant dummy-hash
    compare for unknown accounts to avoid a timing oracle.
- `.env` is git-ignored (`backend/.gitignore`, root `.gitignore`); only
  `.env.example` with placeholders is committed.
- Secret scanning runs on every commit — see §6.

_A.8.24 (use of cryptography), A.5.17 (authentication information), A.8.15 (logging)._

## 4. Audit logging

**Status: implemented.**

- [`src/middleware/requestContext.js`](../backend/src/middleware/requestContext.js):
  - `requestId` — assigns every request a correlation id (`req.id`), honouring a
    sane inbound `X-Request-Id` and otherwise generating a UUID; echoed on the
    `X-Request-Id` response header and included in error responses.
  - `auditLog` — emits one structured `type:"audit"` log line **after every
    state-changing request** (`POST` / `PUT` / `PATCH` / `DELETE`) with:
    `requestId`, `method`, `route` (template, no ids), `status`, `userId`,
    `role`, `ip`, `durationMs`.
- **Database `AuditLog`** ([`src/lib/auditLog.js`](../backend/src/lib/auditLog.js))
  — one insert after every successful create/update/delete of:
  - assets: `Doctor`, `Tutorial`, `Category`
  - users: `AdminUser`, `Farmer` (including self-service profile and admin block)
  - roles: `AdminRoleProfile`
  Columns: `actorId`, `actorRole`, `action`, `entityType`, `entityId`, optional
  `summary` (no passwords, OTP, phone or e-mail), `requestId`, `ip`.
- **`userId` is the internal id from the verified JWT only** — never the phone
  number or e-mail. Not-yet-onboarded farmers get a stable pseudonymous
  `anon-<sha256(phone) prefix>` subject so activity still correlates without
  exposing the number. `safeUserId()` is a second gate that drops anything not
  matching a cuid / uuid / `anon-` shape.
- Authentication events are logged separately: `auth.admin_login.ok/.failed`,
  `auth.otp_verify.ok`.
- Logs go to a rotating file (`logs/app-%DATE%.log`, 20 MB, 14 days, gzip) via
  winston; HTTP access logs (morgan) carry the same request id.

Deferred (business decision): log shipping / SIEM integration, retention beyond
14 days, and tamper-evidence (e.g. append-only store) for the audit stream.

_A.8.15 (logging), A.8.16 (monitoring activities)._

## 5. File uploads

**Status: control implemented, not yet wired to a route.**

No endpoint accepts uploads today. The hardened helper
[`src/lib/fileUpload.js`](../backend/src/lib/fileUpload.js) is ready for whoever
builds pond-image / doctor-document upload and enforces:

- **MIME type verified from magic bytes**, not the client `Content-Type` or file
  extension (`sniffType()`), against a per-feature allow-list (`UPLOAD_KINDS`).
- **Size checked server-side** against `config.uploads.maxBytes`
  (`MAX_UPLOAD_MB`, default 10, hard max 50).
- **Randomised storage key** — `<kind>/<uuid>.<ext>`; the original filename is
  never used for storage, only kept as a sanitised display label
  (`safeDisplayName()`).

`TODO(uploads)` in that file lists the open **business decisions**: per-feature
size/type limits, PII retention policy for documents, whether an AV scan
(ClamAV) gates usability, S3/MinIO bucket layout, and mandatory time-limited
signed URLs for retrieval (objects must never be public).

_A.8.28, A.5.10 (acceptable use / handling of assets)._

## 6. Dependency & secret scanning

**Status: implemented.**

- **`npm audit`**
  - `npm run audit:backend` (root) → `npm --prefix backend audit --audit-level=high`.
  - Stage-6 result: the `bcrypt@5` → `node-pre-gyp` → `tar` chain (5 high +
    1 critical) was resolved by upgrading to `bcrypt@^6`; a transient
    `deepmerge-ts` advisory via the Prisma CLI was resolved with an npm
    `overrides` pin to `^8.0.2`. **`npm audit` is now clean (0 vulnerabilities).**
- **gitleaks pre-commit hook** (Husky v9, git root = `matsya-sathi/`)
  - [`.husky/pre-commit`](../.husky/pre-commit) runs
    `node scripts/gitleaks.mjs protect --staged` then the backend `npm audit`.
  - [`scripts/gitleaks.mjs`](../scripts/gitleaks.mjs) resolves the real gitleaks
    binary (PATH → `~/bin` → Docker image) and **fails closed** if none is
    found (override with `GITLEAKS_OPTIONAL=1`, discouraged). The `gitleaks` npm
    package is *not* the real tool — do not `npx gitleaks`.
  - [`.gitleaks.toml`](../.gitleaks.toml) extends the default ruleset with a
    tight allow-list for `.example` files and local docker-compose dev
    credentials only.
  - Install instructions: [`scripts/install-gitleaks.md`](../scripts/install-gitleaks.md).
  - Full-history / working-tree scan: `npm run security:secrets`.
- **CI recommendation (not yet configured):** run `npm audit --audit-level=high`
  and `gitleaks detect` in the pipeline so the gate does not depend on local
  hooks.

_A.8.8 (technical vulnerabilities), A.8.29 (security testing), A.8.30 (outsourced dev)._

## 7. Other controls already in place

| Area | Control | Where |
| --- | --- | --- |
| Transport / headers | Explicit CSP (`default-src 'none'`), `X-Frame-Options: DENY`, HSTS 1y, `X-Content-Type-Options: nosniff`, Referrer-Policy, Permissions-Policy | `src/app.js` (`helmet` + extra header). Admin SPA: `admin-dashboard/vite.config.js` |
| CORS | Explicit allow-list from `ALLOWED_ORIGINS`, never `*` | `src/app.js` |
| Rate limiting | Sliding window 15 min: global 300, `/auth` 20/IP, mutations 60/IP, OTP 5/phone. Optional Upstash Redis REST | `src/middleware/rateLimit.js`, `slidingWindowStore.js` |
| AuthN | Farmer OTP (hashed, 5-min TTL, 5-attempt cap, single-use) + JWT access/refresh (HS256, `iss`, `typ` check) | `src/modules/auth/*` |
| AuthZ | `authGuard` + `requireRole()` / `requireAdmin`; acting user always from the verified JWT, never a client-supplied id | `src/middleware/auth.js`, all modules |
| Row-level security | ENABLE + FORCE on every table; tenant policies keyed off session `app.*` claims, never `USING (true)` | `prisma/migrations/20260912140000_security_rls_audit`, `src/db/rlsContext.js` |
| Access scoping | Farmers see only `isActive` doctors; blocked farmers are read-only; admin-only list/search/block/CRUD | `src/modules/*` |
| Error handling | Central handler; stack traces and 5xx detail suppressed in production; request id returned to caller | `src/middleware/errorHandler.js` |
| Data minimisation | Enquiry / farmer list responses select limited fields | `src/modules/*/*.service.js` |
| Admin lifecycle | `admin-users` module — bcrypt 12; `passwordHash` never serialised; blocks self-delete (403) and demoting/deleting the last `SUPER_ADMIN` (409); `SUPER_ADMIN`-only | `src/modules/admin-users/*` |

## 8. Client credential handling

**Status: implemented.**

- **Admin dashboard** (`admin-dashboard/`): the JWT access + refresh tokens are
  held **in memory only** (`src/auth/tokenStore.js`) — never `localStorage` /
  `sessionStorage` / cookies. A full page reload ends the session. One axios
  instance (`src/lib/api.js`) attaches the Bearer token and refreshes once on a
  `401`, then redirects to `/login`. Route access is gated by `RequireRole`
  against the token's role; **the server re-checks every request** — the client
  guard is UX only.
  - _Deferred:_ an httpOnly, `Secure`, `SameSite` refresh cookie set by
    `POST /auth/admin/login` (survives reload without exposing the token to JS).
    Needs a backend `Set-Cookie` change.
- **Farmer app** (`farmer-app/`): tokens are persisted with **`expo-secure-store`**
  (iOS Keychain / Android Keystore) via a Zustand `persist` adapter
  (`src/store/auth.ts`, key `matsya.farmer.auth`). **Never `AsyncStorage`.**
  `apiFetch` (`src/lib/api.ts`) attaches the Bearer token and refreshes once on a
  `401` via `POST /auth/token/refresh`; a hard `401` clears the store and drops
  the user back to the login stack. The phone number is kept only as long as the
  session and is used solely to attach the profile during onboarding.

_A.5.17 (authentication information), A.8.5 (secure authentication)._

## 9. Broadcast notifications (Stage 12)

**Status: implemented — in-app delivery, no external processor.**

- Delivery is the farmer app polling `GET /notifications/mine`; there is **no
  third-party push provider** and therefore no notification content or device
  identifier leaves the platform. A disabled integration point
  (`src/modules/notifications/notifications.push.js`) documents how FCM (free
  Spark plan) *could* be added later — it is a logged no-op and carries no
  credentials.
- **Audience scoping is server-side.** `GET /notifications/mine` resolves the
  farmer from the verified JWT (`resolveFarmerFromToken`) and filters the feed by
  that farmer's own `state` / `district`; a client cannot request another
  region's or another farmer's feed. `POST /notifications/mine/read` only writes
  read-receipts for notifications already in the caller's feed.
- New data (`Notification.state` / `.district` / `.sentCount`, and the
  `NotificationRead` join) introduces **no new personal data** — `state` /
  `district` are free-text targeting labels, and a read receipt is
  `(notificationId, farmerId, readAt)`.
- Composing and broadcasting is `requireAdmin`; a broadcast cannot be edited once
  `sentAt` is set (409).

_A.8.28, A.5.14 (information transfer), A.8.11 (data masking / minimisation)._

## 10. Privileged secrets stay on the server

**Status: confirmed.**

There is no Supabase `service_role` key in this codebase. The privileged
equivalents (`DATABASE_URL`, `JWT_SECRET`, `MESSAGE_CENTRAL_AUTH_TOKEN`,
`UPSTASH_REDIS_REST_TOKEN`) are read only in `backend/src/config/env.js` and
never imported by `admin-dashboard/` or `farmer-app/`. Client env is limited to
public API URLs (`VITE_API_URL`, `EXPO_PUBLIC_API_URL`).

## 11. PostgreSQL row-level security

**Status: implemented.**

Migration `20260912140000_security_rls_audit` enables **and forces** RLS on
every table. Session claims are `SET LOCAL` inside the Prisma transaction
wrapper (`src/db/prisma.js` + `src/db/rlsContext.js`). CLI seed/scripts run as
role `SERVICE`. Tenant tables (`Farmer`, `Enquiry`, `FarmerIssue`,
`NotificationRead`, `TutorialView`, `AdminUser`, `OtpCode`, `AdminAlertRead`)
do not use `USING (true)`.

## Known gaps / deferred (need a decision or later stage)

1. **File upload routes** — helper ready, endpoints + storage policy pending (§5).
2. **Real SMS provider** for OTP — `otpProvider.js` `sms` branch is a stub.
3. **Log shipping / retention / tamper-evidence** for the audit trail (§4).
4. **CI enforcement** of `npm audit` + `gitleaks` (§6).
5. **httpOnly refresh cookie** for the admin dashboard — tokens are currently
   in-memory only, so a reload logs the user out (§8).
6. **FCM / real push** for notifications — deliberately unwired (§9).
7. **Secrets management** — production expects env vars from the platform
   (e.g. container secrets / vault); no vault integration in code.
8. **Account lockout / brute-force** beyond IP rate-limiting for admin login.
9. **TLS** is terminated at the reverse proxy (`app.set('trust proxy', 1)`); not
   the app's responsibility but must be verified in deployment.
10. **SPA security headers in production** — Vite sets CSP / HSTS / frame-deny
    for `vite` and `vite preview`. CDN or nginx in front of the built admin
    dashboard must repeat those headers (see `admin-dashboard/vite.config.js`).
11. **Multi-instance rate limits** — without `UPSTASH_REDIS_REST_*` the sliding
    window is per process. Set the Upstash pair in production if you run more
    than one backend replica.

_Closed since the Stage 6 baseline: self-service admin management
(`admin-users` module — see §7 table). Closed 2026-09-12: explicit security
headers, sliding-window mutation limits, forced RLS, database audit log for
asset/user/role CUD._
