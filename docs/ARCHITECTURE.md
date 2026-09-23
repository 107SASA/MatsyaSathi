# Matsya Sathi — Architecture

A diagram-in-words of the platform: three client-facing surfaces, one API, one
database, one (not-yet-wired) object store. Everything here reflects code that
exists in this repo today (Stages 1–12).

Last updated: 2026-09-04.

---

## 1. The big picture

```
                        ┌──────────────────────────┐
                        │      Farmer App          │   Expo / React Native
                        │  (Android / iOS, Expo)   │   TypeScript, NativeWind
                        └────────────┬─────────────┘
                                     │  HTTPS/JSON
                                     │  Bearer JWT (FARMER)
                                     │  OTP phone login
                                     │
   ┌──────────────────────────┐      │      ┌──────────────────────────┐
   │     Admin Dashboard      │      │      │   curl / Postman / CI    │
   │   (Vite + React SPA)     │      │      │   (manual + smoke tests) │
   └────────────┬─────────────┘      │      └────────────┬─────────────┘
                │  HTTPS/JSON        │                   │
                │  Bearer JWT        │                   │
                │  (SUPER_ADMIN /    │                   │
                │   SUPPORT_STAFF)   │                   │
                └─────────┬──────────┴───────────────────┘
                          │
                          ▼
        ┌───────────────────────────────────────────────┐
        │                  Backend API                   │
        │   Node.js 20 + Express 4 (ESM) + Prisma 6      │
        │                                               │
        │  app.js: helmet · CORS allow-list · gzip ·    │
        │          request-id · morgan→winston ·        │
        │          audit log · rate limits              │
        │                                               │
        │  modules/  auth  farmers  doctors  categories │
        │            enquiries  tutorials  notifications │
        │            admin-users  reports               │
        └───────────────┬───────────────────┬───────────┘
                        │ Prisma Client     │  (helper ready,
                        │ (parameterised)   │   no route wired)
                        ▼                   ▼
        ┌───────────────────────────┐   ┌────────────────────────┐
        │      PostgreSQL 16        │   │   MinIO / S3 (object)  │
        │  (docker compose: 5432)   │   │  docker compose: 9000  │
        │                           │   │  bucket: matsya-sathi  │
        │  Farmer, Doctor,          │   │  (pond images / doctor │
        │  Category, DoctorCategory,│   │   docs — future)       │
        │  Enquiry, Tutorial,       │   └────────────────────────┘
        │  Notification,            │
        │  NotificationRead,        │
        │  AdminUser, OtpCode       │
        └───────────────────────────┘
```

There is **no message broker, no cache, no push service**. Notifications are
delivered by the farmer app polling the API (see §5). SMS for OTP is a stub
(`OTP_MODE=mock` prints the code to the server console).

---

## 2. The three apps

### 2.1 Backend API — `backend/`

| Aspect | Detail |
| --- | --- |
| Runtime | Node.js ≥ 20, ES modules, Express 4 |
| Data | Prisma 6 → PostgreSQL 16 |
| Port | `4000` (`PORT` in `backend/.env`) |
| Entry | `src/server.js` → `src/app.js` (`createApp()`) |
| Config | `src/config/env.js` — zod-validated env, process exits on a bad value |
| Logs | `winston` rotating file `logs/app-%DATE%.log` + console in dev |

**Module shape.** Every feature under `src/modules/<name>/` is four files:
`<name>.routes.js` (Express router + `validate()` middleware), `<name>.controller.js`
(thin, `asyncHandler`), `<name>.service.js` (Prisma + business rules),
`<name>.validation.js` (zod schemas, all `.strict()`). Routers are mounted in
`src/app.js`.

**Cross-cutting middleware** (in `src/app.js`, in order): `helmet()` →
CORS allow-list → `compression()` → body parsers (1 MB cap) → `requestId` →
`morgan` access log → `auditLog` (one structured line per POST/PUT/PATCH/DELETE) →
`globalLimiter` → `/auth` `authLimiter` → routers → `notFound` → `errorHandler`.

**Shared libs** (`src/lib/`): `validate.js`, `pagination.js`
(`{ items, page, pageSize, total, totalPages }`), `httpError.js`
(`badRequest/unauthorized/forbidden/notFound/conflict`), `asyncHandler.js`,
`slugify.js`, `fileUpload.js` (magic-byte MIME check — no route wired yet).

### 2.2 Admin Dashboard — `admin-dashboard/`

| Aspect | Detail |
| --- | --- |
| Build | Vite 7, dev server on `:3000` (strict — matches backend CORS allow-list) |
| UI | React 18, React Router 7, Tailwind 3, Material Symbols icons |
| API | one axios instance — `src/lib/api.js` (Bearer + refresh-once-on-401) |
| Tokens | access + refresh kept **in memory only** (`src/auth/tokenStore.js`) — a full reload ends the session |
| Design | Material Design 3 tokens in `tailwind.config.js` (`primary #005dac`) |

Pages: Overview, Farmer Management, Doctor Management, Categories, Enquiries,
Learning Management, Notification Center, Reports *(SUPER_ADMIN only)*,
Admin Management *(SUPER_ADMIN only)*. Role-filtered sidebar (`src/nav.js`,
`src/auth/roles.js`); `RequireRole` guards routes. Client-side form validation in
`src/validation/*` mirrors the backend zod schemas field-for-field (the API stays
the source of truth).

### 2.3 Farmer App — `farmer-app/`

| Aspect | Detail |
| --- | --- |
| Framework | Expo SDK 57 (React Native 0.86, React 19), TypeScript |
| Nav | React Navigation v7 (native-stack + bottom-tabs) |
| State | Zustand v5 + `persist` → `expo-secure-store` (tokens **never** in AsyncStorage) |
| Styling | NativeWind v4; `src/theme/tokens.js` is the single source of tokens |
| API base | `src/config.ts` — `EXPO_PUBLIC_API_URL` → Metro host `:4000` → `10.0.2.2`/`localhost` |
| HTTP | `src/lib/api.ts` `apiFetch` — Bearer + refresh-once-on-401 + `"field: msg"` 400 parsing |

Screen flow: Splash → Welcome → Login (phone) → OTP verify → Profile setup 1–2 →
**tabs**: Home · Learning (→ Video detail) · Consult (→ Doctor profile →
WhatsApp preview) · Profile (→ Edit profile). A root-level **Notifications**
screen is reachable from the app-bar bell on every tab.

`RootNavigator` flips from the Auth stack to the App tabs when the store holds a
token **and** a profile with an id (`selectIsAuthenticated`).

---

## 3. Authentication & authorization

```
FARMER                                   ADMIN (SUPER_ADMIN | SUPPORT_STAFF)
──────                                   ──────────────────────────────────
POST /auth/otp/request {phone}           POST /auth/admin/login {email,password}
   → OtpCode row (bcrypt hash, 5-min       → bcrypt compare (cost 12, dummy-hash
     TTL, 5-attempt cap, single use)          compare for unknown accounts)
   → code delivered (mock = console)
POST /auth/otp/verify {phone,code}
   → issueTokenPair()                     → issueTokenPair()

         both return { accessToken (15m), refreshToken (30d), tokenType }
         HS256, iss "matsya-sathi", typ check, claims { sub, role, phone?, farmerId?, email? }

POST /auth/token/refresh {refreshToken}   → new pair (same claims)
```

- `authGuard` (`src/middleware/auth.js`) verifies the Bearer access token and
  attaches `req.user = { id, role, phone?, farmerId?, email? }`.
- `requireRole(...roles)` / `requireAdmin` (= `SUPER_ADMIN` + `SUPPORT_STAFF`)
  gate routes.
- **The acting user is always resolved from the verified JWT**, never from a
  client-supplied id. Farmers are resolved via
  `resolveFarmerFromToken(req.user)` (by `farmerId` claim, else `phone`).
- A not-yet-onboarded farmer gets a pseudonymous `anon-<sha256(phone) prefix>`
  token subject so logs/audit never contain the raw phone number.

Route access summary:

| Caller | Can reach |
| --- | --- |
| Public (no token) | `GET /categories`, `GET /doctors` (+ `/:id`), `GET /tutorials` (+ `/:id`), `GET /health` |
| `FARMER` | `GET/POST/PATCH /farmers/me`, `POST /enquiries`, `GET /notifications/mine`, `POST /notifications/mine/read` |
| `requireAdmin` | farmer/doctor/category/tutorial/enquiry/notification admin CRUD + list, `GET /reports/*` |
| `SUPER_ADMIN` only | `/admin-users/*`, `/reports/*` (enforced in the dashboard nav; reports also `requireAdmin` server-side) |

---

## 4. Data model (Prisma → PostgreSQL)

```
AdminUser                         OtpCode
  id, email(uniq), passwordHash     id, phone, codeHash, expiresAt,
  role(SUPER_ADMIN|SUPPORT_STAFF)   consumedAt?, attempts

Farmer                            Doctor                      Category
  id, name, gender, phone(uniq)     id, name, qualification     id, name(uniq), slug(uniq)
  state, district, village          registrationNumber(uniq)      │        │        │
  species, pondSize,                experienceYears, about?       │        │        │
  stockingDensity, blocked          photoUrl?, languages[]        │        │        │
  createdAt, updatedAt              isActive, rating              │        │        │
    │            │                    │        │                 │        │        │
    │            │                    │        └───────┐   ┌──────┘        │        │
    │            │                    │   DoctorCategory (join)             │        │
    │            │                    │     doctorId + categoryId (PK)      │        │
    │            │                    │                                     │        │
    │            │   Enquiry ─────────┴─────────────────────────────────────┘        │
    │            │     id, farmerId→Farmer, doctorId→Doctor, categoryId→Category      │
    │            │     messagePreview, createdAt                                      │
    │            │                                                                   │
    │            │   Tutorial ───────────────────────────────────────────────────────┘
    │            │     id, title, categoryId→Category, youtubeUrl?, pdfUrl?, views
    │            │
    │            │   Notification                        NotificationRead
    │            │     id, title, body                     notificationId→Notification
    │            │     audience(ALL|FARMERS|DOCTORS)       farmerId→Farmer
    │            │     state?, district?  (geo-target)     readAt
    │            │     sentAt?, sentCount?  (history log)   PK(notificationId, farmerId)
    │            └───────────────────────────────────────────┘
    └── notificationReads: NotificationRead[]
```

Indexes of note: `Farmer(state, district)`, `Farmer(blocked)`,
`Notification(audience)`, `Notification(sentAt)`, `Notification(state, district)`,
`NotificationRead(farmerId)`, `Enquiry(createdAt)`, plus every FK.

Migrations live in `backend/prisma/migrations/`. Seed data (idempotent) in
`backend/prisma/seed.js` — one SUPER_ADMIN and one farmer; prunes the old
bulk demo catalogue on re-run.

---

## 5. Notifications — in-app delivery (Stage 12)

No push service, no cost. The flow:

```
Admin (dashboard)                Backend                         Farmer App
─────────────────                ───────                         ──────────
Compose {title, body,            POST /notifications             (NotificationsProvider)
  audience, state?, district?}      → Notification row              polls on:
Send now  ─────────────────────►   → sentAt = now                    • sign-in
                                   → sentCount = COUNT(farmers        • AppState → "active"
                                       matching audience+geo)         • 60s foreground timer
                                   → dispatchPush()  ── no-op ──►
                                       (DISABLED FCM hook,          GET /notifications/mine
                                        notifications.push.js)        → { items[], unreadCount }
                                                                    bell shows unread badge
                                                                  POST /notifications/mine/read
                                                                    → marks feed read
```

**Feed rule** (`feedWhere()` in `notifications.service.js`): a broadcast is in a
farmer's feed when `sentAt` is set and `>= farmer.createdAt`, `audience ∈
{ALL, FARMERS}`, and (`state` is null or matches the farmer) and (`district` is
null or matches). `NotificationRead` rows are the read receipts; "unread" = a
matching notification with no row for that farmer.

**FCM later:** `backend/src/modules/notifications/notifications.push.js` and the
farmer app's `NotificationsProvider` header both carry a step-by-step,
intentionally-unwired plan for Firebase Cloud Messaging on the free Spark plan.
Do not add FCM credentials until that decision is made — in-app polling stays the
source of truth regardless.

---

## 6. Environments & configuration

| Where | File | Key values |
| --- | --- | --- |
| Backend | `backend/.env` (from `.env.example`) | `PORT=4000`, `DATABASE_URL`, `JWT_SECRET` (≥16 dev / ≥32 prod), `OTP_MODE=mock`, `ALLOWED_ORIGINS`, `S3_ENDPOINT`, `S3_BUCKET`, `MAX_UPLOAD_MB` |
| Admin | `admin-dashboard/.env` (from `.env.example`) | `VITE_API_URL=http://localhost:4000` |
| Farmer app | env vars / `app.json` `expo.extra` | `EXPO_PUBLIC_API_URL` (optional), `EXPO_PUBLIC_SUPPORT_WHATSAPP` / `expo.extra.supportWhatsApp` |
| Infra | `docker-compose.yml` | Postgres `matsya:matsya@…/matsya_sathi`, MinIO `minioadmin:minioadmin` |

Production guard rails (`src/config/env.js`): with `NODE_ENV=production` the
backend refuses to boot on a weak/placeholder `JWT_SECRET` or `OTP_MODE=mock`.

See [`SECURITY.md`](SECURITY.md) for the full security-controls summary and the
list of deliberately-deferred items.
