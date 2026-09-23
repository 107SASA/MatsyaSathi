# Matsya Sathi — Backend

Node.js + Express (ESM) API server.

## Setup

```bash
cp .env.example .env   # then fill in real values
npm install
npm run dev            # node --watch
npm start              # production
```

Config is read once from `process.env` in [`src/config/env.js`](src/config/env.js)
and validated with zod on boot. Missing/invalid vars print a clear list and the
process exits.

## What's wired

| Concern | Where |
| --- | --- |
| Security headers | `helmet()` in `src/app.js` |
| CORS | `cors` locked to `ALLOWED_ORIGINS` (no `*`) |
| Rate limiting | `globalLimiter` (all routes) + `authLimiter` (`/auth`, per IP) + `otpRequestLimiter` (per phone) in `src/middleware/rateLimit.js` |
| Auth | OTP (mock) + JWT access/refresh, `authGuard` / `requireRole()` in `src/middleware/auth.js` |
| Compression | `compression()` |
| Request logging | `morgan` → `winston` rotating file (`logs/app-%DATE%.log`), tagged with a per-request id |
| Audit trail | `auditLog` — one structured line per state-changing request (`requestId`, `userId` from JWT only, `role`, `status`); `src/middleware/requestContext.js` |
| Input validation | zod on every route (`body`/`query`/`params`), all schemas `.strict()` (unknown fields → 400) |
| Uploads | `src/lib/fileUpload.js` — magic-byte MIME check + size cap + randomised keys (no route wired yet) |
| Error handling | `errorHandler` — no stack traces in production; returns `requestId` |
| Health check | `GET /health` |

See [`../docs/SECURITY.md`](../docs/SECURITY.md) for the full security-controls summary.

## Auth (`/auth`)

| Route | Purpose |
| --- | --- |
| `POST /auth/otp/request` `{ phone }` | Issue a 6-digit code. `OTP_MODE=mock` logs it to the server console; `OTP_MODE=sms` hands off to the (not-yet-wired) provider in `src/modules/auth/otpProvider.js`. Codes are bcrypt-hashed, 5-minute expiry, max 5 requests / 15 min per phone. |
| `POST /auth/otp/verify` `{ phone, code }` | On success returns `{ accessToken, refreshToken, ... }` with the `FARMER` role. Codes are single-use; max 5 verify attempts. |
| `POST /auth/admin/login` `{ email, password }` | bcrypt (12 rounds) check against `AdminUser`; token carries `SUPER_ADMIN` or `SUPPORT_STAFF`. |
| `POST /auth/token/refresh` `{ refreshToken }` | Swap a valid refresh token for a fresh pair. |
| `GET /auth/me` | Protected test route — any authenticated caller. |
| `GET /auth/admin/ping` | Protected test route — admin roles only (`requireRole`). |

Access tokens are short-lived (`JWT_ACCESS_EXPIRES_IN`, default 15m), refresh
tokens long-lived (`JWT_REFRESH_EXPIRES_IN`, default 30d); both HS256-signed with
`JWT_SECRET` and carry `{ sub, role, typ }`.

Create a local admin for testing:

```bash
npm run create-admin -- admin@example.com 'a-strong-password' SUPER_ADMIN
```

### Quick manual test

```bash
curl -sX POST localhost:4000/auth/otp/request -H 'content-type: application/json' -d '{"phone":"+919876543210"}'
# read the code from the server console, then:
curl -sX POST localhost:4000/auth/otp/verify  -H 'content-type: application/json' -d '{"phone":"+919876543210","code":"<CODE>"}'
curl -s localhost:4000/auth/me -H "authorization: Bearer <accessToken>"
curl -s localhost:4000/auth/me            # -> 401
```

## Resource routes

Every route validates its body / query / params with zod. Admin routes require
`authGuard` + an admin role (`SUPER_ADMIN` or `SUPPORT_STAFF`); farmer routes
require the `FARMER` role. The acting user is always read from the verified JWT —
a client-supplied `farmerId` / user id in a body is ignored.

### Farmers (`/farmers`)

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /farmers/me` | farmer | Own profile (404 until onboarded). |
| `POST /farmers/me` | farmer | Onboard: create own profile. `phone` comes from the token, never the body. |
| `PATCH /farmers/me` | farmer | Update own profile. Blocked accounts are read-only (403). |
| `GET /farmers?q=&state=&district=&blocked=&page=&pageSize=` | admin | List / search (name, phone, village). |
| `GET /farmers/:id` | admin | One farmer + enquiry count. |
| `PATCH /farmers/:id/block` `{ blocked }` | admin | Block / unblock. |

### Doctors (`/doctors`)

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /doctors?q=&category=&page=&pageSize=` | public | List `isActive=true` doctors. `category` = id or slug. |
| `GET /doctors/:id` | public | One active doctor (inactive → 404). |
| `POST /doctors` | admin | Create; `categoryIds[]` attaches categories. |
| `PATCH /doctors/:id` | admin | Update; passing `categoryIds[]` replaces the set. |
| `PATCH /doctors/:id/deactivate` / `PATCH /doctors/:id/activate` | admin | Toggle farmer visibility. |

### Categories (`/categories`)

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /categories?q=&page=&pageSize=` | public | List / search. |
| `GET /categories/:id` | public | One category. |
| `POST /categories` `{ name, slug? }` | admin | Create (`slug` auto-derived from `name`). |
| `PATCH /categories/:id` | admin | Update. |
| `DELETE /categories/:id` | admin | Delete (409 while referenced). |

### Enquiries (`/enquiries`)

| Route | Access | Purpose |
| --- | --- | --- |
| `POST /enquiries` `{ doctorId, categoryId, messagePreview? }` | farmer | Log entry when a farmer taps “Enquire on WhatsApp”. `farmerId` is taken from the token. Doctor must be active and listed under the category. |
| `GET /enquiries?doctorId=&farmerId=&categoryId=&from=&to=&page=&pageSize=` | admin | List / filter by doctor, farmer, category, date range. |

### Tutorials (`/tutorials`)

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /tutorials?q=&category=&page=&pageSize=` | public | Search by title keyword + category (id or slug). |
| `GET /tutorials/:id` | public | One tutorial. |
| `POST /tutorials` `{ title, categoryId, youtubeUrl?, pdfUrl?, resources? }` | admin | Create a single video/PDF or a course (`resources` array). |
| `PATCH /tutorials/:id` | admin | Update. |
| `DELETE /tutorials/:id` | admin | Delete. |

List endpoints return `{ items, page, pageSize, total, totalPages }`.

Remaining module folders under `src/modules/` (notifications, reports,
admin-users) are still placeholders.

## Database (Prisma)

Schema lives in [`prisma/schema.prisma`](prisma/schema.prisma) (PostgreSQL). Start
the database with `docker compose up -d postgres` from the repo `matsya-sathi/`
folder, then:

```bash
npm run prisma:migrate     # prisma migrate dev — apply/create migrations
npm run prisma:generate    # regenerate the client after a schema change
npm run prisma:studio      # browse tables at http://localhost:5555
npm run prisma:deploy      # prisma migrate deploy — for CI / production
```

Models: `Farmer`, `Doctor`, `Category`, `DoctorCategory` (join), `Enquiry`,
`Tutorial`, `Notification`, `AdminUser`. No seed data yet.
