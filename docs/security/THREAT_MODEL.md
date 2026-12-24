# Threat model

The full list of threats, defences and what remains is in [../THREAT_MODEL.md](../THREAT_MODEL.md). This page adds who might attack, what they want and where trust changes.

## What is worth protecting

1. Customers' phones, home locations, conversations and photos
2. Money records: payments, refunds, invoices, expenses
3. The right to send WhatsApp messages and publish posts in the business's name
4. Staff accounts and provider keys

## Who

| Actor | Can reach | Main defences |
|---|---|---|
| Anyone on the internet | Public site, basket endpoint, webhook address | No private data there, limits, signatures |
| A customer in WhatsApp | The text the system reads | Text is data. It cannot confirm a payment or change a price |
| A crew member | Their own orders | Checked per order, details gone after the job |
| An office employee | What the role allows | Permission on each endpoint, limits, audit |
| Someone with a stolen cookie | One person's rights | Access identity check, 12 hours idle, 7 days at most |
| A hostile web page or file read by the agent | The model's input | Fixed tools, asker's rights, approval |
| A bad dependency | The build | Lock file, few packages, scan |

## Where trust changes

Internet → Worker · Cloudflare Access → Worker (token checked again) · Meta → webhook (signature) · Office → crew · Worker → outside providers · Model → tools
