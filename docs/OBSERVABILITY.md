# Watching the system

## Health screen

Administration › Health shows the last 24 hours:

- Requests, errors, refused sign-ins, and average and longest time per area
- Webhooks, messages and background jobs by result
- Failed items, each with a retry button
- Each integration: live, development, or not configured, and what is missing
- Last backup, number of records, size of files

"Live" there means configured as live. It is not proof that the last call worked; the check time and last error next to it are.

## Logs

JSON lines in Workers Logs. Each request has a correlation id, returned in `x-correlation-id` and shown on error screens. Orders, webhooks and jobs carry it onward.

Logs contain event names, ids, codes and times. Never names, phones, addresses, messages or tokens.

## Alerts

Inside the app: failed jobs, dead letters, a broken WhatsApp connection, failed messages, late or unassigned orders, low stock.

**Not built:** alerts by email or phone. If the whole service is down, the app cannot tell anyone. Before launch, set in Cloudflare › Notifications: Workers usage and error alerts, and a billing alert. An outside uptime check on `https://<public host>/` is also advised.

## What to do

| You see | Do |
|---|---|
| A failed job | Open it, read the error, press retry |
| "Dead letter" | It failed five times. Fix the cause, then retry from the screen |
| WhatsApp red | Check the token in Meta. If it expired, set a new one with `wrangler secret put` |
| "Delivery unknown" on a message | Look in the chat with the customer before sending again |
| Backup older than a day | Run one by hand; check the job's error |
| Many refused sign-ins | Look at the audit log, then the Access log |
| Slow screens | Note the area and time; compare with the size of the database |
| 503 "service not configured" | A required setting is missing. The log names it |

## Usage and cost

Requests, records and file sizes are shown in the app. Real cost is only in the Cloudflare and Meta billing pages.
