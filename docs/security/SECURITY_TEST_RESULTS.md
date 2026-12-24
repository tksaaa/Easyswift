# Test results

24 December 2026, on the owner's Windows computer. Invented data only.

| Check | Result |
|---|---|
| Unit and integration tests | 303 of 303, 13 files |
| The same, repeated | 25 further full runs, all passed. See the note |
| Browser tests | 44 of 44 |
| Types, lint | Clean |
| Production build, dry run of both Workers | Passed |
| Schema and migrations agree | Yes |
| `npm audit` | 0 |
| Secret scan, files and history | 0 |
| Restore drill | 122 tables, 4,515 rows, all match |

**Note.** One full run had a single failing test. Its name was not kept, and it never returned: 18 more runs passed as they were, 7 of them with every processor core busy. One test waited only a second for background work; it now waits longer, and the 25 runs above came after that. The cause is likely but not proven.

## Security tests before and after

`tests/integration/security.test.ts`: 39 tests. On the code before the fixes 17 failed and 22 passed. After: 39 passed. An earlier count of 21 failures included four caused by the tests themselves, which booked the same crew twice; they were corrected before this comparison.

## What the required list maps to

| Required test | Where |
|---|---|
| Admin and API without sign-in, both escalations, reading others' records | security, access, operations |
| Invalid, expired and revoked sessions, guessing, fixation | security, access |
| Limits, CORS, CSRF, headers | security |
| Stored, reflected and DOM script; SQL; formula; path; SSRF | security, access, ai |
| Hostile uploads, private files | security, access |
| Bad signatures, repeated webhooks, live updates without rights | security, whatsapp, automation |
| Repeated payments, forbidden money changes | security, operations |
| Prompt injection, tool bypass, approval replay, budget, sending and publishing | ai |
| Secrets, debug in production, source maps, pinned actions | unit security, scans |

## Not run

TruffleHog, an outside penetration test, attacks on a real AI model, anything against real Meta accounts, load on production, a restore on Cloudflare, the new CI steps on GitHub.
