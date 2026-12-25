# Tracker

**25 December 2026** — [The public site](https://easyswift.online) is live in Arabic and English. The office and team portal are deployed behind Cloudflare Access. [Owner QR setup](WHATSAPP_INTEGRATION.md) uses a private service binding on the existing domain. Meta credentials, eligibility and live acceptance remain pending. See [deployment](CLOUDFLARE_DEPLOYMENT.md) and [current verification](audit/REMEDIATION_TRACKER.md).

Read this first when continuing the work.

## State on 24 December 2026

Audit baseline is 81909f0 plus the previous uncommitted AI implementation. The table below is the earlier implementation inventory. For verification and open work see [the remediation tracker](audit/REMEDIATION_TRACKER.md).

| Module | Code | Tested with | Waiting for |
|---|---|---|---|
| Sign-in, roles, audit | Done | Integration, browser | Additional staff access |
| Customers, vehicles, duplicates, erasure | Done | Integration, browser | — |
| Services, prices | Done, published prices loaded | Unit, integration | — |
| Several cars per visit, area rule, service vehicles | Done | Unit, integration, browser | Al Amrah boundary |
| VAT and travel fee | Done | Unit, integration | Tax number, VAT on the fee |
| Orders, calendar, conflicts | Done | Unit, integration, browser | — |
| Crew portal | Done | Integration, browser at phone size | A real phone |
| Dispatch, routes | Done | Integration, browser | Road-routing provider |
| WhatsApp | Done | Signed test events, stand-in | Meta account, path decision |
| WhatsApp engine: booking, arrival time, progress and payment from the chat | Done | Unit, integration, browser; invented events | Same |
| Operations screen, live updates | Done | Integration, browser | — |
| Website basket and request number | Done | Unit, integration, browser | Release |
| Map, zones, heatmap | Done | Unit, integration, browser | Boundaries |
| Money, invoices, reconciliation | Done | Unit, integration, browser | Accountant's review |
| Analytics, forecast, reports | Done | Unit, integration | — |
| Monthly package | Done, on | Integration | — |
| Loyalty, referrals, marketing | Done, off | Integration | Terms and consent |
| Stock, equipment | Done | Integration | — |
| AI agent: chat, plans, tools, memory, knowledge | Done | Integration, browser; stand-in providers | A provider and a budget |
| Approvals, budgets, activity log | Done | Integration, browser | Budget amount |
| Creative studio: posters, captions, browser video | Done | Integration, browser, viewed | English logo |
| Paid pictures, video, voice | Done | Stand-ins | Provider |
| Web research | Done | Stand-in | Brave Search key |
| Instagram, TikTok publishing | Done | Stand-ins | Meta and TikTok apps |
| Encrypted provider keys | Done | Integration | `CREDENTIALS_KEY` |
| Import, CSV and Excel | Done | Integration, browser | Owner's files |
| Office look: depth, 3D yard on the home page, phone dock | Released 25 December 2026 | Browser, viewed in four themes | — |
| After linking WhatsApp: contacts, old chats, chat insights, first analysis | Released 2026-12-25, waiting for the WhatsApp link | Unit, integration, browser; invented events and a stand-in for Meta | Meta app through a Tech Provider, secrets |
| Delete a user; new people allowed in Cloudflare Access by the office | Released 2026-12-25, `ACCESS_API_TOKEN` set | Unit, integration, browser with Cloudflare simulated; the same code added and removed a test address on the real policy. No new person has signed in yet | None |
| AI model on Workers AI (DeepSeek V4.1 Flash), hard monthly budget of USD 20 | Enabled 2026-12-25 | Trial calls with invented figures before release; no live office question asked yet | None |
| Public site, four themes | Done | Browser | Content, publishing |
| Backup and restore | Done | Integration, local drill | Drill on Cloudflare |
| Security audit of 24 December 2026 | Fixed and released | Unit, integration, browser | [Owner's steps](security/OWNER_SECURITY_ACTIONS.md) |
| CI, deployment files | Done | GitHub Actions, dry run | Accounts |

## Known gaps

- Steps sent late from a crew phone carry the time they arrived.
- The browser video needs the tab to stay open.
- Email delivery of reports and alerts is not built.
- The request for old chats, their import and contact names for WhatsApp coexistence are built but were never tried with Meta.
- Equipment is not part of crew scoring.
- Photos have no second copy.
- District figures use the nearest point, not real boundaries.

## Next step

The owner completes [OWNER_ACTIONS.md](OWNER_ACTIONS.md). Then follow [CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md) for staging, with approval, and [ACTIVATION_CHECKLIST.md](ACTIVATION_CHECKLIST.md) for each account.
