# What the owner needs to do

## Information needed

| # | Item | Where it goes | Why |
|---|---|---|---|
| 1 | Boundary of **Al Amrah**, drawn and approved | Administration › Zones | The three-car rule needs it. Until then staff decide each case |
| 2 | Tax registration number | Settings › Finance | Documents are not tax invoices without it |
| 3 | VAT on the travel fee: included, added or none | Settings › Finance | A travel fee cannot be entered until chosen |
| 4 | Boundaries of the five zones | Administration › Zones | Coverage |
| 5 | Location of Al Yahar and Al Kuwaitat | Geography › Districts | No reliable source found |
| 6 | Names and emails of the two employees | Workforce | Assignment and portal |
| 7 | Legal name, address, licence | Settings › Business | Invoices |
| 8 | The English logo file | `apps/web/public/brand` | The Arabic logo is used everywhere until then |
| 9 | Fuel use and price | Settings › Finance | Area costs |
| 10 | Privacy policy and terms, checked by a lawyer | Settings › Website | The site hides them until written |
| 11 | How long to keep messages and photos | Settings › Privacy | Kept without limit now |
| 12 | Excel files of customers, orders and packages | Administration › Import | History |
| 13 | Meta's price per WhatsApp message for the UAE | Settings › AI Agent | Campaign costs show as unknown |

Bank account details for transfers are not stored or shown anywhere. Send them to the customer yourself, or say if they should appear on invoices.

## Decisions

1. **WhatsApp path**: coexistence, a second number, or moving the number. See [WHATSAPP_INTEGRATION.md](WHATSAPP_INTEGRATION.md). Do nothing to the current number first.
2. **Repository visibility**: it is public. The code holds no secrets, but anyone can read how the system works. To hide it: GitHub › Settings › General › Change visibility.
3. **WhatsApp budget.** Hosting at about $5 a month is approved. Messages cost extra. See [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).
4. **AI budget and provider.** None is set, so the agent uses only its free built-in analyst. One provider is enough to start. See [AI_BUDGETS.md](AI_BUDGETS.md).
5. **May customer names go to an AI provider?** Off now. Phones and emails are always hidden.

## Accounts

| Step | Guide |
|---|---|
| [ ] Workers Paid and a billing alert | [CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md), 1 |
| [ ] Access for staff, with a second factor | same, 2 |
| [ ] Staging, then its checklist | same, 3 to 6 |
| [ ] GitHub environments and reviewer | same, From GitHub |
| [ ] Meta Business, app, test number | [WHATSAPP_INTEGRATION.md](WHATSAPP_INTEGRATION.md) |
| [ ] Restore drill on staging | [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) |
| [ ] `CREDENTIALS_KEY`, then AI, search, Instagram and TikTok accounts | [ACTIVATION_CHECKLIST.md](ACTIVATION_CHECKLIST.md) |
| [ ] Import on staging, then production | [DATA_IMPORT.md](DATA_IMPORT.md) |
| [ ] An Arabic speaker from the business reads the site and templates | [LOCALIZATION.md](LOCALIZATION.md) |
| [ ] Publish the site | Settings › Website |

## Questions for professionals

- Accountant: is an invoice in this format acceptable, how long to keep records, and does UAE e-invoicing apply?
- Lawyer: data protection notice, sending data abroad, consent for marketing, use of AI providers, photos of cars and plates.
