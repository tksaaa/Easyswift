# Authorization matrix

375 documented endpoints. 6 are public, 14 need only a sign-in and concern the person's own account, the rest need a permission. An endpoint cannot be declared without one. These are the default roles; the owner can change them.

| Permission | Endpoints | Owner | Admin | Operations | Dispatcher | Support | Finance | Crew | Analyst |
|---|---|---|---|---|---|---|---|---|---|
| `dashboard.read` | 4 | ● | ● | ● | ● |  | ● |  | ● |
| `orders.read` | 20 | ● | ● | ● | ● | ● | ● |  |  |
| `orders.write` | 20 | ● | ● | ● | ● | ● |  |  |  |
| `orders.override` | 2 | ● | ● | ● |  |  |  |  |  |
| `dispatch.write` | 6 | ● | ● | ● | ● |  |  |  |  |
| `customers.read` | 5 | ● | ● | ● | ● | ● | ● |  |  |
| `customers.write` | 10 | ● | ● | ● |  | ● |  |  |  |
| `customers.merge` | 2 | ● | ● | ● |  |  |  |  |  |
| `data.export` | 2 | ● | ● |  |  |  |  |  |  |
| `data.erase` | 1 | ● |  |  |  |  |  |  |  |
| `data.import` | 6 | ● | ● |  |  |  |  |  |  |
| `whatsapp.read` | 8 | ● | ● | ● | ● | ● |  |  |  |
| `whatsapp.write` | 10 | ● | ● | ● | ● | ● |  |  |  |
| `geo.read` | 8 | ● | ● | ● | ● |  | ● |  | ● |
| `geo.write` | 14 | ● | ● | ● |  |  |  |  |  |
| `workforce.read` | 11 | ● | ● | ● | ● |  | ● |  |  |
| `workforce.write` | 22 | ● | ● | ● |  |  |  |  |  |
| `finance.read` | 9 | ● | ● |  |  |  | ● |  |  |
| `finance.write` | 9 | ● | ● |  |  |  | ● |  |  |
| `finance.refund` | 1 | ● | ● |  |  |  | ● |  |  |
| `catalog.read` | 5 | ● | ● | ● | ● | ● | ● |  |  |
| `catalog.write` | 15 | ● | ● |  |  |  |  |  |  |
| `analytics.read` | 2 | ● | ● | ● |  |  | ● |  | ● |
| `inventory.read` | 6 | ● | ● | ● |  |  | ● |  |  |
| `inventory.write` | 12 | ● | ● | ● |  |  |  |  |  |
| `growth.read` | 10 | ● | ● | ● |  |  |  |  |  |
| `growth.write` | 19 | ● | ● |  |  |  |  |  |  |
| `ai.use` | 49 | ● | ● | ● |  |  |  |  |  |
| `ai.approve` | 0 | ● |  |  |  |  |  |  |  |
| `ai.manage` | 17 | ● |  |  |  |  |  |  |  |
| `orders.travel_fee` | 1 | ● | ● | ● |  |  |  |  |  |
| `reports.read` | 4 | ● | ● | ● |  |  | ● |  | ● |
| `reports.write` | 4 | ● | ● |  |  |  | ● |  |  |
| `settings.read` | 4 | ● | ● |  |  |  |  |  |  |
| `settings.write` | 12 | ● | ● |  |  |  |  |  |  |
| `users.manage` | 8 | ● | ● |  |  |  |  |  |  |
| `audit.read` | 2 | ● | ● |  |  |  |  |  |  |
| `system.read` | 2 | ● | ● |  |  |  |  |  |  |
| `team.portal` | 13 | ● | ● |  |  |  |  | ● |  |
| **Endpoints open to the role** | | 355 | 337 | 231 | 97 | 78 | 88 | 13 | 18 |

## Checked by test

- Every role was tried on every endpoint outside its permissions: all refused.
- A change of role, a disabled account or a leaver takes effect on the next request.
- Nobody can grant a permission they do not hold, and only an owner can change an owner.
- A crew member who guesses another order's id gets nothing: the order, its photos and its customer are checked in the service, not only by role.
- Private files are checked against the record they belong to.
- Search and lookups return only kinds the role may read.

## Public endpoints

`GET /api/auth/status`, `GET /api/public/brand/logo-en.png`, `GET /api/public/media/{token}`, `POST /api/auth/login`, `POST /api/auth/setup`, `POST /api/public/basket`. The WhatsApp webhook is also reachable without a sign-in: it accepts only signed events.

`GET /api/health` tells only that the service runs. Hosts are separated: the public host does not serve the office, and unknown hosts get 404. `workers.dev` and preview addresses are off in both configurations, and a test keeps them off.
