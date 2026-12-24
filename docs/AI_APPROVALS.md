# Approvals

## What needs one

| Without approval | With approval |
|---|---|
| Reading records the person may see | Sending a WhatsApp message or campaign |
| Calculations, scenarios, forecasts | Publishing on Instagram or TikTok |
| Drafts of text, adverts, plans, bookings | Paid video and voice, always |
| Excel, PDF and CSV reports | Any other paid work without a monthly budget, or over a task's allowance |
| Web research within the budget | Price, setting, area rule or plan changes |
| | Travel fee, confirming a booking, correcting a customer |
| | Exporting customers with phone numbers |

## The card

It shows the exact text, picture, account, recipients with the people left out and why, the highest cost, what changes, what cannot be undone, the checks, who asked and when it expires.

If a check fails, such as "account connected" or "template approved by Meta", the request **cannot** be approved.

## How one approval stays one action

1. The content is turned into a fingerprint (SHA-256). Approval is given to that fingerprint.
2. Changing anything makes a new request. The old approval is void.
3. Just before running, everything is prepared again. If the price, recipients, file, account or record changed meanwhile, the fingerprint differs, the approval is void and nothing happens.
4. An approval works once. Two clicks, two tabs or a repeated queue message still give one action.
5. It expires after 24 hours by default.
6. The history of a request cannot be edited or deleted. The database refuses.

"Approved" means approved. The card says "done" only after the action has succeeded, and "failed" with the reason if it did not.
