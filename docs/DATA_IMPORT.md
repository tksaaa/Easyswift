# Importing existing records

Administration › Import. Needs the `data.import` permission.

| Kind | Required columns |
|---|---|
| Customers | name, phone |
| Vehicles | customer_phone, make |
| Addresses | customer_phone, label |
| Services | name_en, name_ar |
| Employees | name |
| Orders | external_ref, customer_phone, service, date, status, total |
| Payments | order_ref, amount, method, date |
| Expenses | category, amount, date |
| Monthly packages | external_ref, customer_phone, vehicle, plan |

A template with all columns can be downloaded for each.

## Order of work

Services → employees → customers → vehicles → addresses → orders → payments → expenses → monthly packages.

## Steps

1. Choose an Excel file (`.xlsx`) or a CSV in UTF-8, up to 2,000 rows. For a file with several sheets, the best match is suggested and you can pick another. Old `.xls` files must be saved as `.xlsx`.
2. Choose the kind and match the columns.
3. Preview. Each row shows its problems and duplicates. Nothing is written.
4. Import. It runs in parts of 50 rows. If the connection drops, continue; written rows count as duplicates.
5. Read the summary.

## Rules

- Phones become `+971…`. Amounts are in AED. Dates are `2026-01-31`, times `16:30`.
- Status accepts completed, cancelled or confirmed, in English or Arabic.
- Imported completed orders count in history and revenue. Imported customers get no marketing consent.

## Monthly packages

`starts_on` is the day of the first wash; leave it empty if none was done. `used` is the number of washes already taken. `paid` and `method` record money received. A package that has ended is imported as history.

## Undo

The import history has an undo button. Records that nothing depends on are removed, orders are cancelled, expenses are voided. Rows already in use are kept and counted. Payments and monthly packages cannot be undone in bulk; refund or cancel them one by one.

## WhatsApp history

Old chats are not imported. Do not paste chat exports here.

Practise with ten rows on staging first. Never put real customer files in the repository.
