# Database

| Control | State |
|---|---|
| Access | Only through the Workers' binding. No public address. No SQL console in the product |
| Queries | Parameters everywhere |
| Unchangeable rows | Ledger, order history, audit, consent, stock, loyalty and automation events: triggers refuse change and deletion (tested) |
| Several steps | Written as one transaction |
| Two people at once | Order version checks, unique keys and conditional updates. Simultaneous payments, refunds and credits tested |
| Constraints | Foreign keys, value checks, unique keys |
| Passwords and tokens | Hashes only |
| Provider keys | AES-256-GCM, key outside the database |
| Clearing | Old sessions, limits and delivered events every night |
| Migrations | 0009 and 0010 only add. Applied to production on 24 December 2026; row counts were the same before and after |

The storefront and the office share one database, and D1 has no accounts with fewer rights. The storefront code reads only published content and writes only baskets and their limits. A flaw there would still reach the whole database, so it is kept small.

Encryption at rest is stated by Cloudflare. It was not verified here.
