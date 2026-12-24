# Product requirements

EasySwift replaces scattered WhatsApp chats, paper and spreadsheets with one system for a mobile car wash.

## Who it is for

| Person | Needs |
|---|---|
| Customer | Book over WhatsApp, share a location, know what is offered |
| Dispatcher | See every order on a map and give it to a free crew |
| Customer support | Answer WhatsApp and turn messages into bookings |
| Crew member | Know the next job, navigate, record steps, photos and cash on a phone |
| Finance | Record money, close the day, issue documents |
| Owner | See what earns, where demand is, and what to fix; ask the agent to analyse, write and design |

## What the product does

| Area | Capabilities | Where |
|---|---|---|
| Overview | Dashboard, live operations, daily summary, notifications | `/app/overview`, `/live`, `/daily`, `/notifications` |
| Orders | Up to 20 cars in one visit. Create, price, schedule, assign, track, cancel; calendar; recurring bookings | `/app/orders…` |
| Dispatch | Suggested crews, grouped nearby orders, route planning | `/app/dispatch`, `/routes` |
| WhatsApp | Inbox, drafts from messages, templates, quick replies, delivery state | `/app/whatsapp…` |
| Customers | Profiles, vehicles, locations, segments, retention, duplicates, loyalty, subscriptions | `/app/customers…` |
| Geography | Operations map, heatmap, districts, coverage, zones, profitability | `/app/map`, `/geo…` |
| Workforce | Employees, teams, service vehicles, schedules, attendance, performance | `/app/workforce…` |
| Finance | Payments, refunds, expenses, outstanding, invoices, reconciliation, profitability | `/app/finance…` |
| Analytics | Orders, customers, areas, forecast, marketing, reports | `/app/analytics…` |
| AI agent | Chat, plans, approvals, creative studio, memory, knowledge, connected accounts, costs, log | `/app/ai…` |
| Inventory | Materials, equipment, suppliers, maintenance, alerts | `/app/inventory…` |
| Administration | Settings, services and prices, users and roles, imports, audit, integrations, health | `/app/admin…` |
| Field portal | Today's jobs, steps, photos, notes, incidents, cash, attendance | `/team` |
| Public website | Nine pages in two languages, WhatsApp booking, four themes | `/`, `/en` |

## Switched off until the owner decides

Feature flags in Administration. Anything that messages customers or changes commercial terms starts off: loyalty, referrals, marketing campaigns, booking reminders, AI help in WhatsApp and report delivery. The monthly package, forecasting, scheduled reports, inventory, recurring drafts and the AI agent are on. The agent spends nothing until a provider and a budget are set.

## Deliberately not included

- Online card payment. Staff record money they received; a provider needs a contract first. The code has a place for it.
- Continuous GPS tracking of employees.
- Automatic replies to customers. A person sends every reply.
- An agent that starts work by itself, publishes on a schedule or contacts customers without approval.
- Native mobile apps. The field portal is an installable web app.
- Reading old WhatsApp chats. Only officially supported history may be imported.
