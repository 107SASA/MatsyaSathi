# Matsya Sathi — API reference

Base URL `http://localhost:4000`. Errors are always `{ error: { message, requestId } }`;
list responses are `{ items, page, pageSize, total, totalPages }`. `requireAdmin` = `SUPER_ADMIN`
+ `SUPPORT_STAFF`.

## Auth — `/auth`
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/auth/otp/request` | — | farmer OTP request |
| POST | `/auth/otp/verify` | — | farmer OTP verify → token pair. `registered` says whether a Farmer row exists; when it does not, `prefillName` carries the name from the imported roster (`FarmerContact`) so onboarding can pre-fill it, or `null`. |
| POST | `/auth/admin/login` | — | `{ email, password }` → `{ accessToken, refreshToken, admin }` |
| POST | `/auth/token/refresh` | — | `{ refreshToken }` → new pair |
| GET | `/auth/me` | any token | `{ user: { id, role, email? } }` |

## Farmers — `/farmers`
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET/POST/PATCH | `/farmers/me` | FARMER | self-service profile |
| DELETE | `/farmers/me` | FARMER | in-app account deletion (Play policy): removes the profile + cascaded activity, WhatsApp threads, broadcast records, pre-registered roster row, OTP codes and photo. 204 |
| GET | `/farmers` | admin | `q, state, district, blocked, page, pageSize` |
| GET | `/farmers/directory` | admin (`farmers`) | one list for the Farmers page: every Farmer plus roster rows not signed up yet. `q, state, blocked, registration (registered\|pending), page, pageSize`; each item has `kind: farmer\|contact`; envelope adds `registeredCount, pendingCount`. `state`/`blocked` apply to farmers only |
| POST | `/farmers/contacts/import` | admin (`farmers`) | multipart `file` (CSV) + `dryRun` (`true` = preview, default) + `source?`. Columns: `Name`, `Mobile Number` required; `Gender, State, District, Village, Species, Pond Size, Stocking Density` optional — a row with all seven valid becomes a full Farmer profile, otherwise a roster entry. Add-only. → `{ toCreate, toCreateFull, toCreateBasic, upgraded, alreadyInList, incomplete, incompleteRows, skipped, skippedRows, created }` |
| GET | `/farmers/export` | SUPER_ADMIN | CSV; `type = all\|farmers\|contacts` (`all` = same people as `/farmers/directory`) |
| GET | `/farmers/:id` | admin | includes `_count.enquiries` |
| PATCH | `/farmers/:id/block` | admin | `{ blocked: boolean }` |
| DELETE | `/farmers/:id` | admin | 204; permanently deletes the profile and linked activity |

## Doctors — `/doctors`
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/doctors` | public | `q, category, status?, page, pageSize`. `status` = `active` (default) \| `inactive` \| `all` — admin-only knob; public callers omit it and get active doctors only. |
| GET | `/doctors/:id` | public | active doctors only |
| POST | `/doctors` | admin | `name, qualification, registrationNumber, experienceYears, about?, photoUrl?, languages?, categoryIds?` |
| PATCH | `/doctors/:id` | admin | partial; `categoryIds` replaces the set |
| PATCH | `/doctors/:id/{activate,deactivate}` | admin | toggle `isActive` |
| DELETE | `/doctors/:id` | admin | 204; permanently deletes the profile, specializations, enquiries, and ratings |

## Uploads — `/uploads`
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/uploads/doctor-photo` | admin | `multipart/form-data`, field `file` (jpeg/png/webp, ≤`MAX_UPLOAD_MB`). Returns `{ url }` — use it as `photoUrl` in `POST/PATCH /doctors`. |
| POST | `/uploads/farmer-photo` | farmer | same as above; returns `{ url }` for `photoUrl` in `PATCH /farmers/me`. |

## Categories — `/categories`
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/categories` | public | `q, page, pageSize`; each item carries `doctorCount` + `tutorialCount` |
| GET | `/categories/:id` | public | |
| POST | `/categories` | admin | `{ name, slug? }` (slug auto-derived) |
| PATCH | `/categories/:id` | admin | partial |
| DELETE | `/categories/:id` | admin | 409 while referenced by doctors/tutorials/enquiries |

## Enquiries — `/enquiries`
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/enquiries` | FARMER | log a WhatsApp enquiry (farmer from JWT) |
| GET | `/enquiries` | admin | `doctorId, farmerId, categoryId, from, to, page, pageSize`; items include farmer/doctor/category |

## Tutorials — `/tutorials`
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/tutorials` | public | `q, category, page, pageSize` |
| GET | `/tutorials/:id` | public | |
| POST | `/tutorials` | admin | `{ title, categoryId, youtubeUrl?, pdfUrl?, resources?: [{ title?, youtubeUrl?, pdfUrl? }] }` — at least one URL or `resources` item |
| PATCH | `/tutorials/:id` | admin | partial |
| DELETE | `/tutorials/:id` | admin | |

## Notifications — `/notifications` *(Stage 8; farmer feed + geo-targeting — Stage 12)*
Admin routes `requireAdmin`; `/mine*` routes are `FARMER`-only.

**Delivery is in-app only** — the farmer app polls `GET /notifications/mine` on foreground
and shows an unread badge. A disabled FCM (free Spark plan) hook lives in
`notifications.push.js` for later. No external push dependency, no cost.

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/notifications` | admin | `q, audience (ALL\|FARMERS\|DOCTORS — filter only), status (sent\|draft), page, pageSize`; items carry `state, district, sentCount` |
| POST | `/notifications` | admin | `{ title, body, audience?: "FARMERS", state?, district?, send? }` — farmers only (all, or segmented by state/district). `send` (default `true`) stamps `sentAt` + snapshots `sentCount`; `district` requires `state` |
| PATCH | `/notifications/:id` | admin | edit a draft (`state`/`district` accept `null` to clear); 409 once sent |
| POST | `/notifications/:id/send` | admin | broadcast a draft; 409 once sent |
| DELETE | `/notifications/:id` | admin | 204 |
| GET | `/notifications/mine` | FARMER | `page, pageSize` → `{ items:[{ id,title,body,audience,state,district,sentAt,createdAt,readAt }], page, pageSize, total, totalPages, unreadCount }`. Feed = broadcast, not older than the account, audience `ALL`/`FARMERS`, matching the farmer's state/district when geo-targeted. |
| POST | `/notifications/mine/read` | FARMER | `{ ids?: string[] }` — omit `ids` to mark the whole feed read → `{ unreadCount }` |

## Admin users — `/admin-users` *(new — Stage 8)*
All routes `requireRole(SUPER_ADMIN)`. Responses never include `passwordHash`.
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/admin-users` | `q, role, page, pageSize` |
| POST | `/admin-users` | `{ email, password (≥12), role? }`; 409 on duplicate email |
| PATCH | `/admin-users/:id` | `{ role?, password? }`; 409 when demoting the last super admin |
| DELETE | `/admin-users/:id` | 403 for self, 409 for the last super admin, else 204 |

## Reports — `/reports` *(new — Stage 8)*
All routes `requireAdmin`.
| Method | Path | Returns |
| --- | --- | --- |
| GET | `/reports/overview` | `{ farmers:{total,blocked,newLast30d}, doctors:{total,active}, categories:{total}, enquiries:{total,last30d}, tutorials:{total}, notifications:{sent} }` |
| GET | `/reports/enquiries-by-category` | `from?, to?` → `[{ categoryId, name, slug, count }]` |
| GET | `/reports/enquiries-trend` | `days? (default 30)` → `[{ date:'YYYY-MM-DD', count }]` |
| GET | `/reports/farmers-trend` | `months? (default 6)` → `[{ month:'YYYY-MM', count }]` |
| GET | `/reports/top-doctors` | `limit? (default 10)` → `[{ id, name, qualification, rating, isActive, enquiryCount, categories:[name] }]` |

## WhatsApp inbox — `/inbox`
All routes need an admin with the `inbox` module. Farmers write to the Matsya Sathi WhatsApp Cloud API number; Meta posts to `POST /webhooks/whatsapp` (signature-checked). Conversation `status`: `BOT` (AI replies) → `HANDOFF_REQUESTED` / `HUMAN` (AI off) → `RESOLVED`. The dashboard shows only Unresolved / Resolved.
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/inbox/conversations` | `status? (UNRESOLVED\|RESOLVED\|BOT\|HANDOFF_REQUESTED\|HUMAN), assignee? (me\|unassigned\|<adminId>), q?, page, pageSize` |
| GET | `/inbox/conversations/:id` | conversation + `enquiries` (linked app enquiries, latest 5) |
| GET | `/inbox/conversations/:id/messages` | `before?, limit?` cursor page, oldest first. Each message has `media: { type: IMAGE\|VIDEO\|AUDIO\|DOCUMENT\|STICKER, mime, fileName, size, state: pending\|ready\|failed } \| null` |
| POST | `/inbox/conversations/:id/messages` | `{ body }` text reply (template outside the 24h window). Sets status `HUMAN` |
| POST | `/inbox/conversations/:id/attachments` | multipart `file` + optional `caption` (≤1024). Photo JPG/PNG ≤5 MB, video MP4 ≤16 MB, audio ≤16 MB, documents (PDF/Office/TXT) ≤25 MB, type checked from bytes. 400 outside the 24h window |
| GET | `/inbox/messages/:messageId/media` | streams the stored file (private bucket). Non-media types are forced to download |
| POST | `/inbox/conversations/:id/take-over` | AI stops; claims the thread if unassigned |
| POST | `/inbox/conversations/:id/assign` | `{ adminId \| null }`; assigning sets `HUMAN` (AI stops) |
| POST | `/inbox/conversations/:id/resolve` | status `RESOLVED`; a new farmer message reopens it (to `HUMAN` if assigned, else `BOT`) |
| POST | `/inbox/conversations/:id/read` | read receipt for the calling admin |
| GET | `/inbox/agents` | admins who can be assigned |

**AI agent** (`WHATSAPP_AI_MODE=live`): provider via `WHATSAPP_AI_PROVIDER` (`groq` \| `anthropic` \| `openai_compatible`) + `WHATSAPP_AI_API_KEY` (+ optional `WHATSAPP_AI_MODEL`, `WHATSAPP_AI_BASE_URL`). Farmer attachments always hand off to a human; if the model fails for good (bad key, no credits) the farmer gets a fallback "we received your message" reply and admins are alerted.

**Local testing**: `npm run wa:webhook -- tunnel` points Meta's webhook for our number at a running cloudflared quick tunnel; `npm run wa:webhook -- reset` sends it back to the production URL.

## WhatsApp broadcasts — `/whatsapp-broadcasts`
All routes need an admin with the `broadcasts` module (not a staff default). Sends a Meta-**approved** template to many farmers; Meta allows nothing else outside the 24h window. Setup and Meta rules: `docs/WHATSAPP_BROADCAST.md`.
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/whatsapp-broadcasts/account` | `{ mode, businessAccountConfigured, marketingGapHours, phoneNumber: { displayPhoneNumber, verifiedName, qualityRating, messagingLimitTier, dailyLimit } \| null, error }` |
| GET | `/whatsapp-broadcasts/templates` | `refresh?=true` bypasses the 60s cache. Items: `{ name, language, status, category, body, header, footer, buttons, slots[], supported, rejectedReason }` |
| POST | `/whatsapp-broadcasts/templates` | submit for review: `{ name, language, category: MARKETING\|UTILITY, body, bodyExamples[], headerText?, headerExample?, footer?, quickReplies[≤3] }`. Positional `{{1}}..{{n}}` only |
| DELETE | `/whatsapp-broadcasts/templates/:name` | 409 while a broadcast using it is sending/paused |
| POST | `/whatsapp-broadcasts/audience-preview` | `{ audience: ALL\|SEGMENT\|SELECTED\|IMPORTED, state?, district?, farmerIds?, includeContacts? (ALL only), contactSource? (IMPORTED only), templateCategory? }` → `{ matched, farmers, contacts, optedOut, recentlyMessaged, invalidPhone, eligible }` |
| GET | `/whatsapp-broadcasts/contacts` | pre-registered picker (unregistered `FarmerContact`): `q?, source?, page, pageSize` (`optedOut` flag). `SELECTED` audiences take `farmerIds` and/or `contactIds` |
| GET | `/whatsapp-broadcasts/contact-sources` | unregistered imported contacts: `{ total, items: [{ source, count }] }` |
| GET | `/whatsapp-broadcasts/farmers` | picker: `q?, state?, district?, page, pageSize` (non-blocked; `optedOut` flag) |
| POST | `/whatsapp-broadcasts/test` | `{ templateName, templateLanguage, variables, phone }` sends one message |
| GET | `/whatsapp-broadcasts` | `status?, page, pageSize`; each has `stats { total, queued, sent, delivered, read, failed, skipped }` |
| POST | `/whatsapp-broadcasts` | `{ name, templateName, templateLanguage, variables, audience, state?, district?, farmerIds? }`. `variables`: `{ "body.1": { source: text\|farmer_name\|farmer_district\|farmer_state\|farmer_village, value } }` (`value` = text, or fallback for farmer fields); `header.media` takes an https link. Response adds `invalidPhone` |
| GET | `/whatsapp-broadcasts/:id` | one broadcast + stats |
| GET | `/whatsapp-broadcasts/:id/recipients` | `status? (queued\|sent\|delivered\|read\|failed\|skipped)`, paginated, with `error` reason |
| POST | `/whatsapp-broadcasts/:id/cancel` | queued recipients → SKIPPED |
| POST | `/whatsapp-broadcasts/:id/resume` | PAUSED → SENDING (template must still be APPROVED) |

Sending runs in the `whatsapp.broadcast_dispatch` job: 40 recipients per job, then it re-enqueues itself so inbox/AI jobs are not starved. It **pauses** (admin alert) on expired token, billing/account problems, or a template Meta paused/disabled. Delivery receipts arrive through the normal webhook (matched on `wamid`). Farmers replying `STOP` / "Stop promotions" (or Meta error 131050) get `Farmer.whatsappOptOutAt` and are excluded; `START` re-subscribes. Imported contacts (`FarmerContact` rows never registered) are reachable via `IMPORTED` or `ALL` + `includeContacts`; they have their own opt-out. A broadcast is rejected (400) if it would queue more people than are left of Meta's daily limit (`whatsapp_business_manager_messaging_limit`; preview returns `dailyLimit` / `dailyRemaining`). `batchSize` (+ `templateName` in preview) sends to the next N people who have not received that template yet, so a large list goes out over several days. The job still paces at the limit as a safety net. MARKETING broadcasts skip numbers that got one within `WHATSAPP_BROADCAST_MIN_GAP_HOURS` (default 24).

## Website visitor counter — `/site-visits`
Server-to-server only: the Next.js website (`website/src/app/api/visits/route.ts`) calls it with header `X-Site-Key` = `SITE_VISITS_KEY`. Wrong/missing key, or `SITE_VISITS_KEY` unset → `404`. Mounted before the per-IP rate limiters (all calls come from the website's IP). Stored in `SiteCounter` (RLS: SERVICE/admin only).
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/site-visits` | `{ total }` |
| POST | `/site-visits` | adds one visit → `{ total }` |
