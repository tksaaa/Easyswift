# Costs

Prices read from the providers' pages on 24 December 2026, in US dollars, before tax. The usage is **assumed**, not measured. Nothing paid has been turned on.

## Prices

| Service | Free | Paid |
|---|---|---|
| Workers | 100,000 requests a day, 10 ms CPU each | $5/month minimum: 10M requests, 30M CPU-ms. Then $0.30 and $0.02 per million |
| D1 | 5M rows read and 100k written a day, 5 GB in total | 25B read and 50M written a month, 5 GB. Then $0.001 and $1.00 per million, $0.75/GB |
| R2 | 10 GB, 1M writes, 10M reads a month | $0.015/GB, **$0.0185 from 1 Jan 2027** (existing subscriptions from 15 Mar 2027). $4.50 and $0.36 per million |
| Queues | 10,000 operations a day | 1M a month, then $0.40 per million |
| Logs | 0.5 GB a day | 50 GB a month, then $0.25/GB |
| Access | Up to 50 users | $7 per user a month |
| Workers AI | 10,000 neurons a day | $0.011 per 1,000 |
| OpenFreeMap | Free, no guarantee | — |

Workers Paid is **required**, because password hashing exceeds the free CPU limit.

Sources: [Workers, D1, Queues](https://developers.cloudflare.com/workers/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/), [logs](https://developers.cloudflare.com/observability/pricing/), [OpenFreeMap](https://openfreemap.org/).

## Cloudflare, by size

Assumes four photos an order at about 0.3 MB after the phone reduces them, one year of photos kept, and 10 ms CPU a request.

| | Small | Growing | Large |
|---|---|---|---|
| Orders a day | 30 | 150 | 1,000 |
| Requests a month | 0.3M | 3M | 30M |
| Photos after a year | 13 GB | 65 GB | 430 GB |
| Workers | $5 | $5 | about $16 |
| R2 storage | under $0.10 | about $1 | about $8 |
| D1, queues, logs, Access | included | included | mostly included; more than 50 staff adds Access |
| **A month, about** | **$5** | **$6** | **$25 to $40** |

## WhatsApp

Charged by Meta for each delivered message, by type and the customer's country.

- Since 1 October 2026, replies ("service" messages) are charged after the first 1,000 a month per number. A payment method must be on file, or replies stop.
- The UAE is its own market, priced in dirhams. **The official UAE rate card was not read**, and other sites disagree, so no amount is given here. Look it up in Meta's rate card before activation.
- Conversations started from a click-to-WhatsApp ad have a free period.

Monthly cost = (replies − 1,000) × service rate + reminders × utility rate + campaigns × marketing rate. With 30 orders a day and five replies each, that is about 3,500 charged replies a month. This is likely to be the largest running cost.

Source: [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing).

## AI

Separate from the approved $5 for hosting. **Nothing is spent until the owner connects a provider and sets a budget.** Prices per model and per picture or video are in [AI_PROVIDER_INTEGRATIONS.md](AI_PROVIDER_INTEGRATIONS.md) and [MEDIA_GENERATION.md](MEDIA_GENERATION.md), with their sources. The costs page shows real use. The built-in analyst, posters and browser videos are free.

## Optional, not included

A road-routing or address-search provider, a map provider with a guarantee, an email provider, card processing fees, the domain's renewal, a second WhatsApp number.

## Keeping costs in check

Set a billing alert in Cloudflare and a spending limit in Meta. Administration › Health shows requests, records and file sizes. Set a retention period for photos.
