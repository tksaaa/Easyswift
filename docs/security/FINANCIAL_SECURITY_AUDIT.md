# Money

| Control | State |
|---|---|
| Amounts | Whole fils. No floating point |
| Prices, VAT, discounts | Calculated on the server from the price list |
| Payments and refunds | Idempotency key. Pressed many times or at once: one record (tested) |
| Refund | Separate permission, reason required, never above what was paid |
| Records | Append-only ledger. Corrections are new rows |
| Documents | One number per press, from an unbroken sequence |
| Completing | Needs full payment after refunds, also when a card is dragged on the board |
| Customer claims | A message or picture never counts as payment |
| Import | Checked first, then written, and can be undone |
| Integrity page | Compares orders, payments and ledger |
| Card details | Never asked for or stored |

Fixed here: SEC-12, SEC-13 and SEC-14. An accountant has not reviewed the documents.

Bookings that closed under the SEC-12 fault, if any, are not changed by the release. Look for completed bookings with a refund.
