# Matsya Sathi website (matsyasathi.ai)

Next.js app that serves:

| URL | What |
| --- | --- |
| `/`, `/about`, `/services`, `/products`, … (13 pages) | The approved Aqua Doctor Solutions design, unchanged |
| `/admin`, `/admin/*` | The admin dashboard (built from `../admin-dashboard`) |
| `/api/visits` | Footer visitor counter (Upstash Redis) |

Old `*.html` URLs (e.g. `/privacy-policy.html`, `/delete-account.html` given to the Play Console) 308-redirect to the clean URLs.

## How the design is kept identical

`scripts/import-design.mjs` copies `../Website-design/aqua-doctor-website` in verbatim:
`css/`, `js/`, `images/` → `public/`, and each page's `<body>` → `content/pages/<slug>.html`
(title/description → `content/pages.json`). The only edits are page links (`about.html` → `/about`).
`src/app/[[...slug]]` renders that markup as-is: same `<head>`, same `<body data-page>`, no wrapper
elements, and `public/js/site.js` runs exactly as in the static site. Links are plain `<a>` tags (full page loads).

**Changing content:** the design folder is local-only (git-ignored) and is not needed to build or deploy.
Edit `content/pages/*.html` and `public/` here directly. If you have the design folder locally and change it
there instead (`python build.py`), run `npm run import-design` to copy it in. That overwrites direct edits here.

## Commands

```bash
npm install
npm run dev            # http://localhost:3001  (website only; admin dev is Vite: http://localhost:3000/admin/)
npm run build          # builds ../admin-dashboard into public/admin, then the website
npm start              # http://localhost:3001
npm run sync-admin     # rebuild + copy the admin only
```

## Production checklist

- `admin-dashboard/.env.production`: `VITE_API_URL=https://api.matsyasathi.ai` (baked into the admin build; `sync-admin` warns if it is localhost).
- Backend `ALLOWED_ORIGINS` must include `https://matsyasathi.ai` (and `https://www.matsyasathi.ai` if used).
- Optional website env: `VISITS_API_URL=https://api.matsyasathi.ai` + `VISITS_API_KEY` (= backend `SITE_VISITS_KEY`) for the visitor counter, stored in Postgres via the backend's `/site-visits` (hidden without them), `SITE_NOINDEX=true` to keep search engines out (the design preview was noindex).
- The backend stays on its own host. The WhatsApp webhook (`https://api.matsyasathi.ai/webhooks/whatsapp`) is unaffected by the admin moving to `/admin`.
