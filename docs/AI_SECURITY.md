# AI security

The main rule: the model has no power of its own. It can only ask for one of a fixed list of tools, and the server decides.

| Threat | Defence |
|---|---|
| Hidden instructions in a customer message, web page, file or document | Marked as outside text. Even if a model obeys, it can only reach the same tools, with the same permissions and approvals |
| Asking for a tool the person may not use | Not offered, refused, and logged as a security event |
| Invented tool or arguments | Strict schema; refused |
| Sending without agreement | No sending tool exists. Only a request card ([AI_APPROVALS.md](AI_APPROVALS.md)) |
| Approval of one text used for another | Bound to a fingerprint, used once |
| Customer data to an AI provider | Phone numbers and emails are replaced with marks before anything is sent. Names are left out unless the owner turns on `ai_share_names`. The mark becomes the real number again only inside our server |
| Customer data in a web search | A search with a phone, email, record id or a known customer's name is refused |
| Reading internal addresses through a page link | HTTPS only, public addresses only, checked again after each redirect, size and time limits. Social networks and pages behind a login are refused |
| Stolen database or backup | Provider keys are encrypted with AES-256-GCM. The key is a Worker secret, not in the database |
| Key shown in the browser, log or prompt | Never returned by the API. Errors are cut and carry codes only |
| Running up a bill | Hold before call, hard limits, step and time limits, rate limits |
| Endless loops | Steps, time and repeated calls are limited |
| Invented prices or offers in an advert | A price must be on the price list, a discount must be an active promotion, reviews and guarantees are refused |
| Copying a person's voice | Only the provider's stock voices |

There is no SQL, shell, file system, Cloudflare or free network tool.

## The other uses of a model

Reading a booking message and suggesting a reply in the WhatsApp inbox work by fixed rules. A model helps only if the flag `ai_whatsapp` is on, Workers AI is set up **and** a monthly budget has room. It returns fields, not actions, and the result is still a draft that a person confirms. A suggested reply that names a price is dropped.

## What remains

- Names that a customer or a member of staff types inside free text are not recognised, so they can reach the provider that is connected. Choose the provider with this in mind.
- A connected provider processes data outside the UAE. A lawyer should confirm the basis and the privacy notice.
- Tests used invented hostile text and stand-in models. A real model has not been attacked.
- A wrong but plausible answer is possible. Figures in tables come from the records; sentences around them come from the model.
