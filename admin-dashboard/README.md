# Matsya Sathi — Admin Dashboard

Vite + React + Tailwind. The back-office console for the Matsya Sathi platform.

## Stack

| | |
| --- | --- |
| Build | Vite 7 (`npm run dev` on **:3000**, matches backend CORS allow-list) |
| UI | React 18, React Router 7, Tailwind 3 |
| API | one axios instance — [`src/lib/api.js`](src/lib/api.js) |

Design system: Material Design 3 tokens (from `docs/design-reference/admin/*.html`) live in
[`tailwind.config.js`](tailwind.config.js) — `primary #005dac`, MD3 `surface*` / `on-surface*` /
`outline*` scales, and `xs…xl` / `sidebar-width` spacing. Icons are
[Material Symbols Outlined](https://fonts.google.com/icons) loaded in `index.html`; use the
`<Icon name="…" />` wrapper. These tokens are local to the admin dashboard (the farmer app keeps
its own brand palette).

## Run it

```bash
# 1. Backend (separate terminal) — from matsya-sathi/backend
npm install
npm run prisma:migrate      # if you haven't already
npm run seed                # 1 admin + 1 farmer (prunes old bulk demo rows)
npm run dev                 # http://localhost:4000

# 2. Admin dashboard — from matsya-sathi/admin-dashboard
cp .env.example .env        # VITE_API_URL=http://localhost:4000
npm install
npm run dev                 # http://localhost:3000/admin/
```

## Test credentials (local dev only — from `backend/prisma/seed.js`)

| Role | Email | Password |
| --- | --- | --- |
| `SUPER_ADMIN` | `admin@matsyasathi.test` | `Admin@12345` |

`npm run seed` is idempotent: one admin + one farmer (`+919000000001`). Add doctors, categories,
tutorials, and notifications yourself. Invite extra staff from **Admin Management**.

## Sections

| Route | Page | Backend | Notes |
| --- | --- | --- | --- |
| `/` | Overview | `GET /reports/overview`, `/reports/enquiries-trend`, `GET /farmers` | metric bento + trend chart + quick actions + recent farmers |
| `/farmers` | Farmer Management | `GET /farmers`, `GET /farmers/:id`, `PATCH /farmers/:id/block` | search / filter / view drawer / **block–unblock** (confirm). No create — farmers self-onboard in the app. |
| `/doctors` | Doctor Management | `GET/POST /doctors`, `PATCH /doctors/:id`, `…/deactivate`, `…/activate` | create/edit modal, **deactivate** (confirm), `?status=all` shows inactive doctors |
| `/categories` | Categories | `GET/POST /categories`, `PATCH/DELETE /categories/:id` | card grid, create/edit modal, **delete** (confirm; 409 when still referenced) |
| `/enquiries` | Enquiries | `GET /enquiries` | read-only log, filter by doctor / category / date range, detail drawer |
| `/tutorials` | Learning Management | `GET/POST /tutorials`, `PATCH/DELETE /tutorials/:id` | Videos / PDFs tabs, create/edit modal, **delete** (confirm) |
| `/notifications` | Notification Center | `GET/POST /notifications`, `POST /notifications/:id/send`, `DELETE …` | compose + broadcast history, send draft, **delete** (confirm) |
| `/reports` | Reports & Analytics | `GET /reports/{overview,enquiries-by-category,farmers-trend,top-doctors}` | **SUPER_ADMIN only**; charts + CSV export |
| `/admin-users` | Admin Management | `GET/POST /admin-users`, `PATCH/DELETE /admin-users/:id` | **SUPER_ADMIN only**; invite / edit role / **delete** (confirm; self & last-super-admin blocked) |

Form validation mirrors the backend zod schemas — see [`src/validation/`](src/validation/). Lists
use [`src/hooks/useList.js`](src/hooks/useList.js) (refetch-on-success, no optimistic updates);
writes use [`src/hooks/useMutation.js`](src/hooks/useMutation.js), which maps the backend's 400
field string onto inline errors.

## Manual test walkthrough

1. **Unauthenticated guard** — visit `http://localhost:3000/admin/doctors`; you land on `/admin/login`.
2. **Login** as `admin@matsyasathi.test`; you land on **Overview** with the full sidebar.
3. **Lists** — open each section: the table / grid loads, pagination and the filter bar re-query.
4. **Create / validate** — Doctors → *Add New Doctor* → submit empty: inline errors match the
   backend. Submit a duplicate `registrationNumber`: the 409 shows inline. A valid submit closes
   the modal and the row appears.
5. **Confirm dialogs** — Block a farmer / deactivate a doctor / delete a tutorial each prompt
   first. Deleting a category that doctors use shows the 409 message inside the dialog.
6. **Loading / empty** — throttle the network for skeleton rows; filter to no matches for the
   empty state.
7. **Role gating** — invite a `SUPPORT_STAFF` user from **Admin Management**, then sign in as
   them: the sidebar omits **Reports** and **Admin Management**; visiting `/admin-users` or
   `/reports` shows "Not authorised".

## Auth / token design

Unchanged from Stage 7: JWT access + refresh tokens live **in memory only**
([`src/auth/tokenStore.js`](src/auth/tokenStore.js)). A full page reload ends the session — the
production fix is an httpOnly refresh cookie set by `POST /auth/admin/login`.
