# Recovery drill

Local npm run test:restore exported and restored 119 tables and 4,298 synthetic rows in 105 seconds. Counts, checksums, references and rules matched. Secrets are excluded from the logical export. Consult [recovery instructions](../BACKUP_AND_RECOVERY.md) for owner recovery.

This exercise does not establish a production recovery time or cover loss of original media. Verify hosted Time Travel on a separate database, exercise credential replacement, replicate media, compare object hashes and test rollback before accepting private traffic.
