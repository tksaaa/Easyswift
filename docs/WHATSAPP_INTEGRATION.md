# WhatsApp

**State: built and tested with a development adapter and signed test webhooks. Never connected to Meta or to the business number.** Only Meta's official Cloud API is used.

## Receiving

1. Meta calls `POST https://<api host>/api/webhooks/whatsapp`.
2. The signature (`X-Hub-Signature-256`) is checked before the body is read. A bad one gets 401.
3. Each event is stored under a unique key, then acknowledged. A repeated delivery changes nothing.
4. A queue job processes it: finds or creates the customer, adds the message, downloads media from Meta hosts only, and reads details for a booking.
5. After five failures it is parked, and the health screen shows it with a retry button.

## From message to booking

- Text is read by fixed rules for Arabic and English. If the owner turns on AI help, a model may fill gaps, and its output passes the same checks.
- The result is one **draft**. Later messages fill empty fields only. A person confirms it.
- A shared location attaches to the order that needs one. A map link is read from its text; the server never opens it.
- "Stop" in either language opts the customer out.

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

With coexistence: linked devices are signed out at onboarding, sending is limited to 20 messages per second, and groups, calls and catalogue stay outside the API. The webhook already records replies sent from the phone (`message_echoes`). History import (`history`, `smb_app_state_sync`) is **not** built.

Source: [Meta, onboarding Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users), read 24 Dec 2026.

## Activation

1. Create a Meta Business portfolio and app, add WhatsApp, verify the business.
2. Create a system user token with `whatsapp_business_messaging` and `whatsapp_business_management`.
3. Add a payment method in WhatsApp Manager. See [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).
4. Set the four secrets on **staging**, set `WHATSAPP_ADAPTER=meta`, deploy.
5. Set the webhook URL and verify token in the Meta app. Subscribe to `messages`, and for coexistence also `smb_message_echoes`.
6. Submit the templates in Meta, then record each one's name and approval in the dashboard.

## Verification

With Meta's test number: send a text, a photo and a location; check one draft with a pin; reply; see delivered and read; block a token and see the health screen turn red. Repeat a webhook from Meta's console and see no second message.
