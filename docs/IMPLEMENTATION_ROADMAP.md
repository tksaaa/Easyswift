# Roadmap

| Phase | Scope | State |
|---|---|---|
| 0 | Requirements, architecture, database, security design | Done |
| 1 | Foundation: sign-in, roles, languages, design, tests, CI files | Done |
| 2 | Customers, vehicles, services, orders, calendar, crews, portal | Done |
| 3 | WhatsApp | Built; tested with a stand-in. Live connection waits for the owner |
| 4 | Map, zones, heatmap, dispatch, routes | Built. Boundaries and a road provider wait for the owner |
| 5 | Money, documents, dashboards, reports | Done |
| 6 | Public website | Built. Services, prices and legal text wait for the owner |
| 7 | AI help, forecast, subscriptions, loyalty, marketing, stock, imports | Built. Commercial features start switched off |
| 8 | Hardening | Done locally. No outside security test |
| 9 | Deployment files and guides | Done. Nothing deployed |

## Next, in order

1. Owner's facts and staging ([OWNER_ACTIONS.md](OWNER_ACTIONS.md)).
2. WhatsApp with Meta's test number, then the chosen path for the real number.
3. Import of existing customers and orders on staging, then production.
4. Two weeks with one crew beside the present way of working.
5. Public site.

## Later, if needed

- Online card payment, after a contract with a provider
- Emailing reports and alerts
- Importing chat history through coexistence
- Official district boundaries
- Copying photos to a second place
- Nightly tables for customer segments, beyond tens of thousands of customers
