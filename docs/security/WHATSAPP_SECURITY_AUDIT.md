# WhatsApp

Only Meta's Cloud API. **It is not connected**: production has `WHATSAPP_ADAPTER=none`. Everything here was tested with invented signed events, never with a real number.

| Control | State |
|---|---|
| Signature | HMAC-SHA-256 over the exact bytes, compared in constant time, before anything is read |
| Subscription token | Compared in constant time, 20 wrong tries in 10 minutes |
| Repeats | One key per event. A repeat changes nothing |
| Other numbers | Events for another phone number id are ignored |
| Accepted events | Stored first, then worked on from a queue. Failed ones are kept and shown |
| What a message can do | Make a draft, a question or a suggestion. It cannot set a price, confirm a payment or override a rule |
| Payment words | "Paid" or a picture of a receipt never records money. A person does |
| Sending | A person presses send, or the owner approves the agent's request |
| Tokens | Worker secrets. Not in the database, browser or logs |
| Media | Meta hosts only, 16 MB at most, private bucket |

Before connecting: a system-user token with only the WhatsApp permissions, a second factor on Meta Business, and the app secret stored with `wrangler secret put`. See [../WHATSAPP_INTEGRATION.md](../WHATSAPP_INTEGRATION.md).
