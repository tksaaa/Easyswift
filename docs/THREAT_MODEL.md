# Threats

| # | Threat | Defence | What remains |
|---|---|---|---|
| 1 | Guessing staff passwords | Access first, then limits and slow hashing | Weak Access settings. Require a second factor |
| 2 | Stolen session | Protected cookie, 12 hours idle and 7 days at most, session bound to the Access identity | A thief using the unlocked device |
| 3 | A crew member browsing customers | Own orders only, details removed after the job | Screenshots during a job |
| 4 | Forged WhatsApp webhook | HMAC signature, constant-time comparison | A leaked app secret. Rotate it |
| 5 | Repeated webhook or button press | Unique keys in the database | None known |
| 6 | A customer message that tries to command the system | The reader has no powers; a person confirms | A careless confirmation |
| 7 | A malicious map link | Links are never opened | None |
| 8 | Harmful upload | Type from content, size limit, served with a fixed type and `nosniff` | Images are not virus-scanned |
| 9 | Reading customer homes from the heatmap | Small groups withheld | Someone combining many filters. Limit the analyst role |
| 10 | Staff changing money records | Append-only ledger, separate refund permission, audit | An administrator with direct access to Cloudflare |
| 11 | Privilege escalation | Cannot grant what you lack; owner protected | Two colluding administrators |
| 12 | Injection of SQL or script | Parameters, escaping, strict content policy | New code. Reviews and tests |
| 13 | Leaked repository secret | None stored, scan in CI, ignored files | Git history of forks |
| 14 | Test tools active in production | The Worker refuses to start | None known |
| 15 | Compromised dependency | Lock file, scan, few packages | A new attack before it is published |
| 16 | Losing the Cloudflare account | Time Travel, backups | Backups sit in the same account. Copy them elsewhere monthly |
| 17 | Flood of requests | Cloudflare protection, limits per person and address | Cost. Set a billing alert |
| 18 | A web page, file or message that gives the agent orders | Outside text is marked as data; tools check rights again; risky actions wait for approval | A person approving without reading |
| 19 | A runaway AI bill | Budget held before each call, step limits, no budget means no spending | Prices changed by a provider. Set a limit in its console too |
| 20 | Stolen provider keys | Encrypted, key kept outside the database, never displayed | Someone with access to the Cloudflare account |
| 21 | The agent used to see more than allowed | It has the asker's rights, checked for each tool | None known |
| 22 | A wrong or repeated public post | Exact preview, approval bound to the content, one key per post | A post approved by mistake. Delete it on the network |

Trust boundaries: the internet to the Worker, Access to the Worker, Meta to the webhook, crew to office, the Worker to outside providers, the agent's model to its tools.

Review this after the first live month and with every new integration.
