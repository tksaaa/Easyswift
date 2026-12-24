# Architecture

```
 Customer ── WhatsApp ── Meta Cloud API ──┐
 Customer ── public site ─────────────────┤
 Staff ───── Cloudflare Access ── app ────┼── one Worker (Hono) ── D1  records
 Crew ────── Cloudflare Access ── team ───┘        │   │   └───── R2  photos, PDFs, backups
                                                   │   ├───────── Queue ── same Worker, background
                                                   │   └───────── AI queue ── agent tasks, one at a time ── providers
                                                   └── Cron: 5 min, hourly, nightly
```

## Decisions

| Decision | Why | Cost |
|---|---|---|
| One Worker for site, apps, API and jobs | One deployment and one set of rules; small team | Parts scale and deploy together |
| D1 as the only database | Cloudflare-first, transactions, point-in-time recovery | 10 GB per database; one writer at a time |
| Server-rendered public site, React apps | The site is fast and readable by search engines; the dashboard needs interaction | Two rendering styles |
| Write to D1 first, then queue | A lost queue message is only a delay: a sweep re-sends it every five minutes | One extra query |
| Calendar as rows of 15-minute slots | The primary key `(resource, slot)` makes a double booking impossible, even at the same instant | Times are effectively rounded to a quarter hour for conflicts |
| Permissions declared with each route | An endpoint cannot be added without one | A little ceremony |
| Adapters for WhatsApp, routing, geocoding, AI, payments | Full local testing; providers can change | The live path still needs a live test |
| Agent tasks have their own queue | A long AI task cannot delay a WhatsApp message; it survives a closed browser | A second queue |
| Posters drawn in the Worker, simple videos in the browser | Free, exact Arabic text, no provider needed | 2.5 MB of WebAssembly (0.95 MB compressed); the video needs an open tab |
| Own login behind Cloudflare Access | Two independent gates; roles belong to the business | Staff sign in twice on a new device |

## Request path

`apps/worker/src/index.ts` handles every request in this order:

1. Refuse to serve if required settings are missing (`configErrors`). Only the log names them.
2. Match the hostname to one area. The public host cannot reach the dashboard, and the API host serves only webhooks and public endpoints.
3. On the app and team hosts, verify the Cloudflare Access token's signature, audience and expiry.
4. For writes, check the origin and the `x-requested-with` header.
5. Load the session and check it belongs to the same person as the Access token.
6. Check the route's permission, flag and input, then run the service.
7. Add security headers and count the request.

## Live screens

Database triggers raise one number (`live_state`) whenever a booking, a car, a payment, an invoice or a question changes. `GET /api/live` is a server-sent stream that reads that number every 1.2 seconds and sends it when it changes. The screen then reads its data through the normal, permission-checked endpoints. The stream carries no business data, ends after about 46 seconds and is reopened by the browser.

A Durable Object with WebSockets was considered. It is faster, but every place that writes would have to remember to notify it. The triggers cannot be forgotten.

Measured on one laptop with an invented WhatsApp message: 1.4 to 2.4 seconds from the webhook to two open screens. Not measured on Cloudflare.

## Code

| Folder | Holds |
|---|---|
| `packages/shared` | Pure rules with no I/O: pricing, statuses, phones, time, geography, forecasting, permissions, settings, text |
| `apps/worker/src/routes` | Endpoints: input and permission only |
| `apps/worker/src/services` | Business operations and SQL |
| `apps/worker/src/adapters` | Outside services |
| `apps/worker/src/ai` | The agent: engine, tools, providers, budgets, approvals, creative work |
| `apps/worker/src/site` | Public site |
| `apps/web/src` | Dashboard, and `team/` for the crew portal |

## Consistency

- Related changes go in one D1 batch, which is a transaction.
- `guarded()` adds conditions to a batch, such as "the order is still version 4". If one fails, nothing is written.
- Orders carry a version number. A stale edit gets a clear conflict instead of overwriting someone else's change.
- Unique keys on idempotency columns make repeats harmless.

## Limits

| Limit | Value | Effect |
|---|---|---|
| D1 size | 10 GB per database (paid) | Archive old messages before that; photos are in R2 |
| D1 queries per invocation | 1,000 free, 10,000 paid | Imports run in parts of 50 rows |
| D1 writes | One at a time per database | Plenty for one business; not for a national platform |
| Free plan CPU | 10 ms per request | Password hashing needs more, so production needs Workers Paid |
| Segments and duplicates | Computed over all customers on request | Move to a nightly table beyond tens of thousands of customers |

The agent is described in [AI_AGENT_ARCHITECTURE.md](AI_AGENT_ARCHITECTURE.md).

Figures measured with synthetic data are in [TESTING_STRATEGY.md](TESTING_STRATEGY.md). They describe a local machine, not Cloudflare's network.
