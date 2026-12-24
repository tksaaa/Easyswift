# How long data is kept

The owner sets these in Settings › Privacy. A nightly job applies them.

| Data | Default | Setting |
|---|---|---|
| Customers, orders, payments, ledger, audit | Kept | — |
| WhatsApp message text | Kept (0 = no limit) | `retain_message_days` |
| Photos and WhatsApp media | Kept (0 = no limit) | `retain_media_days` |
| Agent conversations and results | Kept (0 = no limit) | `retain_ai_days` |
| Agent costs, approvals and actions | Kept | — |
| Raw webhook content | Removed one day after processing | fixed |
| Webhook record without content | 30 days | `retain_webhook_days` |
| Backups | 30 days | `retain_backup_days` |
| Sessions | Until they expire | fixed |
| Notifications, request counts | 90 days | fixed |

"Kept" is a safe technical default, **not legal advice**. Ask an accountant how long financial records must stay, and a lawyer how long conversations and photos may stay. A sensible starting point to discuss: messages 365 days, photos 90 days.

Erasing one customer is separate and works at any time. See [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md).
