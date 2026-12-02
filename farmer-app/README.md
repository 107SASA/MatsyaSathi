# Matsya Sathi — Farmer App

Expo (React Native) + TypeScript app for fish farmers. "Immersive Ocean" visual
language from `docs/design-reference/mobile-app/*.html`, wired to the Stage 4/5
backend.

## Run it

```bash
cd farmer-app
npm install
npx expo start          # press a / i, or scan with Expo Go
```

### Point it at the backend

The app auto-targets `http://<metro-host>:4000` so Expo Go on a phone reaches the
laptop over LAN. Override for other setups:

```bash
EXPO_PUBLIC_API_URL=https://api.example.com npx expo start   # staging/prod
# Android emulator falls back to 10.0.2.2:4000, iOS sim to localhost:4000
```

Start the backend first (`cd ../backend && npm run dev`, OTP prints to its
console in mock mode).

**WhatsApp enquiry number** — set `expo.extra.supportWhatsApp` in `app.json`
(E.164 digits, no `+`, e.g. `919812345678`) to the official Matsya Sathi line, or
override per build with `EXPO_PUBLIC_SUPPORT_WHATSAPP`. It ships as
`918334932233` — the WhatsApp Cloud API line the backend's AI agent answers (and
admins see in the dashboard WhatsApp inbox). The app side is just a
`whatsapp://` / `wa.me` deep link.

## Screen flow

Splash → Welcome → Login (phone) → OTP verify → Profile setup 1 (personal) →
Profile setup 2 (farm) → **tabs**: Home · Learning → Video detail · Consult →
Doctor profile → WhatsApp preview · Profile → Edit profile.

`RootNavigator` swaps the Auth stack for the App tabs once the store holds a
token **and** a profile with an id (`selectIsAuthenticated`).

## Backend wiring (`src/api/*`, `src/lib/api.ts`)

| Screen | Endpoint |
| --- | --- |
| Login | `POST /auth/otp/request` |
| OTP verify | `POST /auth/otp/verify` → tokens; `GET /farmers/me` if `registered` |
| Profile setup 2 | `POST /farmers/me` |
| Edit profile | `PATCH /farmers/me` |
| Home / Learning | `GET /tutorials`, `GET /categories` |
| Home / Consult | `GET /doctors`, `GET /categories` |
| Video detail | `GET /tutorials/:id` (YouTube/PDF open in `expo-web-browser`) |
| Doctor profile | `GET /doctors/:id` |
| WhatsApp preview | `POST /enquiries` (logs it), then `Linking.openURL('whatsapp://send?phone=…&text=…')` with a URL-encoded message (doctor name + category + farmer name/location/species). If `openURL` rejects (WhatsApp not installed) → in-screen fallback card: the number to save, copy-number / copy-message buttons, "open wa.me in browser". |

`apiFetch` attaches the Bearer token, refreshes once on 401 via
`POST /auth/token/refresh`, and parses the backend's `"field: msg; …"` 400s into
per-field form errors (`ApiError.fieldErrors`).

## Design system

`src/theme/tokens.js` is the single source of truth (consumed by both
`tailwind.config.js` and typed `src/theme`). MD3 light palette from the mock-ups'
`tailwind.config` (primary `#006876`); every screen renders on `ocean.gradient`
(`expo-linear-gradient`, **not** the mock-ups' WebGL shader) with white-on-glass
text. Plus Jakarta Sans headings / Manrope body.

Shared UI in `src/components/`: `Screen` (`OceanBackground` + safe area + keyboard),
`GlassCard`/`GlassRow`, `Button` (primary/glass/container/whatsapp/outline),
`Field`, `OtpInput` (6-box, auto-advance, paste), `SegmentedControl`, `ChipRow`,
`AppBar`, `Avatar`, `states` (Loading/Error/Empty).

## Not web

No WebGL/canvas, no raw HTML/CSS, no `setTimeout` fake logic — `TextInput`,
`FlatList`, `ScrollView`, real fetch calls. The OTP resend timer
(`useCountdown`) and form validation states are reproduced natively.

## Verified

`tsc --noEmit`, `expo-doctor` (21/21), `expo export` (bundles clean). Not yet run
on a device/simulator in this environment.

## iOS release (App Store)

The app is the same code on iOS and Android; `app.json` already has the iOS
bundle id (`in.matsyasathi.farmer`), photo-library permission text, no camera /
microphone permissions (not used), HTTPS-only networking (`NSAllowsLocalNetworking`
keeps local dev on a simulator working), and `ITSAppUsesNonExemptEncryption: false`
so no export-compliance question per upload. iPhone only (`supportsTablet: false`),
so App Store Connect needs iPhone screenshots only.

Needs an **Apple Developer Program** membership (organisation or individual).

```bash
cd farmer-app
npm install
npx eas-cli login                                   # the Expo account that owns matsyasathis-team
npx eas-cli build -p ios --profile production       # asks for your Apple ID once; EAS creates the
                                                    # certificate, provisioning profile and the
                                                    # push-notification (APNs) key for you — say yes
npx eas-cli submit -p ios --latest                  # uploads to App Store Connect / TestFlight; creates
                                                    # the App Store app record on first run
```

Then in **App Store Connect**:

1. **TestFlight** — install on a real iPhone and check: OTP login, profile setup,
   profile photo upload, a push notification from the admin dashboard, and the
   WhatsApp enquiry (with and without WhatsApp installed).
2. **App information** — category *Business* or *Productivity*, privacy policy URL
   `https://matsyasathi.ai/privacy-policy`.
3. **App Privacy** — data collected: name, phone number, coarse location (state /
   district / village typed by the user), photos (profile picture, optional);
   all linked to the user, used for app functionality, not for tracking.
4. **Screenshots** — 6.9" iPhone (1320 × 2868) at minimum.
5. **App Review information** — a demo login. Set `REVIEW_LOGIN_PHONE` and
   `REVIEW_LOGIN_OTP` in the droplet's `backend/.env`, run `npm run review-account`
   in `backend/`, restart the backend, and give the reviewer that phone number
   and fixed OTP (the same account Google Play review uses).
6. Submit for review (usually 1–3 days).

Later releases: bump `expo.version` in `app.json` for a user-visible version,
then the same `build` + `submit` commands (`autoIncrement` raises the build number).
