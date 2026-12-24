# Monthly package

| | |
|---|---|
| Washes | 4 exterior and interior |
| Price | AED 150 sedan, AED 180 SUV, VAT included |
| Cars | One named car |
| Starts | On the first **completed** wash, not on payment |
| Lasts | 30 days from that wash |

## Life of a wash credit

```
free ── booking made ──► held ── wash completed ──► used
  ▲                        │
  └── booking cancelled ───┘
```

- A held wash cannot be promised twice. The database refuses more washes than were bought.
- Only the car on the package can use it.
- The credit covers the main service, never travel or extras.
- When the package starts, later bookings already held are checked against its new end date, and staff are told if one falls outside.

States: waiting, active, used up, expired, cancelled.

## Renewal

A package can be renewed when it is used up or expired. Renewal makes a new package and keeps the old one as history. It is never charged automatically.

## Money

Payment for a package is "collected" when received. Each wash becomes revenue when it is done, by its share of the price. Existing packages from Excel are imported with the washes already used ([DATA_IMPORT.md](DATA_IMPORT.md)).
