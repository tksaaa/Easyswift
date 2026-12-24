# Limits

Counted in D1 with one atomic statement, so every copy of the Worker sees the same number. Simultaneous attempts are counted exactly (tested). A refused request gets 429 and `Retry-After`.

| What | Limit | Per |
|---|---|---|
| Sign-in | 8 in 15 minutes per account, 30 per address | Account, address |
| First setup | 5 in 15 minutes | Address |
| Password change | 8 in 15 minutes | Person |
| Any change | 300 a minute | Person |
| Exports | 20 in 10 minutes | Person |
| Search and lookups | 240 a minute | Person |
| Reports and maps that read a lot | 240 a minute | Person |
| Invoices and reports | 120 in 10 minutes | Person |
| Accounts and roles | 40 an hour | Person |
| Backup by hand | 6 an hour | Person |
| Live connections | 60 a minute | Person |
| Photos | 60 in 10 minutes | Person |
| WhatsApp sending | 60 a minute | Person |
| AI messages, uploads, web pages | 60 an hour each | Person |
| Website basket | 20 in 10 minutes | Address |
| Forged webhooks | 60 a minute | Address |
| Wrong webhook token | 20 in 10 minutes | Address |

**WhatsApp events are never dropped by a limit.** Only events with a bad signature are counted. A test sends 65 forged events and then a real one from the same address: it is stored.

Ordinary reads have no limit of their own (SEC-35). A large flood has to be stopped by Cloudflare before it reaches the Worker; its settings were not checked.
