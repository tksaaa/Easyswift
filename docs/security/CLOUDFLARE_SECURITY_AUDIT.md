# Cloudflare

Checked from the configuration files and by read-only requests from outside. **The dashboard was not opened, and nothing was changed.**

| Item | Seen | Verified |
|---|---|---|
| Office and crew hosts | Unsigned requests, API included, are sent to Access | From outside |
| Public host | Private paths, `/.env`, `/.git/config` and `/api/orders` give 404 | From outside |
| API host | Does not answer. Not deployed | From outside |
| `workers.dev`, previews | Off in both configurations | Configuration and test |
| http | Answers without moving to https. The new code moves it | From outside |
| Storefront | Bound only to the database and its files. No buckets, queues or secrets | Dry run |
| Always Use HTTPS, lowest TLS version | Unknown | No |
| WAF, rate rules, bot settings | Unknown | No |
| Access policies, second factor, session length | Unknown | No |
| Members, API tokens, audit log | Unknown | No |
| Public switch on R2 buckets | Unknown | No |
| Workers plan and billing alert | Unknown | No |

The steps for each unknown are in [OWNER_SECURITY_ACTIONS.md](OWNER_SECURITY_ACTIONS.md). There is no staging environment.
