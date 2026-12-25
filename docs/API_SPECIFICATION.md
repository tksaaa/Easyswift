# API specification

Generated from the route table by `npm run docs:generate`. Do not edit by hand. The full schemas are in [openapi.json](openapi.json); a running server also answers `GET /api/openapi.json` for people with `system.read`.

## Rules that apply to every call

- Base path `/api`. JSON in and out, except uploads, CSV, PDF and images.
- Sign-in is a session cookie. In staging and production Cloudflare Access is checked first, and its email must match the session.
- Any call that changes something needs the header `x-requested-with: easyswift` and the same origin.
- Calls that create money, orders, messages or stock need an `idempotency-key` header (8 to 100 letters, digits, `-`, `_`). Repeating a key never repeats the effect.
- Money is whole fils (1 AED = 100). Times are Unix milliseconds. Days are `YYYY-MM-DD` in Asia/Dubai.
- Errors look like `{ "error": "code", "detail": …, "correlation_id": "…" }`. 401 not signed in, 403 not allowed, 404 not found, 409 conflict, 422 invalid fields, 429 slow down.

## Endpoints (383)

"session" means any signed-in person. "public" means no session; those endpoints protect themselves in other ways (signature, one-time token, rate limit).

### ai

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/ai/conversations` | ai.use + flag `ai_assistant` | My conversations |
| GET | `/api/ai/conversations/:id` | ai.use + flag `ai_assistant` | One conversation with its messages and the current task |
| PATCH | `/api/ai/conversations/:id` | ai.use + flag `ai_assistant` | Rename, archive, or change the model and web research |
| DELETE | `/api/ai/conversations/:id` | ai.use + flag `ai_assistant` | Delete a conversation and its files. Costs and approvals stay on record |
| PUT | `/api/ai/conversations/:id/assumptions` | ai.use + flag `ai_assistant` | Save the owner's own cost assumptions for this conversation |
| GET | `/api/ai/conversations/:id/export` | ai.use + flag `ai_assistant` | The conversation as a Markdown file |
| POST | `/api/ai/attachments` | ai.use + flag `ai_assistant` | Attach a file to the next message (raw body) |
| POST | `/api/ai/messages` | ai.use + flag `ai_assistant` | Send a message. This is the only way a task starts |
| GET | `/api/ai/tasks` | ai.use + flag `ai_assistant` | My tasks |
| GET | `/api/ai/tasks/:id` | ai.use + flag `ai_assistant` | One task: steps, tools, costs and approvals |
| GET | `/api/ai/tasks/:id/stream` | ai.use + flag `ai_assistant` | Live progress as server-sent events. Ends after 50 seconds; the page connects again |
| POST | `/api/ai/tasks/:id/cancel` | ai.use + flag `ai_assistant` | Stop a task |
| POST | `/api/ai/tasks/:id/retry` | ai.use + flag `ai_assistant` | Run a failed or stopped request again as a new task |
| GET | `/api/ai/artifacts` | ai.use + flag `ai_assistant` | Files the agent made for me |
| GET | `/api/ai/tools` | ai.use + flag `ai_assistant` | Every tool with its permission, risk, approval and cost rules |
| GET | `/api/ai/overview` | ai.use + flag `ai_assistant` | What the workspace needs to start: models, readiness and open approvals |
| GET | `/api/ai/approvals` | ai.use + flag `ai_assistant` | Requests waiting for a decision, and past ones |
| GET | `/api/ai/approvals/:id` | ai.use + flag `ai_assistant` | One request with its exact content and history |
| POST | `/api/ai/approvals/:id/decide` | ai.use + flag `ai_assistant` | Approve or reject exactly what is on the card. The hash must match it |
| POST | `/api/ai/approvals/:id/cancel` | ai.use + flag `ai_assistant` | Withdraw a request |
| PATCH | `/api/ai/approvals/:id` | ai.use + flag `ai_assistant` | Change a request. This makes a new one; the old approval is void |
| GET | `/api/ai/memory` | ai.use + flag `ai_assistant` | Project memory |
| POST | `/api/ai/memory` | ai.use + flag `ai_assistant` | Add a memory. The owner's is approved at once, anyone else's waits |
| PATCH | `/api/ai/memory/:id` | ai.manage + flag `ai_assistant` | Edit, approve or reject a memory |
| DELETE | `/api/ai/memory/:id` | ai.manage + flag `ai_assistant` | Delete a memory |
| GET | `/api/ai/memory/:id/history` | ai.use + flag `ai_assistant` | Earlier versions of a memory |
| PUT | `/api/ai/memory-categories/:id` | ai.manage + flag `ai_assistant` | Use or ignore a memory category |
| GET | `/api/ai/documents` | ai.use + flag `ai_assistant` | Knowledge base documents |
| POST | `/api/ai/documents` | ai.manage + flag `ai_assistant` | Add a document or a new version (raw body) |
| PATCH | `/api/ai/documents/:id` | ai.manage + flag `ai_assistant` | Rename a document, limit who can use it, or set when it is deleted |
| DELETE | `/api/ai/documents/:id` | ai.manage + flag `ai_assistant` | Delete a document, its text and its file |
| GET | `/api/ai/documents/search` | ai.use + flag `ai_assistant` | Search the documents |
| GET | `/api/ai/projects` | ai.use + flag `ai_assistant` | Creative projects |
| GET | `/api/ai/offers` | ai.use + flag `ai_assistant` | Services and plans an advert may mention |
| POST | `/api/ai/projects` | ai.use + flag `ai_assistant` | Start a creative project, filled in from the price list |
| GET | `/api/ai/projects/:id` | ai.use + flag `ai_assistant` | One project with its files, jobs, posts and checks |
| PATCH | `/api/ai/projects/:id` | ai.use + flag `ai_assistant` | Save changes as a new version |
| POST | `/api/ai/projects/:id/copy` | ai.use + flag `ai_assistant` | Copy a project as a variant |
| POST | `/api/ai/projects/:id/archive` | ai.use + flag `ai_assistant` | Archive or bring back a project |
| POST | `/api/ai/projects/:id/compose` | ai.use + flag `ai_assistant` | Draw the advert again from the current text |
| POST | `/api/ai/projects/:id/subtitles` | ai.use + flag `ai_assistant` | Write a subtitle file from the scenes |
| POST | `/api/ai/projects/:id/assets` | ai.use + flag `ai_assistant` | Add a finished file (raw body) |
| POST | `/api/ai/projects/:id/media` | ai.use + flag `ai_assistant` | Ask a connected provider for a picture, clip or voice. Costs need approval |
| POST | `/api/ai/media-jobs/:id/cancel` | ai.use + flag `ai_assistant` | Cancel a job that has not started |
| POST | `/api/ai/projects/:id/publish` | ai.use + flag `ai_assistant` | Ask for approval to publish. Nothing is posted by this call |
| GET | `/api/ai/tiktok-options` | ai.use + flag `ai_assistant` | Who may see a TikTok post, as the account allows it now |
| GET | `/api/ai/publications` | ai.use + flag `ai_assistant` | Posts and their results |
| GET | `/api/ai/campaigns` | ai.use + flag `ai_assistant` | WhatsApp campaigns made with the agent |
| GET | `/api/ai/campaigns/:id` | ai.use + flag `ai_assistant` | Campaign result: sent, delivered, read, answered and booked |
| GET | `/api/ai/connections` | ai.use + flag `ai_assistant` | Connected accounts. Keys are never returned |
| PUT | `/api/ai/connections/:id/key` | ai.manage + flag `ai_assistant` | Store or replace a provider key after testing it |
| PUT | `/api/ai/connections/:id/app` | ai.manage + flag `ai_assistant` | Store the app id and secret for signing in to a social account |
| POST | `/api/ai/connections/:id/authorize` | ai.manage + flag `ai_assistant` | Start signing in on the network's own page |
| POST | `/api/ai/oauth` | ai.manage + flag `ai_assistant` | Finish signing in |
| POST | `/api/ai/connections/:id/test` | ai.manage + flag `ai_assistant` | Test a connection |
| PUT | `/api/ai/connections/:id/enabled` | ai.manage + flag `ai_assistant` | Switch a connection on or off |
| DELETE | `/api/ai/connections/:id` | ai.manage + flag `ai_assistant` | Disconnect and delete the stored key |
| GET | `/api/ai/models` | ai.use + flag `ai_assistant` | Models, abilities and prices |
| PUT | `/api/ai/models` | ai.manage + flag `ai_assistant` | Allow a model, or set its tier and price |
| GET | `/api/ai/usage` | ai.use + flag `ai_assistant` | Costs by day, provider, model, person, task and kind |
| GET | `/api/ai/usage/csv` | ai.manage + flag `ai_assistant` | Cost records as CSV |
| PUT | `/api/ai/budgets` | ai.manage + flag `ai_assistant` | Set a budget |
| DELETE | `/api/ai/budgets/:id` | ai.manage + flag `ai_assistant` | Remove a budget |
| GET | `/api/ai/events` | ai.use + flag `ai_assistant` | What the agent did, was refused, and who decided |

### analytics

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/analytics/overview` | dashboard.read | KPIs with the previous equal period |
| GET | `/api/analytics/trends` | dashboard.read | Orders, customers and money over time |
| GET | `/api/analytics/breakdowns` | dashboard.read | Services, cancellations, payment methods, expenses |
| GET | `/api/analytics/peak` | dashboard.read | Orders by weekday and hour |
| GET | `/api/analytics/areas` | geo.read | Zone or district performance |
| GET | `/api/analytics/heatmap` | geo.read | Aggregated hexagons. Small cells are withheld |
| GET | `/api/analytics/gaps` | geo.read | Requests outside coverage |
| GET | `/api/analytics/recommendations` | geo.read | Rule-based suggestions with evidence |
| GET | `/api/analytics/workforce` | workforce.read | People and team performance |
| GET | `/api/analytics/customers` | analytics.read | Segments, retention and frequency |
| GET | `/api/analytics/communications` | whatsapp.read | Message volume, delivery and response time |
| GET | `/api/analytics/marketing` | growth.read | Campaign results from tracked bookings only |
| GET | `/api/analytics/forecast` | analytics.read + flag `forecasting` | Demand forecast with an uncertainty band |

### assistant

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/assistant/ask` | ai.use + flag `ai_assistant` | Ask a business question. Answers come from fixed read-only tools |
| GET | `/api/assistant/tools/:tool` | ai.use + flag `ai_assistant` | Run one assistant tool directly |

### attendance

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/attendance` | workforce.read | Attendance for a period |
| PUT | `/api/attendance` | workforce.write | Correct attendance with a reason |

### audit

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/audit` | audit.read | Audit log |

### auth

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/auth/status` | public | Whether first-owner setup is still open |
| POST | `/api/auth/setup` | public | Create the first owner, or give a restored owner a new password. Needs the deployment's setup token |
| POST | `/api/auth/login` | public | Sign in |
| POST | `/api/auth/logout` | session | Sign out |
| GET | `/api/auth/me` | session | Current user, permissions, flags and display settings |
| PATCH | `/api/auth/me` | session | Change own name or language |
| POST | `/api/auth/password` | session | Change own password and sign out other devices |
| GET | `/api/auth/sessions` | session | Own signed-in devices |
| DELETE | `/api/auth/sessions/:id` | session | Sign out one device |

### brand

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/brand` | settings.read | Which official logo files exist |
| PUT | `/api/brand/logo-en` | settings.write | Store the original English logo (raw PNG body). It is never altered |
| DELETE | `/api/brand/logo-en` | settings.write | Remove the English logo |

### campaigns

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/campaigns/:id/send` | growth.write + flag `marketing_automation` | Send a campaign to customers who consented |

### capacity

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/capacity` | orders.read | Cars each team can still take on a day |

### conversations

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/conversations` | whatsapp.read | Inbox |
| GET | `/api/conversations/:id` | whatsapp.read | Messages, customer and orders |
| POST | `/api/conversations` | whatsapp.write | Open a conversation for a customer |
| POST | `/api/conversations/:id/read` | whatsapp.read | Mark as read |
| PATCH | `/api/conversations/:id` | whatsapp.write | Change status or assignee |
| POST | `/api/conversations/:id/messages` | whatsapp.write | Send a message or approved template |
| POST | `/api/conversations/:id/notes` | whatsapp.write | Internal note, never sent |
| POST | `/api/conversations/:id/assist` | whatsapp.read | Booking details found so far and a suggested reply |

### customers

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/customers` | customers.read | Customer directory |
| GET | `/api/customers/segments` | customers.read | How many customers fall in each segment |
| GET | `/api/customers/duplicates` | customers.merge | Possible duplicate customers for review |
| POST | `/api/customers/merge` | customers.merge | Merge one customer into another |
| POST | `/api/customers` | customers.write | Add a customer |
| GET | `/api/customers/:id` | customers.read | Full customer profile |
| PATCH | `/api/customers/:id` | customers.write | Edit a customer |
| POST | `/api/customers/:id/notes` | customers.write | Add a note |
| PUT | `/api/customers/:id/consent` | customers.write | Record a consent or opt-out decision |
| GET | `/api/customers/:id/export` | data.export | Everything held about a customer, as JSON |
| POST | `/api/customers/:id/erase` | data.erase | Erase personal data and keep anonymous financial records |

### dev

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/dev/whatsapp/inbound` | whatsapp.write | Simulate a customer message, or one sent from the business phone (development only) |

### dispatch

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/dispatch` | dispatch.write | Unassigned orders with ranked suggestions and nearby groups |
| POST | `/api/dispatch/assign` | dispatch.write | Apply chosen suggestions after dispatcher confirmation |
| GET | `/api/dispatch/board` | orders.read | A day's work by team and person |

### expenses

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/expenses` | finance.read | Expenses |
| POST | `/api/expenses` | finance.write | Record an expense |
| POST | `/api/expenses/:id/void` | finance.write | Void an expense entered by mistake |

### files

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/files/:id` | session | Download a private file |

### finance

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/finance/integrity` | finance.read | Cross-check stored totals against the ledger |

### flags

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/flags` | settings.read | Feature flags |
| PUT | `/api/flags/:key` | settings.write | Turn a feature on or off |

### fleet

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/fleet/performance` | workforce.read | What each service vehicle did, earned and cost |

### geo

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/geo/view` | session | Map viewport and zones |
| GET | `/api/geo/search` | orders.read | Find a place |
| POST | `/api/geo/parse-link` | orders.read | Read coordinates written in a map link. The link is never opened |
| POST | `/api/geo/locate` | orders.read | Zone, coverage and nearest district of a point |
| POST | `/api/geo/zones` | geo.write | Create a zone |
| POST | `/api/geo/zones/merge` | geo.write | Merge zones into a new one |
| POST | `/api/geo/zones/:id/split` | geo.write | Split a zone along a line |
| PATCH | `/api/geo/zones/:id` | geo.write | Edit a zone or its boundary |
| DELETE | `/api/geo/zones/:id` | geo.write | Delete an unused zone |
| GET | `/api/geo/zones/:id/links` | geo.read | Districts, teams, people and services tied to a zone |
| PUT | `/api/geo/zones/:id/links` | geo.write | Set what belongs to a zone |

### imports

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/imports` | data.import | Import history |
| GET | `/api/imports/template/:kind` | data.import | CSV template |
| POST | `/api/imports/read` | data.import | Read an Excel workbook (raw body) and suggest which column is which |
| POST | `/api/imports/preview` | data.import | Validate a file without writing |
| POST | `/api/imports` | data.import | Import a validated file |
| POST | `/api/imports/:id/rollback` | data.import | Undo an import where it is safe |

### integrations

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/integrations` | settings.read | Integration status |

### invoices

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/invoices` | finance.read | Issued invoices and receipts |
| POST | `/api/invoices` | finance.write | Issue an invoice or receipt PDF |
| POST | `/api/invoices/:id/send` | whatsapp.write | Send an invoice PDF on WhatsApp |

### ledger

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/ledger` | finance.read | Append-only ledger |

### live

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/live` | orders.read | Server-sent events: a revision number that rises with every change |

### lookup

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/lookup/:name` | session | Choices for a reference field |

### loyalty

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/loyalty` | growth.read + flag `loyalty` | Loyalty balances |
| GET | `/api/loyalty/:customer` | growth.read + flag `loyalty` | One loyalty account and its history |
| POST | `/api/loyalty/:customer/redeem` | growth.write + flag `loyalty` | Redeem a reward |
| POST | `/api/loyalty/:customer/adjust` | growth.write + flag `loyalty` | Correct a balance with a reason |

### messages

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/messages/:id/retry` | whatsapp.write | Send a failed message again after a person checked it |

### notifications

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/notifications` | session | Notifications visible to this user |
| POST | `/api/notifications/read` | session | Mark one or all as read |
| GET | `/api/notifications/prefs` | session | Muted categories |
| PUT | `/api/notifications/prefs` | session | Mute or unmute a category |

### ops

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/ops/board` | orders.read | Operations: bookings in three stages with today's totals. Without dates it is today's work |
| GET | `/api/ops/orders/:id` | orders.read | One booking with its history and the source of every automatic step |
| POST | `/api/ops/orders/:id/start` | orders.write | Start washing in one step |
| POST | `/api/ops/orders/:id/finish` | orders.write | The wash is finished. The booking closes only once it is paid |
| POST | `/api/ops/orders/:id/payment` | finance.write | Confirm money received. Without an amount, everything still due |
| POST | `/api/ops/orders/:id/confirm` | orders.write | Agree the arrival time and confirm the booking as far as its details allow |
| POST | `/api/ops/orders/:id/cars` | orders.write | Fill in the type, service or number of cars a conversation left open |
| POST | `/api/ops/orders/:id/plans` | growth.write + flag `subscriptions` | Open the subscriptions asked for on the website and hold their first wash |
| GET | `/api/ops/exceptions` | orders.read | Questions waiting for a person |
| POST | `/api/ops/exceptions/:id` | orders.write | Accept or dismiss a question |

### orders

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/orders` | orders.read | Orders with filters, search, sorting and paging |
| GET | `/api/orders/export.csv` | data.export | Filtered orders as CSV |
| GET | `/api/orders/counts` | orders.read | Order count per status |
| GET | `/api/orders/map` | orders.read | Located orders in stable pages with a count of unlocated visits |
| GET | `/api/orders/calendar` | orders.read | Scheduled orders and closures between two days |
| POST | `/api/orders/quote` | orders.read | Price a selection without saving |
| POST | `/api/orders` | orders.write | Create an order draft |
| GET | `/api/orders/:id` | orders.read | One order with items, history, notes and files |
| PATCH | `/api/orders/:id` | orders.write | Edit details, services, discount or location |
| POST | `/api/orders/:id/status` | orders.write | Move to another status |
| POST | `/api/orders/:id/schedule` | orders.write | Set or change the appointment |
| POST | `/api/orders/:id/assign` | dispatch.write | Assign to a person or team |
| POST | `/api/orders/:id/notes` | orders.write | Add an internal note |
| POST | `/api/orders/:id/credit` | orders.write + flag `subscriptions` | Reserve a subscription wash for one car. It is used when that car has been washed |
| DELETE | `/api/orders/:id/credit/:car` | orders.write | Give a reserved subscription wash back |
| POST | `/api/orders/:id/area` | orders.override | State where a visit is when the map cannot tell, with a reason |
| POST | `/api/orders/:id/exception` | orders.override | Allow a visit with fewer cars than the area needs, or withdraw that |
| GET | `/api/orders/:id/travel-fee` | orders.read | What the trip costs, as a suggestion. It changes nothing |
| PUT | `/api/orders/:id/travel-fee` | orders.travel_fee | Set the travel fee of one booking, with a reason |
| POST | `/api/orders/:id/vehicles/:car` | orders.write | Start or finish washing one car |
| POST | `/api/orders/:id/vehicles/:car/skip` | orders.write | Take a car off the visit, with a reason |
| POST | `/api/orders/:id/media` | orders.write | Upload a before or after photo (raw image body) |

### outstanding

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/outstanding` | finance.read | Orders with money still due |

### payments

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/payments` | finance.read | Payments received |
| POST | `/api/payments` | finance.write | Record money received |
| POST | `/api/payments/:id/refund` | finance.refund | Refund part or all of a payment |

### public

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/public/brand/logo-en.png` | public | The English logo, or the Arabic one while it is missing |
| GET | `/api/public/media/:token` | public | One creative file through a signed link that expires |
| POST | `/api/public/basket` | public | Price a website basket and prepare its WhatsApp message. Nothing is booked until that message arrives |

### reconciliation

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/reconciliation/:day` | finance.read | Expected takings for a day by method |
| POST | `/api/reconciliation/:day` | finance.write | Close a day for one method |

### records

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/records/vehicle_categories` | catalog.read | List vehicle_categories |
| POST | `/api/records/vehicle_categories` | catalog.write | Create vehicle_categories |
| PATCH | `/api/records/vehicle_categories/:id` | catalog.write | Edit vehicle_categories |
| DELETE | `/api/records/vehicle_categories/:id` | catalog.write | Deactivate vehicle_categories |
| GET | `/api/records/service_categories` | catalog.read | List service_categories |
| POST | `/api/records/service_categories` | catalog.write | Create service_categories |
| PATCH | `/api/records/service_categories/:id` | catalog.write | Edit service_categories |
| DELETE | `/api/records/service_categories/:id` | catalog.write | Deactivate service_categories |
| GET | `/api/records/services` | catalog.read | List services |
| POST | `/api/records/services` | catalog.write | Create services |
| PATCH | `/api/records/services/:id` | catalog.write | Edit services |
| DELETE | `/api/records/services/:id` | catalog.write | Deactivate services |
| GET | `/api/records/package_items` | catalog.read | List package_items |
| POST | `/api/records/package_items` | catalog.write | Create package_items |
| PATCH | `/api/records/package_items/:id` | catalog.write | Edit package_items |
| DELETE | `/api/records/package_items/:id` | catalog.write | Delete package_items |
| GET | `/api/records/service_prices` | catalog.read | List service_prices |
| POST | `/api/records/service_prices` | catalog.write | Create service_prices |
| PATCH | `/api/records/service_prices/:id` | catalog.write | Edit service_prices |
| DELETE | `/api/records/service_prices/:id` | catalog.write | Delete service_prices |
| GET | `/api/records/promotions` | growth.read | List promotions |
| POST | `/api/records/promotions` | growth.write | Create promotions |
| PATCH | `/api/records/promotions/:id` | growth.write | Edit promotions |
| DELETE | `/api/records/promotions/:id` | growth.write | Deactivate promotions |
| GET | `/api/records/vehicles` | customers.read | List vehicles |
| POST | `/api/records/vehicles` | customers.write | Create vehicles |
| PATCH | `/api/records/vehicles/:id` | customers.write | Edit vehicles |
| DELETE | `/api/records/vehicles/:id` | customers.write | Deactivate vehicles |
| GET | `/api/records/customer_locations` | customers.read | List customer_locations |
| POST | `/api/records/customer_locations` | customers.write | Create customer_locations |
| PATCH | `/api/records/customer_locations/:id` | customers.write | Edit customer_locations |
| DELETE | `/api/records/customer_locations/:id` | customers.write | Delete customer_locations |
| GET | `/api/records/employees` | workforce.read | List employees |
| POST | `/api/records/employees` | workforce.write | Create employees |
| PATCH | `/api/records/employees/:id` | workforce.write | Edit employees |
| GET | `/api/records/teams` | workforce.read | List teams |
| POST | `/api/records/teams` | workforce.write | Create teams |
| PATCH | `/api/records/teams/:id` | workforce.write | Edit teams |
| DELETE | `/api/records/teams/:id` | workforce.write | Deactivate teams |
| GET | `/api/records/fleet_vehicles` | workforce.read | List fleet_vehicles |
| POST | `/api/records/fleet_vehicles` | workforce.write | Create fleet_vehicles |
| PATCH | `/api/records/fleet_vehicles/:id` | workforce.write | Edit fleet_vehicles |
| GET | `/api/records/fleet_maintenance` | workforce.read | List fleet_maintenance |
| POST | `/api/records/fleet_maintenance` | workforce.write | Create fleet_maintenance |
| PATCH | `/api/records/fleet_maintenance/:id` | workforce.write | Edit fleet_maintenance |
| GET | `/api/records/work_breaks` | workforce.read | List work_breaks |
| POST | `/api/records/work_breaks` | workforce.write | Create work_breaks |
| PATCH | `/api/records/work_breaks/:id` | workforce.write | Edit work_breaks |
| DELETE | `/api/records/work_breaks/:id` | workforce.write | Delete work_breaks |
| GET | `/api/records/geo_rules` | geo.read | List geo_rules |
| POST | `/api/records/geo_rules` | geo.write | Create geo_rules |
| PATCH | `/api/records/geo_rules/:id` | geo.write | Edit geo_rules |
| DELETE | `/api/records/geo_rules/:id` | geo.write | Deactivate geo_rules |
| GET | `/api/records/team_members` | workforce.read | List team_members |
| POST | `/api/records/team_members` | workforce.write | Create team_members |
| PATCH | `/api/records/team_members/:id` | workforce.write | Edit team_members |
| DELETE | `/api/records/team_members/:id` | workforce.write | Delete team_members |
| GET | `/api/records/employee_schedules` | workforce.read | List employee_schedules |
| POST | `/api/records/employee_schedules` | workforce.write | Create employee_schedules |
| PATCH | `/api/records/employee_schedules/:id` | workforce.write | Edit employee_schedules |
| DELETE | `/api/records/employee_schedules/:id` | workforce.write | Delete employee_schedules |
| GET | `/api/records/employee_availability` | workforce.read | List employee_availability |
| POST | `/api/records/employee_availability` | workforce.write | Create employee_availability |
| PATCH | `/api/records/employee_availability/:id` | workforce.write | Edit employee_availability |
| DELETE | `/api/records/employee_availability/:id` | workforce.write | Delete employee_availability |
| GET | `/api/records/districts` | geo.read | List districts |
| POST | `/api/records/districts` | geo.write | Create districts |
| PATCH | `/api/records/districts/:id` | geo.write | Edit districts |
| DELETE | `/api/records/districts/:id` | geo.write | Deactivate districts |
| GET | `/api/records/operating_regions` | geo.read | List operating_regions |
| POST | `/api/records/operating_regions` | geo.write | Create operating_regions |
| PATCH | `/api/records/operating_regions/:id` | geo.write | Edit operating_regions |
| GET | `/api/records/closures` | orders.read | List closures |
| POST | `/api/records/closures` | settings.write | Create closures |
| PATCH | `/api/records/closures/:id` | settings.write | Edit closures |
| DELETE | `/api/records/closures/:id` | settings.write | Delete closures |
| GET | `/api/records/recurring_bookings` | orders.read + flag `recurring_bookings` | List recurring_bookings |
| POST | `/api/records/recurring_bookings` | orders.write + flag `recurring_bookings` | Create recurring_bookings |
| PATCH | `/api/records/recurring_bookings/:id` | orders.write + flag `recurring_bookings` | Edit recurring_bookings |
| DELETE | `/api/records/recurring_bookings/:id` | orders.write + flag `recurring_bookings` | Deactivate recurring_bookings |
| GET | `/api/records/incidents` | orders.read | List incidents |
| POST | `/api/records/incidents` | orders.write | Create incidents |
| PATCH | `/api/records/incidents/:id` | orders.write | Edit incidents |
| GET | `/api/records/quick_replies` | whatsapp.read | List quick_replies |
| POST | `/api/records/quick_replies` | whatsapp.write | Create quick_replies |
| PATCH | `/api/records/quick_replies/:id` | whatsapp.write | Edit quick_replies |
| DELETE | `/api/records/quick_replies/:id` | whatsapp.write | Deactivate quick_replies |
| GET | `/api/records/message_templates` | whatsapp.read | List message_templates |
| POST | `/api/records/message_templates` | settings.write | Create message_templates |
| PATCH | `/api/records/message_templates/:id` | settings.write | Edit message_templates |
| DELETE | `/api/records/message_templates/:id` | settings.write | Deactivate message_templates |
| GET | `/api/records/expense_categories` | finance.read | List expense_categories |
| POST | `/api/records/expense_categories` | finance.write | Create expense_categories |
| PATCH | `/api/records/expense_categories/:id` | finance.write | Edit expense_categories |
| DELETE | `/api/records/expense_categories/:id` | finance.write | Deactivate expense_categories |
| GET | `/api/records/suppliers` | inventory.read + flag `inventory` | List suppliers |
| POST | `/api/records/suppliers` | inventory.write + flag `inventory` | Create suppliers |
| PATCH | `/api/records/suppliers/:id` | inventory.write + flag `inventory` | Edit suppliers |
| DELETE | `/api/records/suppliers/:id` | inventory.write + flag `inventory` | Deactivate suppliers |
| GET | `/api/records/inventory_items` | inventory.read + flag `inventory` | List inventory_items |
| POST | `/api/records/inventory_items` | inventory.write + flag `inventory` | Create inventory_items |
| PATCH | `/api/records/inventory_items/:id` | inventory.write + flag `inventory` | Edit inventory_items |
| DELETE | `/api/records/inventory_items/:id` | inventory.write + flag `inventory` | Deactivate inventory_items |
| GET | `/api/records/equipment` | inventory.read + flag `inventory` | List equipment |
| POST | `/api/records/equipment` | inventory.write + flag `inventory` | Create equipment |
| PATCH | `/api/records/equipment/:id` | inventory.write + flag `inventory` | Edit equipment |
| GET | `/api/records/maintenance_records` | inventory.read + flag `inventory` | List maintenance_records |
| POST | `/api/records/maintenance_records` | inventory.write + flag `inventory` | Create maintenance_records |
| PATCH | `/api/records/maintenance_records/:id` | inventory.write + flag `inventory` | Edit maintenance_records |
| GET | `/api/records/subscription_plans` | growth.read + flag `subscriptions` | List subscription_plans |
| POST | `/api/records/subscription_plans` | growth.write + flag `subscriptions` | Create subscription_plans |
| PATCH | `/api/records/subscription_plans/:id` | growth.write + flag `subscriptions` | Edit subscription_plans |
| DELETE | `/api/records/subscription_plans/:id` | growth.write + flag `subscriptions` | Deactivate subscription_plans |
| GET | `/api/records/rewards` | growth.read + flag `loyalty` | List rewards |
| POST | `/api/records/rewards` | growth.write + flag `loyalty` | Create rewards |
| PATCH | `/api/records/rewards/:id` | growth.write + flag `loyalty` | Edit rewards |
| DELETE | `/api/records/rewards/:id` | growth.write + flag `loyalty` | Deactivate rewards |
| GET | `/api/records/campaigns` | growth.read | List campaigns |
| POST | `/api/records/campaigns` | growth.write | Create campaigns |
| PATCH | `/api/records/campaigns/:id` | growth.write | Edit campaigns |
| GET | `/api/records/report_definitions` | reports.read + flag `scheduled_reports` | List report_definitions |
| POST | `/api/records/report_definitions` | reports.write + flag `scheduled_reports` | Create report_definitions |
| PATCH | `/api/records/report_definitions/:id` | reports.write + flag `scheduled_reports` | Edit report_definitions |
| DELETE | `/api/records/report_definitions/:id` | reports.write + flag `scheduled_reports` | Delete report_definitions |

### referrals

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/referrals` | growth.read + flag `referrals` | Referrals |
| POST | `/api/referrals` | growth.write + flag `referrals` | Record that a customer was referred |

### refunds

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/refunds` | finance.read | Refunds |

### reports

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/reports` | reports.read | Generated reports |
| POST | `/api/reports` | reports.write | Generate a report now |
| GET | `/api/reports/:id` | reports.read | One report |
| GET | `/api/reports/:id/csv` | reports.read | Report as CSV |

### roles

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/roles` | users.manage | Roles and their permissions |
| POST | `/api/roles` | users.manage | Create a custom role |
| PUT | `/api/roles/:id` | users.manage | Change a role's permissions |

### routes

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/routes/compare` | dispatch.write | Compare stop orders for a day or a chosen list |
| GET | `/api/routes` | orders.read | Saved route plans for a day |
| POST | `/api/routes` | dispatch.write | Save a route plan |
| DELETE | `/api/routes/:id` | dispatch.write | Delete a route plan |

### search

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/search` | session | Search orders, customers and invoices |

### security

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/security/overview` | audit.read | Sign-ins, failures and active sessions |
| POST | `/api/security/sign-out/:user` | users.manage | End every session of a user |

### settings

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/settings` | settings.read | Business settings and which ones the owner confirmed |
| PUT | `/api/settings` | settings.write | Save settings |

### stock

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/stock/movements` | inventory.read + flag `inventory` | Stock history |
| POST | `/api/stock/movements` | inventory.write + flag `inventory` | Use, allocate, return, write off or correct stock |
| POST | `/api/stock/purchases` | inventory.write + flag `inventory` | Receive goods and optionally book the expense |
| GET | `/api/stock/alerts` | inventory.read + flag `inventory` | Low stock, due maintenance and team stock |

### subscriptions

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/subscriptions` | growth.read + flag `subscriptions` | Subscriptions |
| GET | `/api/subscriptions/:id` | growth.read + flag `subscriptions` | One subscription with its credit history |
| POST | `/api/subscriptions` | growth.write + flag `subscriptions` | Sell a plan |
| POST | `/api/subscriptions/:id/renew` | growth.write + flag `subscriptions` | Renew for another term |
| POST | `/api/subscriptions/:id/cancel` | growth.write + flag `subscriptions` | Cancel |

### system

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/system/health` | system.read | System health |
| POST | `/api/system/retry` | settings.write | Retry a failed background item |
| POST | `/api/system/backup` | settings.write | Start a backup now |
| GET | `/api/system/backups` | system.read | Backups on file |

### team

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/team/day` | team.portal | My work for a day |
| GET | `/api/team/upcoming` | team.portal | My next two weeks and recent completed work |
| GET | `/api/team/orders/:id` | team.portal | One of my orders |
| POST | `/api/team/orders/:id/accept` | team.portal | Accept an assignment |
| POST | `/api/team/orders/:id/advance` | team.portal | Move my order one step forward. Repeating a step is safe |
| POST | `/api/team/orders/:id/vehicles/:car` | team.portal | Start or finish washing one car of my order |
| POST | `/api/team/orders/:id/media` | team.portal | Upload a photo for my order |
| POST | `/api/team/orders/:id/notes` | team.portal | Add a note |
| POST | `/api/team/orders/:id/incident` | team.portal | Report a problem |
| POST | `/api/team/orders/:id/payment` | team.portal | Record money collected on site, up to the amount due |
| POST | `/api/team/orders/:id/start` | team.portal | Start washing my order |
| POST | `/api/team/orders/:id/finish` | team.portal | My order is washed. It closes once it is paid |
| POST | `/api/team/attendance` | team.portal | Check in or out |

### users

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/users` | users.manage | Users |
| POST | `/api/users` | users.manage | Add a user. The temporary password is shown once |
| GET | `/api/users/gate` | users.manage | Who would get no login code from Cloudflare Access |
| POST | `/api/users/:id/gate` | users.manage | Allow this person's email in Cloudflare Access, so a login code reaches them |
| PATCH | `/api/users/:id` | users.manage | Change roles, employee link or access |
| POST | `/api/users/:id/reset` | users.manage | Issue a new temporary password |
| DELETE | `/api/users/:id` | users.manage | Delete a user: the login and email are erased, past records keep the name |

### whatsapp

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/whatsapp/connect` | settings.write | Owner only: WhatsApp Business app onboarding readiness |
| POST | `/api/whatsapp/connect/start` | settings.write | Start one owner-bound WhatsApp signup |
| POST | `/api/whatsapp/connect/finish` | settings.write | Verify the configured business number and subscribe to Meta events |
| POST | `/api/whatsapp/connect/sync` | settings.write | Owner only: ask Meta again for old chats when the first request failed |
| GET | `/api/whatsapp/insights` | whatsapp.read | What customers ask for in the chats, read by fixed rules |
| GET | `/api/whatsapp/agents` | whatsapp.read | People who can take conversations |

## Default roles

| Permission | owner | administrator | operations_manager | dispatcher | customer_support | finance_manager | employee | analyst |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| dashboard.read | ● | ● | ● | ● |  | ● |  | ● |
| orders.read | ● | ● | ● | ● | ● | ● |  |  |
| orders.write | ● | ● | ● | ● | ● |  |  |  |
| orders.override | ● | ● | ● |  |  |  |  |  |
| dispatch.write | ● | ● | ● | ● |  |  |  |  |
| customers.read | ● | ● | ● | ● | ● | ● |  |  |
| customers.write | ● | ● | ● |  | ● |  |  |  |
| customers.merge | ● | ● | ● |  |  |  |  |  |
| data.export | ● | ● |  |  |  |  |  |  |
| data.erase | ● |  |  |  |  |  |  |  |
| data.import | ● | ● |  |  |  |  |  |  |
| whatsapp.read | ● | ● | ● | ● | ● |  |  |  |
| whatsapp.write | ● | ● | ● | ● | ● |  |  |  |
| geo.read | ● | ● | ● | ● |  | ● |  | ● |
| geo.write | ● | ● | ● |  |  |  |  |  |
| workforce.read | ● | ● | ● | ● |  | ● |  |  |
| workforce.write | ● | ● | ● |  |  |  |  |  |
| finance.read | ● | ● |  |  |  | ● |  |  |
| finance.write | ● | ● |  |  |  | ● |  |  |
| finance.refund | ● | ● |  |  |  | ● |  |  |
| catalog.read | ● | ● | ● | ● | ● | ● |  |  |
| catalog.write | ● | ● |  |  |  |  |  |  |
| analytics.read | ● | ● | ● |  |  | ● |  | ● |
| inventory.read | ● | ● | ● |  |  | ● |  |  |
| inventory.write | ● | ● | ● |  |  |  |  |  |
| growth.read | ● | ● | ● |  |  |  |  |  |
| growth.write | ● | ● |  |  |  |  |  |  |
| ai.use | ● | ● | ● |  |  |  |  |  |
| ai.approve | ● |  |  |  |  |  |  |  |
| ai.manage | ● |  |  |  |  |  |  |  |
| orders.travel_fee | ● | ● | ● |  |  |  |  |  |
| reports.read | ● | ● | ● |  |  | ● |  | ● |
| reports.write | ● | ● |  |  |  | ● |  |  |
| settings.read | ● | ● |  |  |  |  |  |  |
| settings.write | ● | ● |  |  |  |  |  |  |
| users.manage | ● | ● |  |  |  |  |  |  |
| audit.read | ● | ● |  |  |  |  |  |  |
| system.read | ● | ● |  |  |  |  |  |  |
| team.portal | ● | ● |  |  |  |  | ● |  |
