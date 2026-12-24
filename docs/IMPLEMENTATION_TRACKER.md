# Tracker

Read this first when continuing the work.

## State on 24 December 2026

All phases that can be done without the owner's accounts are built and committed on `main`. Results are in [FINAL_IMPLEMENTATION_REPORT.md](FINAL_IMPLEMENTATION_REPORT.md).

| Module | Code | Tested with | Waiting for |
|---|---|---|---|
| Sign-in, roles, audit | Done | Integration, browser | Access application |
| Customers, vehicles, duplicates, erasure | Done | Integration, browser | — |
| Services, prices | Done, published prices loaded | Unit, integration | Durations |
| Orders, calendar, conflicts | Done | Unit, integration, browser | — |
| Crew portal | Done | Integration, browser at phone size | A real phone |
| Dispatch, routes | Done | Integration, browser | Road-routing provider |
| WhatsApp | Done | Signed test events, stand-in | Meta account, path decision |
| Map, zones, heatmap | Done | Unit, integration, browser | Boundaries |
| Money, invoices, reconciliation | Done | Unit, integration, browser | Accountant's review |
| Analytics, forecast, reports | Done | Unit, integration | — |
| Subscriptions | Done, on | Integration | Terms |
| Loyalty, referrals, marketing | Done, off | Integration | Terms and consent |
| Stock, equipment | Done | Integration | — |
| Assistant | Done, off | Stand-in model | Decision on Workers AI |
| Import | Done | Integration | Owner's files |
| Public site, four themes | Done | Browser | Content, publishing |
| Backup and restore | Done | Integration, local drill | Drill on Cloudflare |
| CI, deployment files | Done | GitHub Actions, dry run | Accounts |

## Known gaps

- Email delivery of reports and alerts is not built.
- History import for WhatsApp coexistence is not built.
- Equipment is not part of crew scoring.
- Photos have no second copy.
- District figures use the nearest point, not real boundaries.

## Next step

The owner completes [OWNER_ACTIONS.md](OWNER_ACTIONS.md). Then follow [CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md) for staging, with approval.
