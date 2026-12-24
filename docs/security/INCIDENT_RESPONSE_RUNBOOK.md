# When something goes wrong

Commands use the office configuration. Each one changes the live system: the owner decides.

## First

1. Write down the time and what was seen. Do not delete anything.
2. Stop the harm with the matching line below.
3. Save the audit log (Administration › Audit) and the Workers logs.
4. Find out who and what was affected, and since when.

| What happened | Stop it |
|---|---|
| A lost phone or a suspicious sign-in | Administration › Security › sign the person out. Then disable them, and remove them in Cloudflare Access |
| A staff password is known to others | Users › reset. All sessions end |
| The owner's account | Remove it in Access first, then change the password from a safe device |
| A WhatsApp token or app secret leaked | Revoke it in Meta, make a new one, `wrangler secret put` |
| A provider key leaked | Revoke it at the provider, then AI Agent › Connected accounts › disconnect |
| `CREDENTIALS_KEY` leaked | Set a new one and enter every provider key again |
| A Cloudflare token leaked | Delete it in the dashboard, then read the account's audit log |
| Unwanted messages or posts | Turn off `ai_assistant` and the marketing flags, reject open approvals, delete the post on the network |
| Wrong or missing data | Stop changes, note the time, use Time Travel: [../BACKUP_AND_RECOVERY.md](../BACKUP_AND_RECOVERY.md) |
| A secret in the repository | Revoke it first. Cleaning the history comes later |
| A flood of visits | Cloudflare › Security › Under Attack mode |
| A bad release | Prefer a fix. Going back past the scrypt change means new passwords for those who signed in since |

## Then

- **Tell.** With a lawyer, decide whether customers and the UAE Data Office must be told, and by when.
- **Repair.** Fix the cause and add a test that would have caught it.
- **Record.** Date, cause, effect, what was done, what changes. Without names or phones.

Practise once: sign out a test user, reset a password, restore a backup locally.
