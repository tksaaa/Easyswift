# Activation checklist

Everything outside the code, in a sensible order. Do each on **staging** first. Never send a key in chat, email or a GitHub issue: type it into the place named here.

The public Worker, production D1 and both public hostnames are live. Private services and provider integrations have no verified activation. The price entries are planning notes. Verify each rate and allowance before enabling a service.

| # | Service | Why | Cost | You need |
|---|---|---|---|---|
| 1 | Cloudflare Workers Paid, D1, R2, Queues | Runs everything | From $5 a month, approved | Account owner |
| 2 | Cloudflare Access | Second gate for staff | Free up to 50 people | Zero Trust admin |
| 3 | Domain easyswift.online | Addresses | Already owned | DNS edit on this zone |
| 4 | WhatsApp Cloud API | Messages | Meta's price per message | Meta Business admin |
| 5 | OpenAI, Anthropic or Gemini | Free-form agent work. One is enough | By use, your budget | Billing account with that provider |
| 6 | Workers AI | Cheaper text and pictures | By use, free daily amount | Included in 1 |
| 7 | Brave Search | Web research | $5 per 1,000 searches | Account with a card |
| 8 | Instagram, two accounts | Publishing | Free | Professional accounts, Meta app |
| 9 | TikTok | Publishing | Free | TikTok developer app |
| 10 | Paid picture, video, voice | Generated media | By item | Gemini or OpenAI from 5 |
| 11 | Road routing | Real driving distances | Depends on provider | An OSRM-compatible service |
| 12 | Map tiles | Map background | Free now | Nothing. A paid map gives a guarantee |

## How to do each

| # | Set it up | Where the secret goes | It works when | If it breaks |
|---|---|---|---|---|
| 1 | [CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md) 1, 3, 4 | `CLOUDFLARE_API_TOKEN` in the GitHub environment | Administration › Health is green and a manual backup finishes | `wrangler rollback`, then Time Travel |
| 2 | Same, 2 | None | A stranger is refused, a member of staff gets in | Fix the policy. Without a valid token the Worker refuses everyone |
| 3 | Same, 3 | None | Each address opens its own part | Remove the custom domain. Other DNS records are not touched |
| 4 | [WHATSAPP_INTEGRATION.md](WHATSAPP_INTEGRATION.md) | `wrangler secret put`, four names | Meta's **test number** sends and receives, with delivered and read | Set `WHATSAPP_ADAPTER=none`. Staff use the phone app |
| 5 | [AI_PROVIDER_INTEGRATIONS.md](AI_PROVIDER_INTEGRATIONS.md) | Connected accounts screen, after `CREDENTIALS_KEY` | "How was today?" is answered, and the cost page shows an actual amount equal to the provider's console | Disconnect. The built-in analyst continues |
| 6 | `AI_ADAPTER=workers-ai`, deploy, then Test on the card | None | As 5 | Switch the card off |
| 7 | Same guide as 5 | Connected accounts screen | A question about competitors returns links and dates | Disconnect. The agent says research is off |
| 8, 9 | [SOCIAL_MEDIA_INTEGRATIONS.md](SOCIAL_MEDIA_INTEGRATIONS.md) | App details on the card, then the network's own sign-in page | One approved test post appears once on the right account | Disconnect here and remove the app in the network's settings |
| 10 | [MEDIA_GENERATION.md](MEDIA_GENERATION.md) | As 5 | One approved picture is stored with its cost | Cancel the job. Free adverts continue |
| 11 | `ROUTING_ADAPTER=osrm`, `ROUTING_URL` | `ROUTING_API_KEY` | A known trip matches a map app within a few minutes | Set `approximate` |
| 12 | Settings › Geography | In the style address, if any | The map loads on the app host | Lists work without it |

## Before the first paid AI call

- [ ] Monthly budget set in AI Agent › Usage and costs
- [ ] Spending limit set in the provider's console
- [ ] `CREDENTIALS_KEY` set, with a copy in a password manager
- [ ] Decided whether customer names may be sent (off at first)
- [ ] Privacy text mentions the provider

If `CREDENTIALS_KEY` is lost, stored keys cannot be opened. Set a new one and connect each account again. Nothing else is lost.
