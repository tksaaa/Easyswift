# Security and privacy

No outside security test and no legal review has been done. The audit of 24 December 2026 is in [security/MASTER_SECURITY_AUDIT.md](security/MASTER_SECURITY_AUDIT.md).

## Controls

| Area | Control |
|---|---|
| Entry | Cloudflare Access in front of the app and team hosts. The Worker verifies the token itself |
| Sign-in | scrypt (N=16384, r=8, p=5), 16-byte salt. Older PBKDF2 hashes are replaced at the next sign-in. Same answer and time for unknown users. Limits per address and per account |
| Session | Random token, only its hash is stored. `HttpOnly`, `Secure`, `SameSite=Strict`, `__Host-` prefix. 12 hours from last use, 7 days at most. Changing a password ends all of them and gives this device a new one |
| Permissions | 39 permissions in 8 roles, checked on the server for every endpoint. Nobody can grant more than they hold |
| Own records | A crew member reaches only their own orders. Customer details disappear when the job is done |
| Input | A schema for every body; unknown fields are refused. SQL always uses parameters |
| Browser | Strict content policy with no inline scripts, no framing, HSTS for each host in live environments, http moved to https |
| Cross-site writes | Exact origin, the browser's own report of the calling site, and a custom header |
| Limits | Per person for changes, exports, searches and live connections; per address where nobody is signed in. [Table](security/RATE_LIMITING_AUDIT.md) |
| Webhook | Signature before reading, unique event keys |
| Files | Type from the content, size limits, private bucket, permission on each download |
| CSV | Cells that a spreadsheet would run are made harmless |
| Outgoing calls | Only configured providers and Meta hosts. Links from customers are never opened. The agent's web reader accepts public HTTPS pages only and refuses private addresses at every redirect |
| Provider keys | Encrypted with AES-GCM under a key kept outside the database. Never shown again, sent to the browser or put in a prompt |
| AI agent | Works with the rights of the person who asked. Sending, publishing and spending need approval. [AI_SECURITY.md](AI_SECURITY.md) |
| Separation | Each hostname serves only its own part. Development stand-ins are refused in production. Missing settings stop the service |
| Audit | Who, what, when. Cannot be edited. Holds no names, phones or messages |
| Supply chain | Locked dependencies, pinned actions, secret and dependency scans in CI |

## Roles

Owner, administrator (everything but erasing a customer, approving what the agent sends, and connecting its accounts), operations manager, dispatcher, customer support, finance manager, employee (portal only), analyst (totals only). The matrix is in `packages/shared/src/access.ts` and can be changed per role in the dashboard.

## Personal data

Names, phones, addresses, exact locations, vehicles and photos, conversations, payments and staff records.

| Right | How |
|---|---|
| Copy | Customer page › Export gives one JSON file |
| Correction | Edit the profile |
| Deletion | Customer page › Erase removes personal details, messages, locations and photos. Orders and amounts stay without identity. Refused while an order is open |
| Objection to marketing | "Stop" in WhatsApp, or the consent switch. Each change is recorded |

Copies inside backups remain until the backups expire (30 days by default). After restoring one, repeat the erasures made since; the audit log lists them.

## Where data goes

| Provider | Receives |
|---|---|
| Cloudflare | Everything stored and served. Location can be chosen when creating D1 and R2, but there is **no UAE-only guarantee** |
| Meta | WhatsApp messages |
| Map tiles | The staff browser's address and the area being viewed |
| Routing, address search | Only if turned on: points, search text |
| AI provider chosen by the owner | Only if connected: the question, and the figures or records the task needs. Phones and emails are hidden, and customer names too unless the owner allows them |
| Web search provider | Only if connected: the search words, with phones and emails refused |
| Instagram, TikTok | Only if connected: the approved picture or video and its text |

UAE Federal Decree-Law 45 of 2021 covers personal data, including sending it abroad. A lawyer must confirm what applies: basis for processing, notice text, transfers, retention, and any registration. This document does not claim compliance.

## If something goes wrong

1. **Contain.** Turn off the user, or remove them in Access. For a leaked token: `wrangler secret put` a new one and revoke the old one with Meta. For an AI or social account: revoke it at the provider, then disconnect it under AI Agent › Connected accounts.
2. **Keep evidence.** Export the audit log and Workers logs. Do not delete.
3. **Measure.** Which customers, which data, since when.
4. **Tell.** The owner decides on notices with a lawyer.
5. **Fix and record.** Add a test that would have caught it.

## Known gaps

- No second factor of its own. Turn it on in Cloudflare Access.
- The office's `style-src` allows inline styles, because its menus and the map need them. The public site allows none.
- Limits on sign-in attempts are stored in D1. Large floods should be stopped by Cloudflare's own rules.
