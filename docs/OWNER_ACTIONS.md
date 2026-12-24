# What the owner needs to do

## Information needed

| # | Item | Where it goes | Why |
|---|---|---|---|
| 1 | Services and prices, by car type. The Instagram highlights could not be read | Administration › Services | Orders and the site need them |
| 2 | Packages and the monthly plan | Customers › Subscriptions | Off until entered |
| 3 | Working hours | Settings › Operations | 08:00 to 22:00 is only a placeholder |
| 4 | Boundaries of the five zones, with fees | Administration › Zones | Coverage and travel fees |
| 5 | Location of Al Yahar and Al Kuwaitat | Geography › Districts | No reliable source found |
| 6 | Employees and teams | Workforce | Assignment and portal |
| 7 | Legal name, address, licence | Settings › Business | Invoices |
| 8 | VAT: registered or not, and the number | Settings › Finance | VAT is off |
| 9 | Fuel use and price | Settings › Finance | Area costs |
| 10 | Privacy policy and terms, checked by a lawyer | Settings › Website | The site hides them until written |
| 11 | How long to keep messages and photos | Settings › Privacy | Kept without limit now |
| 12 | The domain name | Deployment | Addresses |
| 13 | Does "Al Khaznah to Al Ain" appear on the site, or only Al Ain | Settings › Website | Instagram says Al Ain |

Bank account details for transfers are not stored or shown anywhere. Send them to the customer yourself, or say if they should appear on invoices.

## Decisions

1. **WhatsApp path**: coexistence, a second number, or moving the number. See [WHATSAPP_INTEGRATION.md](WHATSAPP_INTEGRATION.md). Do nothing to the current number first.
2. **Repository visibility**: it is public. The code holds no secrets, but anyone can read how the system works. To hide it: GitHub › Settings › General › Change visibility.
3. **Monthly budget**: at least $5 for Cloudflare, plus WhatsApp. See [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).

## Accounts

| Step | Guide |
|---|---|
| [ ] Workers Paid and a billing alert | [CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md), 1 |
| [ ] Access for staff, with a second factor | same, 2 |
| [ ] Staging, then its checklist | same, 3 to 6 |
| [ ] GitHub environments and reviewer | same, From GitHub |
| [ ] Meta Business, app, test number | [WHATSAPP_INTEGRATION.md](WHATSAPP_INTEGRATION.md) |
| [ ] Restore drill on staging | [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) |
| [ ] Import on staging, then production | [DATA_IMPORT.md](DATA_IMPORT.md) |
| [ ] An Arabic speaker from the business reads the site and templates | [LOCALIZATION.md](LOCALIZATION.md) |
| [ ] Publish the site | Settings › Website |

## Questions for professionals

- Accountant: is an invoice in this format acceptable, how long to keep records, and does UAE e-invoicing apply?
- Lawyer: data protection notice, sending data abroad, consent for marketing, photos of cars and plates.
