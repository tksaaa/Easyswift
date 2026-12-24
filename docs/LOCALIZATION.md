# Languages

Arabic is the default and is right-to-left. English is complete.

- Interface text lives in `packages/shared/src/i18n.ts` and `i18n-ui.ts` as `[English, Arabic]` pairs. A unit test fails when a key used by a screen is missing in either.
- Error codes from the API become sentences in `apps/web/src/lib/errors.ts`.
- Records people see (services, zones, districts, plans) have `name_ar` and `name_en`.
- Each user's language is saved with their account. Each customer has a preferred language, which chooses the reply, template and invoice language.
- The website uses `/` for Arabic and `/en` for English, with `hreflang` links.

## Formats

| Item | Format |
|---|---|
| Numbers | Western digits in both languages, so amounts match invoices and phones |
| Money | AED with two decimals, from whole fils |
| Dates and times | Asia/Dubai, always |
| Phones | Stored as `+971…`, always shown left-to-right |

Customers may write Arabic digits; they are understood.

## PDF

Arabic is shaped with embedded Plex fonts. Invoices and reports were rendered in both languages and checked by eye.

## Tone

Simple modern Arabic that people in the UAE use at work. A native speaker from the business should read the site and the message templates before launch.
