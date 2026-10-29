# Matsya Sathi — Test & Audit Report (2026-10-21, updated 2026-10-29)

Scope: backend API + PostgreSQL, admin dashboard, public website, farmer app (API level).
Everything ran locally against an **isolated, throwaway database** with **synthetic data only**.
No production system was contacted and no real farmer record was read or modified.
Sections 1–4b are the original audit (findings before any fix). The fixes and the CSV
import/export feature that followed are in 4c and 4d, and the code they touched is listed in section 5.

## 1. Isolation (verified before any test ran)

| Control | How |
|---|---|
| Separate DB server | Docker `matsya-test-pg` on **:55432**, **tmpfs** storage (nothing persists); dev DB (:5432) untouched |
| No leakage from `backend/.env` | Runner sets **every** env var explicitly: OTP `mock`, WhatsApp `mock`, AI `off`, S3 + SMS point to a dead local port, blank secrets |
| Real RLS | App connects as `matsya_app` (**not superuser, no BYPASSRLS, not table owner**), so row-level security is actually enforced. Local dev uses a superuser and never exercised RLS |
| Hard guard | `assertIsolated()` refuses to run unless host/port/db name, modes and role all match the sandbox |
| Synthetic data | Phones `+9160…/+9161…/+9164…/+9166…`, names `Synthetic …`; logs written to the OS temp dir |

## 2. Results

| Suite | Pass | Fail | Known gap | Notes |
|---|---|---|---|---|
| 1. Auth & authorization (`test/suites/auth.test.js`) | 27 | 4 | 2 | OTP, admin login, JWT tampering, RBAC sweep, IDOR/BOLA, DB-level RLS |
| 2. API integration (`api.test.js`) | 23 | 4 | – | validation, errors, DB side effects |
| 3. DB integrity (`db-integrity.test.js`) | 14–15 | 5–6 | 1 | roster protection, constraints, importer, concurrency, seed safety (the OTP race test is intermittent) |
| 4a. E2E API journeys + farmer-app contract (`e2e-workflows.test.js`) | 2 | 2 | – | both failures are the rating bug (F4c) |
| 4b. Browser E2E — admin dashboard (Playwright) | 8 | 0 | – | login, farmer search/block, page smoke, staff UI gating, logout |
| 4c. Browser E2E — website (Playwright) | 18 | 0 | – | 13 pages, links, redirects, headers, visitor counter |
| 5. Security runtime (`security.test.js`) | 14 | 4 | 1 | headers, CORS, rate limits, injection, webhooks, leakage |
| Existing suites (10 files) | 62 | 2 | – | the 2 failures occur only once RLS is enforced |
| **Total** | **168** | **22** | **4** | known gap = `todo` test documenting a design gap |

**Blocked / not covered:**
- Farmer **mobile UI** automation: no device or emulator tooling (Detox/Maestro). Its workflows are covered through its exact API calls instead.
- `/geo/*`: calls third-party APIs, so excluded.
- File uploads: S3 deliberately unreachable.
- Live WhatsApp / SMS / AI: mock mode only.
- The built `/admin` bundle on the website: only fetched, not executed, because it is compiled against the production API.

## 3. Findings (most severe first)

| # | Sev | Finding | Evidence | Recommended fix |
|---|---|---|---|---|
| F1 | **Critical** | **Real farmer PII committed to git**: `backend/Farmer_Database_Cleaned.csv` (names + mobile numbers, 6,319 rows) is tracked since `c525b79`, and the repo has a GitHub remote | `security-scan.mjs` | Remove from the repo and **purge history** (`git filter-repo`); confirm the GitHub repo is private and check who has access; keep rosters outside git; assess under the DPDP Act |
| F2 | **High** | **Broken function-level authorization**: admin module permissions are enforced only in the UI. An "inbox-only" support-staff account can list, read and block farmers, is authorized to delete them, and can edit doctors, tutorials, notifications and enquiries; `/reports/enquiries-trend` lacks `requirePermission('reports')` | auth suite (3 tests) | Add `requirePermission('<module>')` to the farmers, doctors, categories, tutorials, notifications, enquiries and all reports routes |
| F3 | **High** | **RLS claims lost on concurrent queries**: `src/db/prisma.js` sets `store.nested = true` on the request-wide store, so queries in `Promise.all` skip the RLS transaction and run as ANON. Admin list totals come back 0, `/reports/overview` is wrong, and the inbox list is empty | auth, API and existing inbox tests | Track "inside RLS transaction" per async scope (e.g. `als.run({...store, nested: true}, …)` inside `runRlsTransaction`) instead of mutating the shared store |
| F4 | **High** | **Farmer-originated cross-tenant writes fail under RLS**: (a) `AuditLog` and (b) `AdminAlert` inserts are rejected (`INSERT … RETURNING` also needs a SELECT policy), so the audit trail and admin alerts are silently lost; (c) rating a consultation returns **500** after saving, and the doctor average is not updated; (d) moving a push token between farmers on a shared phone returns **500** | API, E2E, server logs | Run these side effects as `SERVICE` (`runWithRlsContext`), or write audit/alert rows with `createMany` (no RETURNING) |
| — | **Action** | F3/F4 are **likely live in production**: prod (DigitalOcean managed PG) uses a non-superuser owner role, and `FORCE RLS` binds owners. Local dev uses a superuser, which is why they went unnoticed | – | Confirm on prod: `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;` (both `f` ⇒ affected) |
| F5 | **High** | **`prisma/seed.js` is unsafe for real data**: no production guard; it **resets an existing SUPER_ADMIN password** to the default `Admin@12345` (and prints it), and deletes farmers with the legacy demo numbers. `prisma migrate dev/reset` auto-run it | integrity suite (2 tests) | Refuse when `NODE_ENV=production`; never update `passwordHash` in the upsert |
| F6 | **High** | Existing `npm test` loads `backend/.env`, which has **`WHATSAPP_MODE=live`, `WHATSAPP_AI_MODE=live`**, real S3 keys and the dev DB. Running it can message real numbers, spend AI credits and touch dev data | config audit | Use `npm run test:isolated` (added); consider failing `npm test` when not isolated |
| F7 | Medium | **Phone not canonicalised**: `+91XXXXXXXXXX`, `91XXXXXXXXXX` and `XXXXXXXXXX` become **3 separate Farmer accounts** for one person (roster pre-fill misses), and the per-number OTP limit multiplies (**15 SMS / 15 min** instead of 5) | integrity + security tests | Normalise to `+91` E.164 in the zod `phone` transform |
| F8 | Medium | **Race → 500**: 10 parallel onboardings give 1×201 + 9×500 (unique violation not mapped to 409); parallel first tutorial views give 7×500. Data stays correct | integrity suite | Map Prisma `P2002` → 409 in `errorHandler`; upsert the view row |
| F9 | Medium | **Sessions**: farmer refresh never re-checks the DB (blocked or deleted farmers keep 30-day sessions); refresh tokens are not rotated or revocable | 2 known-gap tests | Check `blocked`/existence on farmer refresh; add a refresh-token family/jti store |
| F10 | Medium | **Dependencies**: backend `proxy-addr` **critical** (IP spoofing, which rate limiting relies on), `compression` high (DoS), `morgan` (log injection), `moment`; admin dashboard 8 high (build tooling); farmer app 1 critical (`shell-quote`) + 24 high (Expo/Metro tooling); `xlsx` high, no fix (dev-only) | `npm audit` | `npm audit fix` / upgrade express, compression, morgan; Expo SDK upgrade |
| F11 | Medium | **PII in logs**: admin and inbox searches put phone numbers in the access log via `?q=`; the importer prints numbers and names (`--dry-run`, skipped rows) | security test, importer test | Log the route without the query string (or mask digits); mask importer output |
| F12 | Low | Disallowed CORS origin returns **500**; a `%00` path id returns **500** | security suite | Return 403 from the CORS callback; reject NUL bytes in id params |
| F13 | Low | Parallel OTP requests can leave several live codes (non-atomic `updateMany` + `create`); verify only checks the newest code, so impact is low | intermittent test | Wrap in one transaction |
| F14 | Info | `trust proxy = 1` is correct behind exactly one proxy; a directly exposed API would trust a spoofed `X-Forwarded-For` (bypass shown), and two hops (CDN + nginx) would put all users on one IP | known-gap test | Verify the hop count in prod |
| F15 | Info | Backend `.env` has `VISITS_API_KEY` but the backend reads `SITE_VISITS_KEY`, so `/site-visits` is disabled in that env | config audit | Rename the key |

**Verified OK:**
- Farmer↔farmer isolation (IDOR/BOLA) at both API and DB level; mass-assignment blocked by strict schemas.
- JWT `alg=none`, forged, swapped and expired tokens rejected; deleted admins lose access immediately.
- OTP never returned in responses, single-use, 5-attempt cap, per-phone limits.
- Webhook HMAC fails closed; no stacks in production error responses; no JWTs, hashes or auth headers in logs.
- No secrets in git history or shipped bundles; admin tokens never in web storage.
- Preloaded roster byte-identical after mixed traffic; importer idempotent; FK/unique/Restrict/SetNull behave as designed; atomic counters; no lost writes.

## 4. Performance (k6, 90% farmer-app / 10% admin traffic, synthetic 5k farmers · 6k roster · 30k enquiries)

Backend run in production logging mode on a 12-thread Ryzen 5 7535HS laptop (k6 and Postgres in Docker on the same host). Each VU has its own client IP, so 0 × 429.

| Profile | VUs | req/s | p50 | p95 | p99 | errors | Node CPU avg/max | RSS max | DB conns (active max) | PG CPU max |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 10 | 7.7 | 13 ms | 39 ms | 115 ms | 0% | 10 / 105% | 117 MB | 13 (1) | 28% |
| load | 50 | 34 | 14 ms | 27 ms | 38 ms | 0% | 34 / 112% | 128 MB | 13 (2) | 28% |
| load | 100 | 68 | 16 ms | 34 ms | 52 ms | 0% | 68 / 128% | 156 MB | 13 (3) | 51% |
| stress | 500 | **144** | **860 ms** | **2.27 s** | **3.76 s** | 0% | 144 / 215% | 273 MB | 13 (3), 13 idle-in-tx | 86% |
| stress, pool 40 | 500 | 148 | 836 ms | 2.15 s | 3.52 s | 0% | 145 / 221% | 273 MB | 40 (3), 40 idle-in-tx | 108% |

Healthy through 100 concurrent users. At 500 nothing fails, but latency breaches the SLO (p95 < 500 ms).
The slowest endpoints under stress are the writes (`POST /enquiries`, tutorial view: p95 ≈ 4.6 s); reads by farmers sit around p95 ≈ 1.2–2.5 s.

**Bottlenecks:**
1. **Single Node process is CPU-bound** at about 145–150 req/s. Tripling the pool (13 → 40) changed nothing; Postgres had ≤ 3 queries running while all pooled connections sat *idle in transaction* waiting on Node.
2. **Every Prisma call is its own interactive RLS transaction** (`BEGIN` + `set_config` + query + `COMMIT`, about 4 round trips). Profiled requests use 1–4 such transactions. → Use one RLS transaction per request (or batched claims), and run several instances (PM2 cluster / replicas). With one instance per core, the ~150 req/s ceiling should scale with cores (≈ 500 active app users per instance at this traffic mix).
3. **Heaviest SQL:** unfiltered `COUNT(*)` on `Enquiry` (11–13 ms each, 2–3 per admin enquiry-list / overview request). Cache report counts or use estimates.
4. **Sequential scans that grow linearly:** farmer / roster `contains` search (6.9 ms at 5k rows → about 140 ms at 100k) and admin lists ordered by `Farmer.createdAt` / `FarmerContact.createdAt`, which have **no index**. → `pg_trgm` GIN indexes on `Farmer(name, village, phone)` and `FarmerContact(name, phone)`; b-tree on `Farmer(createdAt)` and `FarmerContact(createdAt)`; composite `Enquiry(farmerId, createdAt)` and `Enquiry(status, createdAt)`.
5. **No N+1 queries found** (statement counts identical at page size 5 vs 50 on 15 endpoints).
6. Event-loop delay spikes of about 0.4–0.5 s show up as per-second maxima even at baseline; they are not sustained. Worth re-checking with a profiler.

## 4b. Capacity of the current production config (re-test 2026-10-28)

Production was **not** load-tested. Its shape was replicated locally:
- **App server:** backend pinned to **1 CPU core**, matching the 1 vCPU / 2 GB droplet.
- **Database:** **Postgres 18 container with 1 CPU, 1 GB RAM, `max_connections = 25`**, matching DO's 1 GB managed cluster.
- **Prisma pool:** **3**, the default on a 1-vCPU machine.

User model: 90% farmer app / 10% admin, one screen every few seconds (about 0.75 req/s per active user); a request taking over 30 s counts as failed.

| Active users | Pool 3 (as deployed): req/s · p95 · failed | Pool 10: req/s · p95 · failed |
|---|---|---|
| 50 | 39 · 63 ms · 0% | 40 · 44 ms · 0% |
| 100 | 80 · 95 ms · 0% | 80 · 91 ms · 0% |
| 150 | 109 · 201 ms · **0.9%** | 114 · 340 ms · 0% |
| 200 | 144 · 428 ms · 0% | 78 · **5.1 s** · 0% |
| 300 | 46 · **11 s · 27%** | 52 · 8.2 s · 0% |
| 400 | 76 · 12.6 s · 7% | 82 · 9.2 s · 0% |
| 800 | 126 · 12.7 s · 0.6% | 84 · 18.5 s · **22%** |
| 1,000 | 76 · 13 s · **99.6%** | 118 · 12.7 s · 0% |
| **6,000 (surge)** | **100% failed** (connection refused / timeouts, event-loop delay 8 s, RSS 680 MB) | – |

- **Comfortable capacity ≈ 150 simultaneously *active* users** (p95 < 500 ms). Edge at about 200. **Breaks at about 300**: farmers get errors (pool 3) or 8–12 s waits (pool 10).
- **Cause:** the single vCPU saturates at about 115–145 req/s. With pool 3 the DB pool times out first (4,636 "Timed out fetching a new connection" + 4,039 "Unable to start a transaction" errors → 500s). A bigger pool only converts errors into waiting. Postgres itself was never the limit.
- **6,000 simultaneously active users is about 30× beyond this setup.** (At 6,000 the laptop's Docker networking also gave out, so that run's exact failure mode is approximate; the conclusion is not.)
- **Likely optimistic:** a laptop Ryzen core is faster than a shared DO vCPU, there is no droplet↔DB network latency here, and nothing else (nginx, website) shares the CPU.
- **Rate limits (not exercised here):** each simulated user had its own IP. Real Jio/Airtel users sit behind carrier NAT, so the 300 req / 15 min per-IP global limit will block legitimate farmers well before CPU runs out.

## 4c. Fixes applied (2026-10-28) — uncommitted, deploy via staging first

Verified after the fixes: backend **164 pass / 2 fail** (both are items deliberately skipped below), browser E2E **26/26**, and the production-shaped capacity test.

| Finding | Fix | Behaviour for current users |
|---|---|---|
| F2 admin permissions | `requirePermission` on farmers, doctors, categories, tutorials, notifications, enquiries, uploads and reports routes, mapped to the dashboard pages that call them | Unchanged in the UI (tests prove default-permission and dashboard-only staff keep every call); only API calls outside a staff member's modules now get 403 |
| F3 RLS claims lost | Single model calls run as a batch transaction `[set_config claims, query]`; the "nested" flag is scoped per async context | Correct totals, reports and inbox under RLS; **faster**: 0% errors up to 1,000 users vs 27% at 300 before |
| F4 cross-tenant writes | Audit log, admin alerts, doctor-rating recompute and push-token release run as SERVICE | Rating no longer errors; alerts and audit rows recorded |
| F5 seed | Refuses `NODE_ENV=production` (override `SEED_ALLOW_PRODUCTION=1`); keeps existing admin passwords (override `SEED_RESET_ADMIN_PASSWORD=1`) | Not part of the running app |
| F7 (partial) | OTP rate-limit key = last 10 digits | Legit users unaffected (the app always sends +91); stored numbers untouched |
| F8 | Unhandled P2002 → 409; duplicate parallel tutorial view counted once | Errors become clean messages |
| F10 | `npm audit fix` (in-range only): backend (proxy-addr, compression, body-parser, multer, morgan, moment), website **Next 16.4.0 → 16.4.3**, admin-dashboard tooling | All three build; website + admin show 0 vulnerabilities |
| F11 | Access log records the path without the query string | – |
| F12 | Disallowed CORS origin → 403; NUL byte in URL → 400 | – |
| **New** | Category delete in use → 409 again on **PostgreSQL 18** (it reports RESTRICT as `23001`, which Prisma doesn't map) | Was a 500 in prod |
| F1 | CSV untracked (`git rm --cached`) + `.gitignore` | File kept on disk; **history purge + force-push left to the owner** |

**Deliberately skipped (risk to a live app outweighs the benefit):**
- F7 storing canonical phone numbers: could split existing accounts if any were saved without +91.
- F9 session revocation / blocking on refresh: would change what blocked farmers see in the app.
- F13 OTP race: low impact.
- `zod` v4 (major upgrade) and the farmer-app Expo / RN upgrade (needs a new store release; the advisories are in build tooling).
- F6: `npm test` script unchanged; use `npm run test:isolated`.

## 4d. Farmer CSV import / export + remaining fixes (2026-10-29) — uncommitted

**Feature (Farmer Management page)**
- **Import CSV:** for any admin with the Farmers module. Columns `Name, Mobile Number`, with a downloadable sample. Two steps: Preview (writes nothing, lists skipped rows with reasons, never echoes phone numbers), then confirm.
  - Add-only: new numbers become pre-registered contacts; existing roster rows and registered farmers are never modified; numbers of already-registered farmers are marked converted; re-importing the same file adds nothing.
  - CSV only (the `xlsx` parser has unfixed advisories); 2 MB / 20,000-row limit; audited.
  - Endpoint: `POST /farmers/contacts/import`. Uses the same parsing and phone rules as `scripts/import-farmer-contacts.js` (now shared in `src/lib/rosterCsv.js`).
- **Export CSV:** Super Admin only, since it is every farmer's personal data. Exports the current tab (registered farmers or pre-registered roster) via `GET /farmers/export?type=farmers|contacts`. Spreadsheet-formula injection is neutralised; audited.

**Remaining fixes**
- Deleted farmers can no longer refresh sessions. Blocked farmers and not-yet-onboarded logins are unchanged.
- Parallel OTP requests can no longer leave several live codes (per-number lock).
- The CLI importer masks phone numbers and names in its output.

**Result:** backend **171 pass / 1 fail** (the deliberately skipped phone-storage normalisation) / 3 known gaps; browser E2E **27/27**.

## 5. Files changed

**Application code (the fixes in 4c and 4d; this is what gets deployed)**
- `backend/src/app.js`: CORS 403, NUL-byte guard, access log without query string
- `backend/src/db/prisma.js`, `backend/src/db/rlsContext.js`: batch RLS transactions, per-scope "nested" flag
- `backend/src/lib/auditLog.js`, `backend/src/modules/admin-alerts/admin-alerts.service.js`: written as SERVICE
- `backend/src/middleware/errorHandler.js` (P2002 → 409), `backend/src/middleware/rateLimit.js` (OTP key per handset)
- `backend/src/modules/auth/auth.service.js`: deleted-farmer refresh refused, atomic OTP issue
- `backend/src/modules/{farmers,enquiries,doctors,categories,tutorials,notifications,uploads,reports}/*.routes.js`: permission gates
- `backend/src/modules/enquiries/enquiries.service.js` (rating as SERVICE), `backend/src/modules/farmers/farmers.service.js` (push-token release), `backend/src/modules/tutorials/tutorials.service.js` (view race), `backend/src/modules/categories/categories.service.js` (PG 18 restrict)
- **New:** `backend/src/lib/rosterCsv.js`, `backend/src/modules/farmers/farmers.roster.js`, plus import/export in `farmers.routes.js`, `farmers.controller.js`, `farmers.validation.js`
- `backend/scripts/import-farmer-contacts.js` (shared rules, masked output), `backend/prisma/seed.js` (production guard)
- `admin-dashboard/src/pages/FarmersPage.jsx`, **new** `admin-dashboard/src/components/RosterImportModal.jsx`
- Lockfiles: `backend`, `website` (Next 16.4.3), `admin-dashboard`
- `backend/.gitignore` + untracked `backend/Farmer_Database_Cleaned.csv`
- No database migration is needed.

**Test and load tooling: removed from the project on 2026-10-29.** That covers `backend/test/` (including the original 10 test files, which are also in git history), `backend/loadtest/`, `backend/scripts/test-isolated.mjs`, `e2e/` and `scripts/security-scan.mjs`. It was archived, with the npm scripts that ran it, at:
`Matsya-Sathi-Platform/matsya-sathi-test-tooling-2026-10-29.zip` (outside the repo).

## 6. Rerun

The commands below need the archived tooling restored into `matsya-sathi/` first (unzip the archive there and re-add the npm scripts `test:isolated`, `loadtest`, `loadtest:queries`, `loadtest:explain`).

```bash
# backend: all suites (existing + new) in the sandbox; --reset for a fresh DB
cd backend && npm run test:isolated -- --reset
npm run test:isolated -- --only suites/auth        # one suite

# browser E2E (starts isolated backend :4100, admin :3000, website :3001)
cd e2e && npm install && npx playwright install chromium-headless-shell && npx playwright test

# static security
node scripts/security-scan.mjs

# performance (Docker: grafana/k6); results in <dir>/results.md
cd backend && npm run loadtest -- --out <dir> [--profiles baseline,load50,load100,stress500] [--pool 40]
npm run loadtest:queries -- --tokens <dir>
npm run loadtest:explain -- --out <dir>

docker stop matsya-test-pg      # discard the sandbox (tmpfs)
```

## 7. Manual testing checklist

- [ ] On prod, check `rolsuper` / `rolbypassrls` for the API's DB role (decides F3/F4 urgency).
- [ ] Confirm the GitHub repo is private and audit collaborators (F1).
- [ ] Real Android device on staging: OTP by real SMS → onboarding → enquiry opens WhatsApp → push notification arrives → delete account → re-register.
- [ ] Shared phone: farmer A logs out, farmer B logs in on the same device → no error, B gets pushes (F4d).
- [ ] Rate a consultation in the app → no error, and the doctor's rating changes (F4c).
- [ ] Log in as limited support staff → try the `/farmers` API directly (F2).
- [ ] Admin dashboard: farmer/enquiry totals and pagination match the DB; Reports numbers sensible (F3).
- [ ] Block a farmer → the app becomes read-only within one access-token lifetime (15 min) (F9).
- [ ] Staging uploads: farmer photo, doctor photo, tutorial PDF, prescription.
- [ ] `curl -I` the prod API and website for headers; request with a foreign `Origin` → no CORS grant.
- [ ] Website on mobile: privacy-policy and delete-account pages, Play Console links, visitor counter.
