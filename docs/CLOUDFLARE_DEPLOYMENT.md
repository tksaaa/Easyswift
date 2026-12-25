# Deployment

## Public release, 24 December 2026

The owner authorized deployment. [easyswift.online](https://easyswift.online) runs the standalone public Worker with D1. The www host redirects to the same path on the main site. Only the public renderer and an allowlist of assets are reachable. All nine migrations applied. The public flag is on. See [live checks](audit/evidence/public-https.json).

To reproduce this release, use authorized Wrangler credentials, set D1_DATABASE_ID locally to the existing production binding and run these commands at the repository root. Keep generated configuration out of Git. Check pending migrations separately and retain the last working Worker version for rollback.

```sh
node scripts/public-config.mjs
npx wrangler deploy --dry-run --config wrangler.storefront.jsonc
npx wrangler deploy --config wrangler.storefront.jsonc
```

## Office release, 24 December 2026

The owner authorized the office on the domain. A second Worker, `easyswift-production-office`, serves `app.easyswift.online` and `team.easyswift.online`. It shares the production database with the storefront and owns the queues, the schedules and the two private R2 buckets. The storefront Worker is unchanged.

Both hosts are behind one Cloudflare Access application that allows only the owner. The first owner exists and `needs_setup` is false, so no bootstrap token is set. Not done yet: a restore drill from a live backup, `api.easyswift.online` (needed for the WhatsApp webhook), `CREDENTIALS_KEY`, and staging.

Access emails a login code only to addresses its policy names; others see "code sent" but get nothing. With `ACCESS_ACCOUNT_ID` in the configuration and the secret `ACCESS_API_TOKEN` (an API token with only **Access: Apps and Policies: Edit**), the office does this itself: adding a person allows their email, and switching off or deleting them removes it. It edits the one policy that already lists emails, changes nothing else in it, and never empties it. The users screen shows who would get no code.

Without that token, to add a member of staff: add their email to the Access policy, then create the user in the office with the same email. To remove one: delete the user in the office and take their email out of the Access policy.

```sh
export D1_DATABASE_ID=…  ACCESS_TEAM_DOMAIN=…  ACCESS_AUD=…
npm run build:web
node scripts/render-config.mjs production --office    # writes wrangler.production-office.jsonc, ignored by git
npx wrangler deploy --dry-run --config wrangler.production-office.jsonc
npx wrangler deploy --config wrangler.production-office.jsonc
```

Do not deploy without `--office` while the storefront Worker holds the public hosts.

## Shape

| Host | Serves | Behind Access |
|---|---|---|
| `easyswift.online` and `www` | Public site | No |
| `app.easyswift.online` | Dashboard, with the agent at `/ai` | Yes |
| `team.easyswift.online` | Crew portal | Yes |
| `api.easyswift.online` | WhatsApp webhook and public endpoints | No. Signed instead |

Staging uses `staging.`, `staging-app.`, `staging-team.` and `staging-api.` on the same domain. These are single-level names, so the free certificate covers them.

Attaching a custom domain **creates DNS records**. If the domain already serves a site or email, check the existing records first. Only the names above are touched.

## 1. Plan and resources

Workers **Paid** is needed: password hashing takes more CPU than the free plan gives. Then, for each environment (`staging`, later `production`):

```sh
npx wrangler login
npx wrangler d1 create easyswift-staging            # keep the database_id
npx wrangler r2 bucket create easyswift-staging-media
npx wrangler r2 bucket create easyswift-staging-backups
npx wrangler queues create easyswift-staging-jobs
npx wrangler queues create easyswift-staging-ai
npx wrangler queues create easyswift-staging-dlq
```

Keep both buckets private: no public domain and no `r2.dev` address.

## 2. Access

Zero Trust › Access › Applications › Self-hosted:

1. Create **one application** with both hosts, `app.…` and `team.…`. One application gives one audience tag, which the Worker expects.
2. Policy: allow the staff's email addresses. Require a second factor.
3. Do **not** add the production public host or any API host. Meta could not reach the webhook. For staging, make a second application for `staging.easyswift.online`, so that outsiders cannot see it.
4. Copy the audience tag and the team domain (`name.cloudflareaccess.com`).

A user's email in EasySwift must equal the email used in Access.

## 3. Configuration

```sh
export D1_DATABASE_ID=…  ACCESS_TEAM_DOMAIN=…  ACCESS_AUD=…
node scripts/render-config.mjs staging      # writes wrangler.staging.jsonc, ignored by git
```

The host names above are the defaults. It refuses missing values. All names are in `.env.example`.

## 4. Database, code, secret

```sh
npm ci && npm test && npm run build:web
npx wrangler d1 migrations apply DB --remote --config wrangler.staging.jsonc
npx wrangler deploy --dry-run --config wrangler.staging.jsonc
npx wrangler deploy --config wrangler.staging.jsonc
npx wrangler secret put BOOTSTRAP_TOKEN --config wrangler.staging.jsonc     # 24+ random characters
npx wrangler secret put CREDENTIALS_KEY --config wrangler.staging.jsonc     # 32 random bytes in base64
```

`CREDENTIALS_KEY` is needed before any AI, search or social account can be connected. Use a different one in each environment and keep a copy in a password manager. `.env.example` has the command that makes one.

## 5. First owner

Open the app host, sign in through Access, enter the bootstrap token and create the owner with the same email. Then remove it: `npx wrangler secret delete BOOTSTRAP_TOKEN --config wrangler.staging.jsonc`. The setup works once only.

## 6. Check staging

- [ ] The public site says "coming soon"; `robots.txt` blocks search engines
- [ ] The app host without Access sign-in is refused
- [ ] An invented booking goes from draft to completed, with a photo, a payment and an invoice
- [ ] Administration › Health: a manual backup finishes
- [ ] `node scripts/verify-restore.mjs --bucket … --prefix … --remote` passes on that backup
- [ ] AI Agent answers "how was today?" from the built-in analyst, and an account without permission cannot open it
- [ ] WhatsApp with Meta's test number ([WHATSAPP_INTEGRATION.md](WHATSAPP_INTEGRATION.md))

## From GitHub

`.github/workflows/deploy.yml` does steps 3 and 4. It starts only by hand, only from `main`, and asks for the environment name twice.

Set in Settings › Environments, for `staging` and `production`:

- Variables: the names in step 3, `CLOUDFLARE_ACCOUNT_ID`, and any adapter settings
- Secret: `CLOUDFLARE_API_TOKEN`, limited to this account with edit rights for Workers Scripts, D1, Queues, R2 and Workers Routes on this zone
- Required reviewers: the owner, on `production`

## Turnstile

Not used. The public site has no form; booking opens WhatsApp. Add it if a form is ever added.

## Going back

| Problem | Do |
|---|---|
| Bad release | `npx wrangler rollback --config wrangler.production.jsonc` |
| Bad migration | Restore with Time Travel to the bookmark printed by the workflow. This also loses data written since |
| An AI provider misbehaves | Switch it off under AI Agent › Connected accounts. No deployment needed |
| A provider fails | Set its adapter back to the default and deploy |
| Webhook trouble | Switch it off in Meta. Meta retries for a while, and stored events are kept |
