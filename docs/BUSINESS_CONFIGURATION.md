# Business configuration

Every value here is a setting or a record that the owner can change. The code holds none of them twice.

## Confirmed by the owner

| Fact | Value | Where to change it |
|---|---|---|
| Name | EasySwift, إيزي سويفت | Settings › Business |
| Area, as written for customers | The city of Al Ain | Website text |
| Area, on the staff map | Al Khaznah to Al Ain | Administration › Zones |
| Days and hours | Every day, 12:00 to midnight | Settings › Operations |
| Time for one car | 40 minutes | Settings › Operations, or per service |
| Service vehicles | One | Workforce › Fleet |
| Crew | Two people, one team | Workforce |
| Payment | Cash, card, bank transfer | Settings › Finance |
| VAT | 5%, already in the prices | Settings › Finance. [VAT_CONFIGURATION.md](VAT_CONFIGURATION.md) |
| Travel fee | Decided by a manager for each booking | On the booking |
| Cancellation fee | None | — |
| Bookings | Now or later | — |
| Domain | easyswift.online | [CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md) |
| WhatsApp | +971 54 507 0059 | Settings › Business |
| Instagram | @easyswift.ae and @easy.swiftae | Settings › Business |
| TikTok | @easyswift.ae | Settings › Business |

The homepage uses the city of Al Ain. The detailed coverage page describes the operating corridor and asks customers to confirm their pin. Boundaries require owner verification.

## Published prices

From the business's Instagram highlights of 31 August 2026, sent by the owner. AED, VAT included.

| Service | Sedan | SUV |
|---|---|---|
| Exterior wash | 30 | 35 |
| Exterior and interior wash | 45 | 50 |
| Bronze package | 80 | 100 |
| Silver package | 110 | 140 |
| Gold package | 200 | 230 |
| Monthly package: 4 exterior and interior washes | 150 | 180 |

Extras, for any car: underbody wash 20, engine cleaning 15, seat and dashboard covers 10, incense 10, tyre and rim polish 10.

A price change starts on a date and never alters an existing booking.

## Not known, so not filled in

Legal name, address, licence, tax number, the Al Amrah boundary, the other zone boundaries, VAT on travel fees, fuel use, labour cost, staff names, privacy text and terms. The Settings screen lists what is open, and [OWNER_ACTIONS.md](OWNER_ACTIONS.md) says why each matters.

## Rules the system enforces

1. A WhatsApp message can create a draft, never a confirmed booking.
2. One customer per phone number, stored in international form.
3. The price is copied onto the booking when it is made.
4. A person, team or service vehicle cannot hold two jobs at once.
5. A visit can have up to 20 cars. Its length follows from the cars, not from a fixed hour.
6. The minimum number of cars depends on the area. [GEOGRAPHIC_BUSINESS_RULES.md](GEOGRAPHIC_BUSINESS_RULES.md)
7. Status moves only along allowed steps. Exceptions need a permission and a reason.
8. Revenue counts when a wash is completed, without VAT. Money received is a separate figure.
9. Payments are never edited or deleted. A mistake is refunded; an expense is voided.
10. After a day is closed, no payment with that method can be added to it.
11. Marketing goes only to people who agreed and did not opt out.
12. Crew members see only their own jobs, and lose the customer's details when the job is done.
