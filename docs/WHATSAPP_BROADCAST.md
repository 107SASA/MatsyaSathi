# WhatsApp Broadcast: setup and Meta rules

Admin dashboard → **WhatsApp Broadcast** sends one message to all farmers, a state/district, or hand-picked
farmers on WhatsApp. Replies land in the normal WhatsApp Inbox (AI agent first, then humans).

## Why it works this way

WhatsApp does not allow a business to message people freely. Meta's rules:

| Rule | What it means for us | How the feature handles it |
| --- | --- | --- |
| **24-hour window**: free-form text is only allowed within 24h of the farmer's last message to us | A broadcast reaches farmers who have not written recently, so plain text is not allowed | Broadcasts can only use a **message template** |
| **Templates must be approved** by Meta before use | Every broadcast message is written once, submitted, and reviewed (minutes, at most about 24h) | *Templates* tab submits templates and shows the review status; only `APPROVED` ones can be picked |
| **Opt-in**: people must have agreed to get WhatsApp messages from the business | Farmers who registered in the app with their number. See "Opt-in" below | Only registered, non-blocked farmers are ever messaged; imported contacts who never registered are not |
| **Easy opt-out** | Farmers must be able to stop messages | `STOP` / "Stop promotions" replies mark the farmer opted out; `START` undoes it. Meta's own error 131050 also opts them out |
| **Quality rating** (green/yellow/red): blocks and "report spam" lower it | Low quality → lower limits, paused templates, and eventually a restricted number | Rating is shown at the top of the page; warnings appear when it is yellow/red |
| **Messaging limit**: unique farmers we can *start* conversations with per 24h (250 for new numbers, then 1K, 10K, 100K, unlimited as quality and volume grow and the business is verified) | A broadcast bigger than the limit partly fails | The limit is shown, and the composer warns when the audience is bigger |
| **Per-user marketing limit**: Meta silently caps how many marketing messages a person gets from all businesses | Some marketing messages are "not delivered" (error 131049) | Shown as a failed reason; we also send at most one marketing broadcast per farmer per 24h (`WHATSAPP_BROADCAST_MIN_GAP_HOURS`) |
| **Billing**: Meta charges per delivered template message; Marketing costs more than Utility | Broadcasts cost money | The confirm dialog says so; check current India rates on Meta's pricing page |

**Marketing vs Utility.** Utility is for information tied to something the farmer uses or asked for (a disease
alert for their district, an advisory update, a change in our service). Offers, events, camps and general tips are
Marketing. Meta re-categorises a "Utility" template it considers promotional, so pick honestly.

## One-time setup (production)

1. **Business verification** in Meta Business Manager (raises the messaging limit and display-name trust).
2. **Access token**: the system-user token in `WHATSAPP_ACCESS_TOKEN` needs `whatsapp_business_messaging`
   **and** `whatsapp_business_management` (templates). Regenerate it if it only has the first.
3. **`WHATSAPP_BUSINESS_ACCOUNT_ID`** in `backend/.env`: Business Manager → Accounts → WhatsApp accounts → the
   account's ID (not the phone number ID).
4. **Payment method** on the WhatsApp Business Account (otherwise sends fail with 131042 and broadcasts pause).
5. Deploy the backend so migration `20261012120000_whatsapp_broadcasts` runs (`npm run prisma:deploy`).
6. Grant **WhatsApp Broadcast** to the roles that should use it (Admin Management → Roles). Super Admins have it
   already; it is not a default for staff because it costs money and affects the number's reputation.

## Sending a broadcast

1. *Templates* → **New template**. Write the text with `{{1}}`, `{{2}}` for parts that change, give realistic
   samples, and for Marketing keep the "Stop promotions" button. Submit, then **Refresh** until it shows Approved.
2. *New broadcast* → pick the template, fill each variable: the same text for everyone, or a farmer field
   (name / district / state / village) with a fallback for farmers who have none.
3. Pick recipients. The panel shows how many will actually receive it (opted-out and recently messaged
   farmers are left out).
4. **Send a test** to your own WhatsApp number, check it, then **Review & send**.
5. *History* shows sent / delivered / read / failed per farmer, live. You can cancel while it is sending. If it
   **pauses** (expired token, billing, template paused by Meta), fix the cause and press **Resume**; farmers
   already messaged are not messaged again.

## Opt-in: still to do in the farmer app

Meta requires opt-in that names WhatsApp and the business. The app currently collects the phone number for
OTP login but does not say that we will message farmers on WhatsApp. Before large Marketing broadcasts, add a
line (or checkbox) to onboarding such as *"I agree to receive updates from Matsya Sathi on WhatsApp. Reply STOP
any time to unsubscribe."* Farmers who have messaged our WhatsApp number themselves have effectively opted in.

## Good practice (keeps the number healthy)

- Send what farmers will value: area-specific alerts beat generic promotions. Segment by state/district.
- Keep Marketing to roughly one a week at most. The 24h gap is a floor, not a target.
- Use the farmer's name; say who we are in the first line; keep the opt-out footer.
- Watch the quality rating after each big broadcast. If it turns yellow, stop Marketing for a while.

## Local development

`WHATSAPP_MODE=mock` logs sends instead of delivering, returns a few sample templates (new ones are approved
instantly), and reports a fake GREEN / 250-limit number, so the whole flow can be tried without Meta.
