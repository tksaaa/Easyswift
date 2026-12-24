# Business requirements

## Confirmed facts

| Fact | Value | Source |
|---|---|---|
| Trading name | EASY SWIFT, إيزي سويفت | The business's Instagram profiles, read 24 Dec 2026 |
| WhatsApp number | +971 54 507 0059 | Link in both profiles |
| Instagram | @easyswift.ae and @easy.swiftae | Owner |
| Stated service | Washing, cleaning and complete care, at the customer's place | Instagram bio |
| Stated city | Al Ain | Instagram bio |
| Payment methods | Cash, card, bank transfer | Owner |
| Themes | More than one, including sand | Owner |

The profiles also have highlights for prices, packages, a monthly plan and services. Their contents could not be read without signing in, so **no price, package or opening hour was taken from them**.

The owner decided on 24 December 2026 that the business is described as serving **the city of Al Ain**. The earlier wording, "Al Khaznah to Al Ain", is not used on the site. The zone and district of Al Khaznah stay in the reference data, so an address there is still recognised; the zone is off.

## Published prices

From the business's Instagram highlights of 31 August 2026, sent by the owner. In AED. They are loaded by migration `0004` and can be changed under Administration › Services.

| Service | Sedan | SUV |
|---|---|---|
| Exterior wash | 30 | 35 |
| Exterior and interior wash | 45 | 50 |
| Bronze package | 80 | 100 |
| Silver package | 110 | 140 |
| Gold package | 200 | 230 |
| Monthly package: 4 exterior and interior washes | 150 | 180 |

Extras, for any car: underbody wash 20, engine cleaning 15, seat and dashboard covers 10, incense 10, tyre and rim polish 10.

Not published, so not decided: how long each service takes (the calendar assumes one hour), and whether the monthly package covers more than one car (one is assumed) or 30 days from the start (assumed).

## Not confirmed

Legal name, address, opening hours, services, prices, staff and team numbers, coverage boundaries, VAT status and tax number, fuel use, retention periods, privacy text and terms. Each has a setting. The Settings screen lists those still open, and working values are marked as placeholders.

## Rules the system enforces

1. A WhatsApp message can create a draft, never a confirmed order.
2. One customer per phone number. Numbers are stored in international form.
3. An order needs a price from the catalogue. The price is kept as sold when the catalogue changes later.
4. A person or team cannot hold two jobs in the same 15 minutes.
5. Orders outside coverage are flagged for review, not rejected.
6. Status moves only along allowed steps. Exceptions need a permission and a reason, and are recorded.
7. Revenue counts when the service is completed, without VAT. Money received is a separate figure.
8. Payments are never edited or deleted. A mistake is refunded; an expense is voided.
9. Once a day is closed for a payment method, no payment or refund with that method can be added to it.
10. Marketing messages go only to people who agreed and have not opted out.
11. Crew members see only their own jobs, and lose the customer's details when the job is done.
