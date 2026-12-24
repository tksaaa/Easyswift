# EasySwift | إيزي سويفت

A bilingual (Arabic and English) operating system for a mobile car wash that serves Al Khaznah to Al Ain, UAE. One Cloudflare Worker serves four things:

| Part | Path in development | Who uses it |
|---|---|---|
| Public website | `/` and `/en` | Customers |
| Operations dashboard | `/app` | Office staff |
| Field team portal (installable) | `/team` | Washing crews |
| API and WhatsApp webhook | `/api` | The apps and Meta |

**Status:** built and tested locally. Nothing has been deployed, and no live account (WhatsApp, Cloudflare, payments) has been connected. See [docs/FINAL_IMPLEMENTATION_REPORT.md](docs/FINAL_IMPLEMENTATION_REPORT.md) for the evidence and [docs/OWNER_ACTIONS.md](docs/OWNER_ACTIONS.md) for what the owner has to do.

## Run it

Needs Node.js 22 or newer.

```sh
npm ci
cp .dev.vars.example .dev.vars      # then put 24+ random characters in BOOTSTRAP_TOKEN
npm run dev                         # http://localhost:8787
```

Open `/app`. The first visit asks for the bootstrap token and creates the owner account.

To explore with invented data instead, use the separate test server:

```sh
npm run build:web
node scripts/local-server.mjs       # http://localhost:8788, its own database folder
```

In a second terminal:

```sh
SEED_URL=http://localhost:8788 SEED_PERSIST=.wrangler/e2e \
BOOTSTRAP_TOKEN=test-only-token-for-local-browsers SEED_PASSWORD=choose-a-password npm run seed:dev
```

The seed refuses to run against anything but localhost.

## Commands

| Command | Does |
|---|---|
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm run test:unit`, `npm run test:integration`, `npm test` | Rules, then the real Worker with D1, R2 and Queues in a local runtime |
| `npm run build:web && npm run test:e2e` | Browser tests on their own server and database |
| `npm run test:restore` | Backs up the running local test server and restores it into an empty database |
| `npm run scan:secrets`, `npm run scan:deps` | Secret and dependency scans |
| `npm run docs:generate` | Rebuilds the API and database documents |
| `npm run build` | Production build. Uploads nothing |

`vite build` empties `dist/web`. Stop a running local server before building, then start it again.

## Layout

```
apps/worker      API, WhatsApp, background jobs, reports, public site
apps/web         Dashboard and field portal (React)
packages/shared  Rules used by both sides: pricing, statuses, permissions, settings, translations
packages/database  Drizzle schema
migrations       D1 migrations
infrastructure   Template for staging and production
scripts          Seed, restore drill, scans, visual checks, config rendering
tests            unit, integration, e2e
docs             Everything else
```

## Documents

- Product: [requirements](docs/PRODUCT_REQUIREMENTS.md), [business rules](docs/BUSINESS_REQUIREMENTS.md), [screens](docs/UI_UX_SPECIFICATION.md), [design system and themes](docs/DESIGN_SYSTEM.md), [languages](docs/LOCALIZATION.md), [metric definitions](docs/METRICS.md)
- Engineering: [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE_SCHEMA.md), [API](docs/API_SPECIFICATION.md), [testing](docs/TESTING_STRATEGY.md), [rules for contributors](AGENTS.md)
- Domains: [WhatsApp](docs/WHATSAPP_INTEGRATION.md), [geography](docs/GEOGRAPHIC_ARCHITECTURE.md), [coverage](docs/SERVICE_COVERAGE.md), [area analytics](docs/GEOGRAPHIC_INTELLIGENCE.md), [dispatch](docs/SMART_DISPATCH.md), [money](docs/FINANCIAL_INTEGRITY.md), [AI](docs/AI_SAFETY.md), [imports](docs/DATA_IMPORT.md)
- Security: [controls and privacy](docs/SECURITY_AND_PRIVACY.md), [threats](docs/THREAT_MODEL.md), [retention](docs/DATA_RETENTION.md)
- Operations: [deployment](docs/CLOUDFLARE_DEPLOYMENT.md), [backup](docs/BACKUP_AND_RECOVERY.md), [monitoring](docs/OBSERVABILITY.md), [costs](docs/INFRASTRUCTURE_COSTS.md), [outside services](docs/EXTERNAL_DEPENDENCIES.md)
- Status: [roadmap](docs/IMPLEMENTATION_ROADMAP.md), [tracker](docs/IMPLEMENTATION_TRACKER.md), [readiness](docs/PRODUCTION_READINESS.md), [owner actions](docs/OWNER_ACTIONS.md), [final report](docs/FINAL_IMPLEMENTATION_REPORT.md)
