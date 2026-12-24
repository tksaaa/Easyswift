# Secret scan

| Tool | Scope | Result |
|---|---|---|
| Gitleaks 8.30.1 (checksum compared with the published one) | `apps`, `packages`, `scripts`, `docs`, `infrastructure`, `.github` | 0 |
| Gitleaks | `tests` | 2, both invented keys (below) |
| Gitleaks | Built files, `dist/web` | 0 |
| `npm run scan:secrets` | 319 files git would commit | 0 |
| Search of the built files for secret names | `dist/web`, `dist/storefront` | Two names, inside help text shown to the owner. No value |

**No real secret was found**, so none needs to be revoked because of this audit.

The hits are test keys made up for the tests: two sample keys in `tests/integration/ai.test.ts` and one in `vitest.config.ts`. The last decodes to words that say it is only for tests. They open nothing. They were not hidden from the scanner; they are listed here instead.

TruffleHog was not run. GitHub's own secret scanning and push protection are on.

## If a secret is ever found

Treat it as stolen: revoke it at the provider, create a new one, store it with `wrangler secret put`, check the provider's log since the date of the commit, then remove it from the code. Removing it from the history comes last, needs the owner's agreement, and does not replace the revocation.
