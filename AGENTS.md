# Rules for anyone changing this repository

People and coding agents follow the same rules. Resume work from [docs/IMPLEMENTATION_TRACKER.md](docs/IMPLEMENTATION_TRACKER.md).

## Never

- Commit secrets, tokens, real customer data or real phone numbers of customers. The repository is public.
- Deploy, change DNS, or touch a live WhatsApp, Meta or Cloudflare account without the owner's explicit approval.
- Use unofficial WhatsApp automation. Only Meta's Cloud API is allowed.
- Invent prices, services, reviews, customer counts, zone boundaries, statistics or test results.
- Redraw, recolour or distort the logo in `apps/web/public/brand`.
- Disable a test, a TypeScript error or a security check to make something pass.
- Give the AI agent a tool that sends, publishes, spends or changes business records without going through the approval service, or that can do more than the person who asked.
- Start agent work from a schedule. A person starts every task.
- Add another hosting or database provider, or a paid service, without the owner's approval.

## Conventions

- **Money** is whole fils in columns ending `_minor`. Percentages are basis points (`_bp`). Never use floating point for money.
- **Time** is Unix milliseconds. A "day" is a Dubai calendar day; use `packages/shared/src/time.ts`.
- **Endpoints** are declared through `router()` in `apps/worker/src/http.ts`, with a permission, a summary and a Zod schema. An endpoint cannot exist without a permission. Run `npm run docs:generate` after changing one.
- **Object access** is checked in the service, not only by role. Field staff reach only their own orders.
- **Repeats must be harmless.** Anything that creates money, orders, credits, stock or messages takes an idempotency key.
- **Append-only tables** (ledger, history, audit, consent, stock and loyalty movements) are protected by triggers. Correct them with a new row.
- **Text** goes in `packages/shared/src/i18n.ts` or `i18n-ui.ts` in both languages. A unit test fails if a key is missing.
- **Layout** uses logical CSS (`ms-`, `pe-`, `start`, `end`), so it works in both directions.
- **Colours** come from the theme variables in `apps/web/src/styles.css` and `apps/web/public/site.css`. Check all four themes.
- **Logs and notifications** carry ids and counts, never names, phones, addresses or message text.
- **Agent tools** are declared in `apps/worker/src/ai`, with a permission, a risk level and a schema. Provider calls hold budget first. See [docs/AI_SECURITY.md](docs/AI_SECURITY.md).
- **Database changes**: edit `packages/database/src/schema.ts`, run `npm run db:generate`, never edit an applied migration.

## Before you commit

```sh
npm run typecheck && npm run lint && npm test && npm run scan:secrets
npm run docs:generate -- --check
npm run build:web && npm run test:e2e      # when screens or flows changed
```

Say what you ran and what you did not. A mocked integration is reported as mocked.
