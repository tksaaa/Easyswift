# Readiness

**24 December 2026** — [The public site](https://easyswift.online) is live in Arabic and English. The office is live at `app.easyswift.online` for the owner only, behind Cloudflare Access. Integrations remain offline. See [deployment](CLOUDFLARE_DEPLOYMENT.md) and [current verification](audit/REMEDIATION_TRACKER.md) for the latest status.

**Not ready for production.** Full application verification and external activation remain open.

| Gate | State |
|---|---|
| Code, tests, build | Passed locally |
| Backup restored | Passed locally. Not on Cloudflare |
| Staging | Not created |
| Cloudflare Access, custom domains | Public, office and team hosts active. Access allows only the owner |
| WhatsApp with Meta | Not connected |
| Real services and prices | Loaded from the published list |
| Hours, 40 minutes per car, three-car rule | Entered |
| Al Amrah and zone boundaries | Missing |
| English logo | Missing. Not invented |
| AI providers, web search, Instagram, TikTok | Not connected. No budget set |
| `CREDENTIALS_KEY` | Not set |
| Privacy policy and terms | Missing |
| VAT 5% inside prices | Entered. No tax number, and not reviewed by an accountant |
| Data protection | Not reviewed by a lawyer |
| Outside security test | Not done |
| Real phones, screen reader | Not tested |
| Billing and uptime alerts | Not set |

## Go-live checklist

**The day before**
- [ ] Every row above is done or accepted in writing by the owner
- [ ] CI is green on the commit to release
- [ ] Staging checklist passed ([CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md))
- [ ] Restore drill passed on staging, and its time noted
- [ ] Existing customers and orders imported on staging and checked by someone who knows them

**The day**
- [ ] Approval by the owner in the GitHub workflow
- [x] Owner account made, no bootstrap token set
- [ ] One real booking from message to invoice with a member of staff as the customer
- [ ] Backup run by hand

**Return to the old way if** staff cannot sign in for 30 minutes, orders or payments are wrong, or customer data appears where it should not. The phone app and the old method stay available for the first two weeks.

**After**
- [ ] Health screen and reconciliation checked daily for two weeks
- [ ] First Cloudflare and Meta bills compared with [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md)
