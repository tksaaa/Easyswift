# What the owner needs to do

## Now

1. **Approve the release.** Until then the live system runs the earlier code. The reports stay unpublished until it is out, because the repository is public.

## Cloudflare dashboard

| Step | Where |
|---|---|
| Second factor on your own Cloudflare login | My Profile › Authentication |
| Access: require a second factor, list each person by email, session of 24 hours or less | Zero Trust › Access › Applications |
| Always Use HTTPS on, lowest TLS 1.2 | easyswift.online › SSL/TLS › Edge Certificates |
| Public access off on both buckets | R2 › bucket › Settings |
| Delete tokens you do not use, including the one named easyswift if it is not needed | My Profile › API Tokens |
| Check that nobody unknown is a member | Manage Account › Members |
| Confirm the Workers plan and set a billing alert | Workers & Pages › Plans; Notifications |

## GitHub

| Step | Where |
|---|---|
| Second factor | Settings › Password and authentication |
| Protect `main`: pull request, passing checks, no force push | Repository › Settings › Rules |
| Dependabot alerts and security updates | Settings › Advanced Security |
| Environments `staging` and `production` with yourself as reviewer, before storing any token | Settings › Environments |

## In EasySwift

- Remove `BOOTSTRAP_TOKEN` from the Worker once your account works.
- Give each person their own account and the smallest role.
- Look for completed bookings that also have a refund (SEC-12).
- Set how long messages and photos are kept.
- Copy one backup a month to another place, encrypted.

## Before connecting WhatsApp or an AI provider

- Store the keys only through `wrangler secret put` or the dashboard's Connected accounts page. Never in chat, email or the code.
- Set a spending limit at the provider as well.
- Have a lawyer check the privacy notice.
