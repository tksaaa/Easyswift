# Backup and recovery

## What exists

| Layer | Covers | Kept |
|---|---|---|
| D1 Time Travel | The whole database, to any minute | 30 days on the paid plan, 7 on free |
| Nightly backup, 00:30 Dubai | All lasting tables as compressed files with checksums, in a private R2 bucket | 30 days, a setting |
| R2 files | Photos, PDFs | **Not copied anywhere** |

The nightly backup leaves out sessions, counters and caches, and removes password hashes. After restoring from it, staff get new passwords. The logical export clears provider credentials, refresh credentials and client credentials. Restored connection cards are disconnected. Reconnect and verify each provider separately. Keep the vault key outside the database for point-in-time recovery.

## Targets

| | Target | Basis |
|---|---|---|
| Data lost at most | 1 minute with Time Travel; 24 hours with the nightly backup | Platform documentation; schedule |
| Time to recover | 1 hour with Time Travel; 4 hours into a new database | An estimate. Only the local drill has been timed |

## Drill

`npm run test:restore` takes a backup of the local test server, builds a new database from the migrations, loads the backup, and compares row counts, checksums and references. It also checks that protected tables still refuse deletion. The drill of 24 December 2026 is in [security/BACKUP_RECOVERY_AUDIT.md](security/BACKUP_RECOVERY_AUDIT.md). An earlier result is in [FINAL_IMPLEMENTATION_REPORT.md](FINAL_IMPLEMENTATION_REPORT.md). **A restore on Cloudflare itself has not been tested.** Do it on staging before launch, then every three months.

## Wrong change or deletion, database still there

```sh
npx wrangler d1 time-travel info DB --config wrangler.production.jsonc --timestamp 2026-01-31T10:00:00Z
npx wrangler d1 time-travel restore DB --config wrangler.production.jsonc --timestamp 2026-01-31T10:00:00Z
```

This replaces the live database. Note the bookmark it prints first; it is the way back. Payments recorded after that moment must be entered again.

## Database lost

1. Create a new D1 database and apply the migrations.
2. Build the load file from the newest backup:
   `node scripts/verify-restore.mjs --bucket easyswift-production-backups --prefix d1/<date>/ --remote`
   It first proves the backup is complete locally and writes `restore.sql` in the folder it prints.
3. `npx wrangler d1 execute <new database> --remote --file <that folder>/restore.sql`
4. Put the new `database_id` in the configuration and deploy.
5. Set `CREDENTIALS_KEY` to the saved value, or connect the AI and social accounts again. Set `BOOTSTRAP_TOKEN` again and open the app. While no owner has a password, it asks for the token, the owner's email and a new password. Then delete the token and reset the other users in Administration.
6. Repeat customer erasures made since the backup.
7. Open Finance › Reconciliation and check the books.

## Copies outside Cloudflare

Backups sit in the same account as the data. Once a month, download one and keep it encrypted elsewhere. For photos, use a scheduled copy if they matter as evidence.

## When an outside service fails

| Service | Effect | What is safe |
|---|---|---|
| WhatsApp | Replies wait or fail visibly | Stored messages are kept. Failed ones have a retry button |
| Queue | Work is delayed | The record exists first; a sweep picks it up every five minutes |
| Map, routing | Lists and estimates take over | Orders keep working |
| AI provider | The task stops with the reason, or the built-in analyst answers | Finished steps, costs and drafts are kept |
| Instagram, TikTok | The post shows as failed or unknown and is not sent twice | The approved post is kept |
| D1 | The service stops | Meta sends webhooks again for a time |

## Owner locked out

If the only owner forgot the password: set `BOOTSTRAP_TOKEN`, then clear that owner's password, and follow step 5 above.

```sh
npx wrangler d1 execute DB --remote --config wrangler.production.jsonc --command "UPDATE users SET password_hash=NULL WHERE email='owner@…'"
```
