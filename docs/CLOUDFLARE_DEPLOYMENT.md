# Deployment

**Nothing has been deployed.** The commands below were prepared; only the dry run was executed. Every step that touches an account needs the owner's approval.

## Shape

| Host (example) | Serves | Behind Access |
|---|---|---|
| `example.ae` and `www` | Public site | No |
| `app.example.ae` | Dashboard | Yes |
| `team.example.ae` | Crew portal | Yes |
| `api.example.ae` | WhatsApp webhook and public endpoints | No. Signed instead |

Replace the domain with the one in the Cloudflare account. Staging uses its own names, such as `staging-app.example.ae`.

Attaching a custom domain **creates DNS records**. If the domain already serves a site or email, check the existing records first. Only the names above are touched.

## 1. Plan and resources

Workers **Paid** is needed: password hashing takes more CPU than the free plan gives. Then, for each environment (`staging`, later `production`):

```sh
npx wrangler login
npx wrangler d1 create easyswift-staging            # keep the database_id
npx wrangler r2 bucket create easyswift-staging-media
npx wrangler r2 bucket create easyswift-staging-backups
npx wrangler queues create easyswift-staging-jobs
npx wrangler queues create easyswift-staging-dlq
```

Keep both buckets private: no public domain and no `r2.dev` address.

## 2. Access

Zero Trust › Access › Applications › Self-hosted:

1. Create **one application** with both hosts, `app.…` and `team.…`. One application gives one audience tag, which the Worker expects.
2. Policy: allow the staff's email addresses. Require a second factor.
3. Do **not** add the public or API host. Meta could not reach the webhook.
4. Copy the audience tag and the team domain (`name.cloudflareaccess.com`).

A user's email in EasySwift must equal the email used in Access.

## 3. Configuration

```sh
export D1_DATABASE_ID=…  PUBLIC_HOST=…  WWW_HOST=…  APP_HOST=…  TEAM_HOST=…  API_HOST=…
export ACCESS_TEAM_DOMAIN=…  ACCESS_AUD=…
node scripts/render-config.mjs staging      # writes wrangler.staging.jsonc, ignored by git
```

It refuses missing values. All names are in `.env.example`.

## 4. Database, code, secret

```sh
npm ci && npm test && npm run build:web
npx wrangler d1 migrations apply DB --remote --config wrangler.staging.jsonc
npx wrangler deploy --dry-run --config wrangler.staging.jsonc
npx wrangler deploy --config wrangler.staging.jsonc
npx wrangler secret put BOOTSTRAP_TOKEN --config wrangler.staging.jsonc     # 24+ random characters
```

## 5. First owner

Open the app host, sign in through Access, enter the bootstrap token and create the owner with the same email. Then remove it: `npx wrangler secret delete BOOTSTRAP_TOKEN --config wrangler.staging.jsonc`. The setup works once only.

## 6. Check staging

- [ ] The public site says "coming soon"; `robots.txt` blocks search engines
- [ ] The app host without Access sign-in is refused
- [ ] An invented booking goes from draft to completed, with a photo, a payment and an invoice
- [ ] Administration › Health: a manual backup finishes
- [ ] `node scripts/verify-restore.mjs --bucket … --prefix … --remote` passes on that backup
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
| A provider fails | Set its adapter back to the default and deploy |
| Webhook trouble | Switch it off in Meta. Meta retries for a while, and stored events are kept |
