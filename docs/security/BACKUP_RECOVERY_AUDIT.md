# Backup and recovery

**Drill of 24 December 2026, on a local copy with invented data:** a backup was written, a new empty database built from the migrations, and the backup loaded into it.

| | |
|---|---|
| Tables | 122 of 122 |
| Rows | 4,515 of 4,515 |
| Time | 17 seconds |
| Checksums, references, protective triggers | All match |
| Deleting from the audit log afterwards | Refused, as it should be |

Repeat it with `npm run test:restore`. The first attempt that day stopped in the script that makes the sample data, not in the backup: it did not know one short state of an AI task. The script was corrected.

| Control | State |
|---|---|
| Nightly backup | Private bucket, compressed, checksums, 30 days |
| Left out | Sessions, password hashes, provider keys |
| Time Travel | Offered by the platform. Days kept depend on the plan |

**Not proven:** a restore on Cloudflare, or from a real production backup. Photos have no second copy, and backups sit in the same account (SEC-32). Recovery of production is therefore **not certified**.
