# WhatsApp

**State: built and tested with a development adapter and signed test webhooks. Never connected to Meta or to the business number.** Only Meta's official Cloud API is used.

## Receiving

1. Meta calls `POST https://<api host>/api/webhooks/whatsapp`.
2. The signature (`X-Hub-Signature-256`) is checked before the body is read. A bad one gets 401.
3. Each event is stored under a unique key, then acknowledged. A repeated delivery changes nothing.
4. A queue job processes it: finds or creates the customer, adds the message, downloads media from Meta hosts only, and reads details for a booking.
5. After five failures it is parked, and the health screen shows it with a retry button.

## From conversation to booking

The conversation is the main source of work. `apps/worker/src/services/automation.ts` reads each new message once, with fixed rules for Arabic and English (`packages/shared/src/talk.ts`, `extract.ts`). It never sends anything.

| What was written | What happens |
|---|---|
| A customer asks for a wash | One draft booking. Later messages fill its empty fields only |
| A customer sends the website's request number (`ES-` and five letters or digits) | The saved basket becomes the draft. Prices are worked out again; a difference is raised as a question |
| A location, or a map link | Attached to the booking that needs one. The link's text is read; the server never opens it |
| Staff write "I'll reach you in 20 minutes" | An arrival time, marked approximate, waiting for the customer or a person to agree |
| Staff write "started", "finished" | The booking moves, if exactly one booking fits |
| Staff write that the full amount was received, with a method | A payment, if the amount equals what is due |
| A customer says they paid, or sends a picture of a transfer | A question for a person. Never a payment |
| "Stop" | The customer is opted out |

- When two bookings fit, or a rule stands in the way, the engine asks a person instead of guessing. The question appears on Operations.
- Time passing never moves a booking.
- Every automatic step is kept in `automation_events` with the message id, the rule and how sure it was. The rows hold ids, times and numbers, not the text.
- Old chats received through `history` are stored for reading only. They never create a booking.
- `smb_app_state_sync` gives names to customers already known. It adds nobody.
- If the owner turns on AI help, a model may fill gaps, and its output passes the same checks.

## Sending

- Every message is written by a person, or comes from an approved template.
- Free text works for 24 hours after the customer's last message. After that only an approved template works.
- Marketing templates need recorded consent.
- The AI agent can prepare a campaign. It is sent only after the owner approves the exact text, recipients and cost, and consent is checked again for each person at that moment.
- A message has one key, so a double click sends once. If a request times out, the message is marked "delivery unknown" and a person decides; it is not sent twice.
- Status goes from sent to delivered to read, and never backwards.

## Settings

| Name | Kind |
|---|---|
| `WHATSAPP_ADAPTER` | `none`, `meta`, or `dev` (refused in production) |
| `WHATSAPP_API_VERSION` | Default `v23.0`. Check Meta's current version before launch |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Secrets |

## Connecting the number: decide first

The business already answers customers on this number in an app. **Do not register that number with the API before choosing a path**, because the choice affects the phone app.

| Path | Effect | Condition |
|---|---|---|
| Coexistence | The app and the API share the number | WhatsApp Business app 2.24.17 or later, and onboarding through a Meta Solution Partner or Tech Provider. Meta's page does not name the UAE, so ask the partner |
| New number for the system | The current number keeps working untouched | A second number. The safest start |
| Move the number to the API only | Staff answer only from EasySwift | The number leaves the phone app |

With coexistence: linked devices are signed out at onboarding, sending is limited to 20 messages per second, and groups, calls and catalogue stay outside the API. The webhook reads replies sent from the phone (`smb_message_echoes`), older chats (`history`, up to 180 days) and contact names (`smb_app_state_sync`). Meta offers the last two once, within 24 hours of onboarding. Built and tested with invented events only.

Source: [Meta, onboarding Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users), read 24 Dec 2026.

## Activation

1. Create a Meta Business portfolio and app, add WhatsApp, verify the business.
2. Create a system user token with `whatsapp_business_messaging` and `whatsapp_business_management`.
3. Add a payment method in WhatsApp Manager. See [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).
4. Set the four secrets on **staging**, set `WHATSAPP_ADAPTER=meta`, deploy.
5. Set the webhook URL and verify token in the Meta app. Subscribe to `messages`, and for coexistence also `smb_message_echoes`, `history` and `smb_app_state_sync`. The api host must be deployed first; today it is not.
6. Submit the templates in Meta, then record each one's name and approval in the dashboard.

## Separate office deployment

The office serves the signed webhook. The website continues to price baskets and cannot receive messages. The default office release retains its two private hosts. After the owner authorizes the API hostname, render the office configuration with `node scripts/render-config.mjs production --office --webhooks`. Register `https://api.easyswift.online/api/webhooks/whatsapp` with the Meta app only after activation. Keep Access on the office and team hosts.

Store `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_ACCESS_TOKEN` as Worker secrets on the office deployment. Keep their values out of Git, logs and client code. Set `WHATSAPP_ADAPTER=meta` when rendering the enabled configuration and retain `--webhooks` on later releases. For a pause, render with `WHATSAPP_ADAPTER=none` and keep the hostname. A disabled production adapter rejects both the handshake and incoming messages.

The operations page opens on the orders board. Its live indicator describes the dashboard connection. The separate WhatsApp link reports the adapter configuration to staff with inbox access. Verify delivery independently with a signed test event and check that the same booking appears on two open screens. A configured adapter by itself does not prove the Meta subscription works.

## Verification

With Meta's test number: send a text, a photo and a location; check one draft with a pin; reply; see delivered and read; block a token and see the health screen turn red. Repeat a webhook from Meta's console and see no second message.
