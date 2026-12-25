# AI and research providers

**Workers AI was tried with real calls on 25 December 2026**, using invented figures and an Arabic question that needs a tool. DeepSeek V4.1 Flash and GPT-OSS 120B reported the figures correctly. GLM 4.7 Flash and Granite 4.0 Micro misread them and Llama 3.3 70B never answered, so those three start switched off. It was one question, not a broad test. **All other providers are IMPLEMENTED and MOCK_VERIFIED**: tested against invented answers, with no real key.

| Provider | Used for | Credential | Notes |
|---|---|---|---|
| OpenAI | Text, pictures | API key | Responses API, asked not to store the conversation (`store: false`) |
| Anthropic | Text | API key | Messages API |
| Google Gemini | Text, pictures, video, voice | API key | Text answers arrive at once, not word by word |
| Cloudflare Workers AI | Text, pictures | None. A binding, added by `AI_ADAPTER=workers-ai` | Billed to the Cloudflare account |
| Brave Search | Web search | API key | $5 per 1,000 searches |

Only official APIs with a business key. A ChatGPT, Claude or Gemini **subscription is not an API key** and cannot be used here. There is no password entry, cookie or browser session anywhere.

## Connecting one

1. Set the `CREDENTIALS_KEY` secret once ([CLOUDFLARE_DEPLOYMENT.md](CLOUDFLARE_DEPLOYMENT.md)). Without it no key can be saved.
2. Set a **monthly budget** first ([AI_BUDGETS.md](AI_BUDGETS.md)), and a spending limit in the provider's own console.
3. AI Agent › Connected accounts › the provider › Connect. Paste the key. It is tested before it is stored.
4. The models that key can use are read from the provider. Models that are known, priced and offered can be switched on.

A stored key is encrypted, never sent back to the browser and never given to a model. Only its last four characters are shown. Replacing a key tests the new one first. Disconnecting deletes it.

## Choosing a model

- **By hand:** pick it in the message box. If it is not available, the task says so and stops.
- **Automatically:** the owner sets economy, balanced or quality. Only connected, enabled models with a known price take part. The model used is shown on every answer.
- A conversation is not sent to a second provider unless the person picks one.

## Prices

Stored with the page they came from and the date read. The owner can change them under Agent settings. A model with no price needs approval for every task.

| Read on 24 December 2026 | |
|---|---|
| [OpenAI](https://developers.openai.com/api/docs/pricing) | [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) |
| [Gemini](https://aistudio.google.com/docs/pricing) | [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| [Brave Search](https://api-dashboard.search.brave.com/documentation/pricing) | |

## Left out on purpose

- OpenAI video: the Videos API closed on 24 September 2026.
- OpenAI voice: the present speech models close on 6 January 2027.

## To check with the first real key

- OpenAI's usage field names could not be confirmed. If they differ, the cost is recorded as an estimate and labelled so.
- Real error answers, limits and speeds of each provider.
- The quality of Arabic answers. Compare the tiers with ten real questions.
