# Security review scope

Automated checks exercise role separation, CSRF, host gating, secret scanning, payload binding and authorization failures on test data. The standalone storefront allowlists customer pages and static files. Private endpoints are unreachable through that entry point. See [HTTPS probes](evidence/public-https.json). No private values are required in source.

The baseline dependency scan reported four moderate development-tool findings under drizzle-kit. A breaking downgrade was not applied. A separate sandboxed assessment did not complete. Verify Access identity, secret rotation, back-office controls and independent review before operating the full platform.
