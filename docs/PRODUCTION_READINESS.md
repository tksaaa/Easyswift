# Readiness

**Not ready for production.** The software is complete and verified locally. What remains needs the owner's accounts, facts and approval.

| Gate | State |
|---|---|
| Code, tests, build | Passed locally |
| Backup restored | Passed locally. Not on Cloudflare |
| Staging | Not created |
| Cloudflare Access, custom domains | Not configured |
| WhatsApp with Meta | Not connected |
| Real services and prices | Loaded from the published list |
| Durations, hours, zones | Missing |
| Privacy policy and terms | Missing |
| VAT and invoice format | Not reviewed by an accountant |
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
- [ ] Owner account made, bootstrap token deleted
- [ ] One real booking from message to invoice with a member of staff as the customer
- [ ] Backup run by hand

**Return to the old way if** staff cannot sign in for 30 minutes, orders or payments are wrong, or customer data appears where it should not. The phone app and the old method stay available for the first two weeks.

**After**
- [ ] Health screen and reconciliation checked daily for two weeks
- [ ] First Cloudflare and Meta bills compared with [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md)
