# Testing

All data is invented. Email addresses end in `.test`. No test touches a real account.

| Layer | Tool | Proves |
|---|---|---|
| Unit | Vitest | Pricing, statuses, phones, Dubai time, polygons, forecasting, CSV, translations, roles |
| Integration | Vitest in the Workers runtime | The real Worker with D1, R2 and Queues: money, bookings, WhatsApp, permissions, privacy, jobs, the AI agent |
| Browser | Playwright | Whole journeys on desktop and phone, both languages, all themes, broken connection, broken provider |
| Accessibility | axe | WCAG A and AA rules on the main screens |
| Visual | `scripts/visual-qa.mjs` | Every screen photographed in 12 variants, checked for overflow, missing text and console errors, then viewed |
| Recovery | `scripts/verify-restore.mjs` | A backup really loads |
| Growth | `scripts/load-check.mjs` | Heavy screens still answer with years of data |
| Scans | `scan:secrets`, `npm audit` | No secrets, no known serious vulnerability |

Results, with counts and dates, are only in [FINAL_IMPLEMENTATION_REPORT.md](FINAL_IMPLEMENTATION_REPORT.md).

## Growth check, 24 December 2026

One laptop, local runtime. 5,453 customers, 38,394 orders, 31,914 payments. These numbers do not predict Cloudflare's speed.

Medians of seven requests, from `scripts/load-check.mjs`. "Before" was measured while other tests ran, "after" on an idle machine, so only the large differences mean something.

| Screen | Before | After |
|---|---|---|
| Dashboard figures | 18.8 s | 1.8 s |
| Customer segments | 1.7 s | 1.5 s |
| Orders, search without a match | 0.52 s | 0.39 s |
| Map, 30 days | 0.55 s | 0.43 s |
| Books check | 0.40 s | 0.37 s |
| Forecast | 0.32 s | 0.22 s |
| Orders, first page | 0.29 s | 0.12 s |
| 50 order lists at once | 12.0 s | 3.2 s |

The first run found a join that read every order once per employee. It was rewritten and two indexes were added. The new date index then slowed the forecast and the search, which read most orders anyway; those two now skip it.

The script still ends with a failure code, because the dashboard and customer segments exceed its one-second limit. They are the next candidates for a nightly summary table. Only 3,204 messages existed, so the inbox was not tested at size.

## The agent

`tests/integration/ai.test.ts` runs the owner's scenarios A to L. The providers, search, Instagram, TikTok and WhatsApp are stand-ins that check what they receive, so these tests prove our side only. `tests/e2e/agent.spec.ts` does the same journeys in a browser with the built-in analyst.

Also tested: no budget, two tasks racing for the last money, a provider that fails or never answers, an approval that is changed, expired, used twice or given by the wrong person, a post whose result is unknown, a hostile web page and file, private addresses in links, and a person without permission.

## WhatsApp-first work

`tests/integration/security.test.ts` tries to break in: every role on every endpoint outside its rights, sessions, limits, other origins, hostile text and files, webhooks and money. `tests/unit/security.test.ts` guards the settings, the workflows and the build. Results: [security/SECURITY_TEST_RESULTS.md](security/SECURITY_TEST_RESULTS.md).

`tests/integration/automation.test.ts` runs the owner's scenarios: one conversation to one booking, an agreed arrival time, two bookings that both fit, a payment claimed by a customer, a payment stated by staff, a repeated message, an edited website message, a used request number, and old chats that must not create work. `tests/e2e/operations.spec.ts` repeats the main journey in a browser with two people signed in. Every WhatsApp event is invented and signed by the test.

## Failure cases covered

Repeated messages, orders, payments and credits. Bad coordinates. Missing locations. WhatsApp down. Failed jobs and retries. Forbidden access. A crew phone that loses its connection. Wrong files. Two bookings for one time. Map, routing and AI failures. Bad import files. A stolen or altered token. Hostile text in a message.

## Not covered by any test

- OpenAI, Anthropic, Gemini, Brave, Instagram and TikTok with real accounts
- How good a real model's answers are in Gulf Arabic
- Meta, Cloudflare Access, Workers AI, a road-routing provider and custom domains with real accounts
- Real phones: iPhone Safari, printing, installing the portal
- A screen reader used by a person
- Load on Cloudflare's network
- A security test by an outside party

## Adding tests

Rules go to unit tests. Anything with SQL goes to integration tests. Add a browser test only for a journey. A fixed bug gets a test that failed before the fix.
