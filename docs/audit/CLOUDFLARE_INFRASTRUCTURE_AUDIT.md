# Hosting scope

The live storefront uses Workers static assets, a dedicated public entry point and D1. HTTPS serves easyswift.online and www redirects to the canonical path. The public deployment has no queue consumers, cron or model bindings. See [deployment](../CLOUDFLARE_DEPLOYMENT.md).

R2 and Access administration returned 403 in the available session. Staging and private deployment remain unverified. No provider plan upgrade was made. The [Workers pricing page](https://developers.cloudflare.com/workers/platform/pricing/) lists a USD 5 monthly paid-plan minimum. This is a planning baseline, not an invoice. Storage, operations and external providers require separate checks.
