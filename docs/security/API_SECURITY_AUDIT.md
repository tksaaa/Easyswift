# API

| Control | State |
|---|---|
| Declaration | One function creates every endpoint with its permission, limit, schema and document |
| Validation | Zod on bodies and queries. A field the schema does not name is refused with 422 |
| Size | 1 MB for JSON; imports 13 MB; pictures 8 MB; documents 15 MB; studio files 64 MB; webhook 3 MB; basket 20 kB. Counted while reading |
| Mass assignment | Records name the columns that may be written |
| Object access | Checked in the service |
| Repeats | Money, orders, credits, stock, messages and documents need an idempotency key |
| Prices | Always read from the price list. A price sent by a browser is not used |
| Errors | A short code and a correlation id. No stack, query or file name |
| Methods and paths | Anything undeclared is 404 |
| Debug | The development inbox and test adapters do not exist in production |

Forms in the web app were compared with the schemas after unknown fields became an error. None sends an extra field.

Tests: "refuses fields nobody asked for", "stops reading a body that is too large", "tells nothing about the inside when something fails", "has no development route in production".
