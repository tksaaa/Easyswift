# Environment variables

| Name | Secret | Checked at start |
|---|---|---|
| `APP_ENV` | No | One of four values |
| `PUBLIC_HOST`, `WWW_HOST`, `APP_HOST`, `TEAM_HOST`, `API_HOST` | No | Form of a host name. All but `WWW_HOST` are required when live |
| `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` | No | Required when live. The domain must end in `cloudflareaccess.com` |
| `WHATSAPP_ADAPTER`, `AI_ADAPTER`, `ROUTING_ADAPTER`, `GEOCODING_ADAPTER` | No | Known values only. `dev` is refused in production |
| `ROUTING_URL`, `GEOCODING_URL` | No | https only when live |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Yes | All four required once the adapter is `meta` |
| `CREDENTIALS_KEY` | Yes | Exactly 32 bytes in base64 |
| `BOOTSTRAP_TOKEN` | Yes | At least 24 characters. Delete it after the first owner exists |
| `ROUTING_API_KEY`, `GEOCODING_API_KEY` | Yes | Optional |
| `CLOUDFLARE_API_TOKEN` | Yes | Only in the GitHub environment, for deployment |

- A missing or wrong value stops the service with a plain 503. Only the **name** goes to the log.
- There are no fallback values for secrets.
- `.env*` and `.dev.vars*` are ignored by git and refused by the secret scan. The examples hold names only.
- The web app reads no variable at build time. The built files were searched (see [SECRET_SCAN_REPORT.md](SECRET_SCAN_REPORT.md)).
- **Not checked:** which secrets are really set on Cloudflare and GitHub.
