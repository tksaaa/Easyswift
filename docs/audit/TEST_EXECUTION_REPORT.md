# Release test record · 24 December 2026

## Public release

* The domain-only Worker dry run succeeded at 175.67 KiB gzip. Cloudflare deployed version ae3a0b07-b151-4713-a5c3-42d3b02058fc. An immediate read on the English path still showed the previous release. A fresh check after propagation confirmed version 6 of both the script and the stylesheet.
* All 25 [HTTPS probes](evidence/public-https.json) passed, including restricted routes, the canonical redirect, and byte-for-byte range comparisons at offsets 1024 through 2047 for MP4 and WebM.
* Chromium exercised the watch link locally and on the live domain. At 390 × 844 in Arabic and 1366 × 800 in English, the 14-second movie crossed from the last scene to the first once with zero pause events, no toolbar, no horizontal overflow and no axe violations on the sampled pages. See [phone capture](evidence/after/film.png) and the earlier [eight-layout sweep](evidence/after/layout.json).
* The three focused Playwright checks passed for themes, service selection and film playback. The regression test in tests/e2e/themes.spec.ts covers scroll activation, synchronized captions, the loop boundary and an explicit start with reduced motion. Physical device testing remains open.

## Local application

The web build, Worker dry run, type check, lint and generated-document check passed. The secret scanner reported zero findings in 292 text files. Vitest passed 175 tests across eight files. An earlier concurrent campaign test exposed a duplicate-insert race. The losing consumer now retrieves the existing message for the same conversation, and the test drives concurrent attempts. All outbound messaging in this exercise used the development adapter. No marketing message was sent.

The preceding GitHub run for 3fa1d65 passed the check job but its browser setup stalled on a local queue. The development queue now collects up to four messages with a one-second timeout. The full Playwright run was started against a fresh local database and passed setup. Consult [CI](https://github.com/tksaaa/Easyswift/actions) for individual runs. This record does not certify the full private suite or any live provider action.

See [recovery drill](BACKUP_RECOVERY_REPORT.md), [provider scenarios](AI_ACCEPTANCE_TEST_REPORT.md) and [security checks](SECURITY_AUDIT.md) for the limits of these results.
