# Money

## Principles

1. Whole fils, never decimals in calculations. Rounding happens once per total.
2. A price is copied onto the order when it is added. Later catalogue changes do not touch it.
3. Every movement is also written to a ledger that cannot be edited or deleted, even by a bug: the database refuses.
4. Corrections are new entries: a refund, or a voided expense.
5. Order status, payment status and invoices are separate things.
6. Every write takes a key, so a double tap or a retry records once. The same key with different amounts is refused.

## Order total

```
subtotal   = sum of (price × quantity)
discount   = manual + promo, never more than the subtotal
VAT        = on the taxable part after discount, plus travel; added, or taken out if prices include it
total      = subtotal − discount + travel fee (+ VAT when prices exclude it)
```

VAT is 5% and already inside the prices. See [VAT_CONFIGURATION.md](VAT_CONFIGURATION.md).

The travel fee is set by a manager on each booking and recorded with their name. It stays at zero until the owner says how VAT applies to it.

## Payment and refund

- Methods: cash, card, bank transfer. "Card" records a payment taken on a terminal; the system never sees a card number.
- A payment cannot exceed what is due, a refund cannot exceed its payment. The database checks this too.
- Crew members can record money only for their own order, up to the amount due.
- Refunds need their own permission.

## Closing a day

For each method the screen shows received − refunded = expected. The person enters what was counted. A difference needs a note. After closing, that method and day accept nothing more. If a payment arrives during closing, the close fails and must be repeated.

Expenses are not part of the day's close. They can be voided later, and the ledger keeps both entries.

## Subscriptions, points and stock

- Rules for the monthly package are in [SUBSCRIPTION_RULES.md](SUBSCRIPTION_RULES.md). A credit covers the main service of one car, never travel or extras. It is returned when the order is cancelled. Its value counts as revenue when the wash is done.
- Money for a subscription is "collected" when paid, not revenue.
- Points and stock change only through a movement. Neither can go below zero.
- Buying stock books the expense. Using it is an estimate, so a cost is not counted twice.

## Money spent on AI

Provider costs are kept in their own record, in millionths of a dollar with the dirham rate used. A settled cost cannot be changed. They are not mixed with business expenses. See [AI_BUDGETS.md](AI_BUDGETS.md).

## Checks

Finance › Reconciliation has a cross-check that compares stored totals with the ledger, credits with their usage, and points with their history. Any row it shows is a software error. Tests run it after payments, refunds, voids, merges and erasure.

## Invoices

Numbered per year (`INV-2026-00001`, `RCT-…`), with a frozen copy of the details and a PDF in Arabic or English. Until the tax number is entered, the PDF says it is **not a tax invoice**. Before relying on them for VAT, an accountant must review the format, the numbering and the text.

Numbers can have gaps if issuing fails half-way.
