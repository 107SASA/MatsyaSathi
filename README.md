# Matsya Sathi Platform

A support system connecting fish farmers with aquaculture doctors, tutorials,
enquiry management and broadcast notifications.

Three surfaces, one API, one database:

| Path | What it is | Runs on |
| --- | --- | --- |
| [`backend/`](backend/) | REST API — Node.js 20 + Express + Prisma + PostgreSQL | `http://localhost:4000` |
| [`admin-dashboard/`](admin-dashboard/) | Back-office web console — Vite + React | `http://localhost:3000/admin/` |
| [`website/`](website/) | Public site for matsyasathi.ai — Next.js; also serves the admin build at `/admin` | `http://localhost:3001` |
| [`farmer-app/`](farmer-app/) | Farmer mobile app — Expo / React Native | Expo Go / emulator |
| [`docs/`](docs/) | [Architecture](docs/ARCHITECTURE.md) · [Security controls](docs/SECURITY.md) · SOW · design references |

> **New here?** Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the
> diagram-in-words of how the pieces fit together.

---

## 1. Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| **Node.js** | ≥ 20 | `node -v` |
| **npm** | ≥ 10 | ships with Node |
| **Docker + Docker Compose** | any recent | for PostgreSQL (+ MinIO) |
| **Expo Go** app or an emulator | — | only for the farmer app. Android Studio / Xcode, or the Expo Go app on a physical phone |

No global installs required — each app manages its own dependencies.

---

## 2. Quick start (all three apps)

Run these from the repo root (`matsya-sathi/`). Use **four terminals**.

### Terminal 1 — infrastructure (Postgres + MinIO)

```bash
docker compose up -d
```

Brings up:

| Service | Port | Credentials |
| --- | --- | --- |
| `postgres` (PostgreSQL 16) | `5432` | `matsya` / `matsya`, db `matsya_sathi` |
| `minio` (S3-compatible storage) | `9000` API / `9001` console | `minioadmin` / `minioadmin` |

> MinIO is only needed for future file uploads — the API boots and every current
> feature works without it. Postgres **is** required.

Check it's healthy: `docker compose ps` (postgres should say `healthy`).

### Terminal 2 — backend API

```bash
cd backend
cp .env.example .env          # defaults already point at the docker Postgres
npm install
npm run prisma:migrate        # create the schema (first run) / apply migrations
npm run seed                  # test admins + demo data (idempotent)
npm run dev                   # → http://localhost:4000  (auto-reloads)
```

Smoke test: `curl -s localhost:4000/health` → `{"status":"ok",...}`.

### Terminal 3 — admin dashboard

```bash
cd admin-dashboard
cp .env.example .env          # VITE_API_URL=http://localhost:4000
npm install
npm run dev                   # → http://localhost:3000/admin/
```

Open <http://localhost:3000/admin/>, log in with a seeded admin (see §4).

### Terminal 4 — farmer app

```bash
cd farmer-app
npm install
npx expo start               # press "a" for Android, "i" for iOS, or scan the QR with Expo Go
```

The app auto-targets `http://<your-LAN-IP>:4000` so Expo Go on a phone reaches
your laptop. Overrides:

```bash
# Android emulator / iOS simulator usually work with no config.
# Physical device on a different network, or a hosted API:
EXPO_PUBLIC_API_URL=http://192.168.1.50:4000 npx expo start
```

---

## 3. What `docker compose up` does and doesn't do

`docker-compose.yml` provides **infrastructure only** — Postgres and MinIO. The
three apps run on your host (Node / Vite / Expo) so you get fast reloads and can
attach a debugger. There is no `backend` container to build.

Stop everything: `docker compose down` (add `-v` to also wipe the database
volume and start fresh).

---

## 4. Test logins & test data

`npm run seed` (in `backend/`) is **idempotent** and safe to re-run. It keeps
**one admin** and **one farmer**; catalogue data (doctors, tutorials, etc.) is
left for you to add in the dashboard.

### Admin dashboard login

| Role | Email | Password | Sees |
| --- | --- | --- | --- |
| `SUPER_ADMIN` | `admin@matsyasathi.test` | `Admin@12345` | everything, incl. **Reports** + **Admin Management** |

Create extra staff from **Admin Management** if you need a `SUPPORT_STAFF` login.

> Local dev only. In production, admins are provisioned with
> `cd backend && npm run create-admin -- <email> '<password>' SUPER_ADMIN`.

### Farmer app — OTP login

`OTP_MODE=mock` (the default): **no SMS is sent** — the 6-digit code is printed
to the **backend terminal** (Terminal 2), boxed like this:

```
  ┌─ OTP (mock) ────────────────────────────────
  │  phone: +919000000001
  │  code:  042719
  │  ttl:   5 minutes
  └─────────────────────────────────────────────
```

Any phone number works. One farmer is pre-onboarded (skips profile-setup):

| Phone | Name | State / District | Status |
| --- | --- | --- | --- |
| `+919000000001` | Rajesh Kumar | Andhra Pradesh / Bhimavaram | active |

Use a **new** number (e.g. `+919123456789`) to walk through the full
registration / profile-setup flow.

---

## 5. How to test each piece

### 5.1 Backend API (curl / Postman)

```bash
# health
curl -s localhost:4000/health

# public catalogue (no token)
curl -s "localhost:4000/categories?pageSize=100"
curl -s "localhost:4000/doctors?q=shrimp"
curl -s "localhost:4000/tutorials"

# ---- farmer OTP login ----
curl -sX POST localhost:4000/auth/otp/request \
  -H 'content-type: application/json' -d '{"phone":"+919000000001"}'
# read the code from the backend console, then:
curl -sX POST localhost:4000/auth/otp/verify \
  -H 'content-type: application/json' -d '{"phone":"+919000000001","code":"<CODE>"}'
# → { accessToken, refreshToken, registered:true, farmer:{...} }

FARMER=<accessToken from above>
curl -s localhost:4000/farmers/me           -H "authorization: Bearer $FARMER"
curl -s localhost:4000/notifications/mine    -H "authorization: Bearer $FARMER"
# → items[] + unreadCount ; Rajesh (AP) sees the "Andhra Pradesh: Vibrio Advisory"

# ---- admin login ----
curl -sX POST localhost:4000/auth/admin/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@matsyasathi.test","password":"Admin@12345"}'

ADMIN=<accessToken from above>
curl -s "localhost:4000/farmers?blocked=true" -H "authorization: Bearer $ADMIN"
curl -s  localhost:4000/reports/overview      -H "authorization: Bearer $ADMIN"

# compose a geo-targeted broadcast and watch sentCount come back
curl -sX POST localhost:4000/notifications -H "authorization: Bearer $ADMIN" \
  -H 'content-type: application/json' \
  -d '{"title":"Test alert","body":"Hello Nellore","audience":"FARMERS","state":"Andhra Pradesh","district":"Nellore","send":true}'
```

Expected negatives:

| Request | Result |
| --- | --- |
| any protected route with no / bad token | `401` |
| `FARMER` token on `GET /farmers` (admin list) | `403` |
| `SUPPORT_STAFF` token on `GET /admin-users` | `403` |
| blocked farmer (`+919000000003`) on `POST /enquiries` | `403` |
| unknown field in a body (e.g. `{"blocked":true}` on `POST /farmers/me`) | `400` (schemas are `.strict()`) |
| `POST /notifications` with `district` but no `state` | `400` |

Browse the DB directly: `cd backend && npm run prisma:studio` →
<http://localhost:5555>.

Run the full security scan (npm audit + secret scan):

```bash
npm run security:scan      # from the repo root
```

### 5.2 Admin dashboard (browser)

1. **Auth guard** — visit <http://localhost:3000/admin/doctors> logged out → you land on `/admin/login`.
2. **Login** as `admin@matsyasathi.test` → **Overview** with the full sidebar (metric tiles + trend chart).
3. **Lists** — open each section; tables load, pagination + the filter bar re-query.
4. **Create / validate** — *Doctors → Add New Doctor* → submit empty (inline errors match the backend) → submit a duplicate `registrationNumber` (409 shows inline) → a valid submit closes the modal and the row appears.
5. **Confirm dialogs** — block a farmer / deactivate a doctor / delete a tutorial each prompt first. Deleting a category that doctors use shows the 409 inside the dialog.
6. **Notifications** — *Notification Center → Compose*: set a title/body, leave state & district blank → **Send** → the row shows in history with a recipient count. Compose again with `State = Andhra Pradesh` → the recipient count is smaller. Send a draft from the history list.
7. **Role gating** — from **Admin Management**, invite a `SUPPORT_STAFF` user, then log in as them: the sidebar omits **Reports** and **Admin Management**; visiting `/reports` or `/admin-users` shows "Not authorised".
8. **Session** — a full page reload logs you out (tokens are in memory by design).

### 5.3 Farmer app (Expo Go / emulator)

1. **Onboarding** — launch → Splash → Welcome → **Login** with a *new* number → enter the OTP from the backend console → **Profile setup 1** (name/gender/state/district/village) → **Profile setup 2** (species/pond size/stocking density) → you land on **Home**.
2. **Returning user** — sign out (Profile tab), log in with `+919000000001` → straight to **Home** (no profile setup).
3. **Home** — greeting + (static) weather card + latest tutorials + available experts; tap through to a Video detail and a Doctor profile.
4. **Learning** — search + category chips filter the tutorial list; open a video (YouTube / PDF opens in the in-app browser).
5. **Consult → WhatsApp enquiry** — Consult → pick a doctor → **Enquire on WhatsApp** → the preview screen. Tapping "Open WhatsApp" logs a `POST /enquiries` first (visible in the admin **Enquiries** page), then opens the `wa.me` deep link. If WhatsApp isn't installed you get the in-screen fallback card (save-the-number / copy buttons).
6. **Notifications** — the app-bar **bell** shows a red unread badge. Log in as `+919000000001` (Andhra Pradesh) → you should see the *"Andhra Pradesh: Vibrio Advisory"* broadcast; log in as `+919000000002` (West Bengal) → you should **not**. From the admin dashboard, send a new broadcast to `audience = FARMERS`, then background/foreground the app (or wait ~60s) → the badge count goes up. Open the bell → the list shows it and the badge clears.
7. **Edit profile** — Profile → Edit → change your village → save → the change persists after a reload.

Type-check / bundle checks:

```bash
cd farmer-app
npx tsc --noEmit
npx expo export --platform android    # bundles clean
```

---

## 6. Common commands

| From | Command | Does |
| --- | --- | --- |
| root | `docker compose up -d` / `down` / `down -v` | infra up / down / down + wipe DB |
| `backend/` | `npm run dev` | API with auto-reload |
| `backend/` | `npm run prisma:migrate` | apply / create migrations (dev) |
| `backend/` | `npm run prisma:deploy` | apply migrations (CI / prod) |
| `backend/` | `npm run seed` | (re)seed 1 admin + 1 farmer; prune old demo rows |
| `backend/` | `npm run prisma:studio` | DB browser on `:5555` |
| `backend/` | `npm run create-admin -- <email> '<pw>' SUPER_ADMIN` | provision an admin |
| `admin-dashboard/` | `npm run dev` / `npm run build` | dev server / production build |
| `farmer-app/` | `npx expo start` | Metro bundler + dev menu |
| root | `npm run security:scan` | `npm audit` (high) + gitleaks secret scan |

---

## 7. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Backend exits with "Invalid or missing environment variables" | `cp backend/.env.example backend/.env`; check the printed list |
| `P1001: Can't reach database server at localhost:5432` | `docker compose up -d`; wait for `docker compose ps` to show postgres `healthy` |
| Prisma "migrate found failed migrations" / schema drift | fresh DB: `docker compose down -v && docker compose up -d`, then `npm run prisma:migrate` |
| Admin dashboard: CORS error in the console | dashboard must be on `:3000` (it's `strictPort`); backend `ALLOWED_ORIGINS` must include `http://localhost:3000` |
| Admin dashboard: login works then everything is 401 after refresh | expected — tokens are in memory; log in again |
| Farmer app can't reach the API from a physical phone | phone and laptop on the same Wi-Fi; use `EXPO_PUBLIC_API_URL=http://<laptop-LAN-IP>:4000 npx expo start`; check the laptop firewall allows port 4000 |
| Farmer app: no OTP arrives | it never does in `mock` mode — read the code from the **backend** terminal |
| Notifications don't show in the app | they only appear if `sentAt >= your farmer account's createdAt`, the audience is `ALL`/`FARMERS`, and any `state`/`district` on the broadcast matches your profile |
| `npx expo start` fails on `babel-preset-expo` | run `npm install` inside `farmer-app/` (it's a direct devDependency that npm nests) |

---

## 8. Project status

Stages 1–12 complete: infra, auth, farmers/doctors/categories/enquiries/tutorials
modules, security hardening, admin dashboard (all sections), farmer app (all
screens), WhatsApp enquiry flow, and admin-composed notifications with
state/district targeting + in-app delivery.

Deliberately **not** built (need a business decision — see
[`docs/SECURITY.md`](docs/SECURITY.md) §"Known gaps"): real SMS provider for OTP,
file-upload routes, FCM push notifications, CI enforcement, log shipping.
