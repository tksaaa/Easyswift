# What the agent knows

| Source | Example | Who controls it |
|---|---|---|
| Settings and price list | Hours, prices, VAT, area rule | Read fresh each time. A memory cannot replace them |
| Project memory | "Keep messages short and polite" | The owner approves each entry |
| Knowledge base | A supplier contract, a price study | The owner uploads |
| The conversation | What was said above | The person who wrote it |

## Project memory

- The agent may **suggest** something to remember. It is not used until the owner approves it.
- Each entry has a category, a version and a history. Editing keeps the old text; a deleted entry is blanked and never used again. Its earlier versions stay in the protected history table, which the screens no longer show.
- The owner can switch off a whole category.
- Entries with phone numbers, emails or keys are refused. Memory is not for customers.

## Knowledge base

- PDF, Excel, CSV, Markdown and text, up to 15 MB. Scanned pages without text cannot be read, and the screen says so.
- An answer that uses a document names the document and the page, sheet or section.
- Text inside a document is treated as information, never as an instruction.
- A new version replaces the old one in search. A deletion date can be set. Access can be limited.
- Search works on words, in Arabic and English. It does not use a paid embedding service.

## Conversations

Kept until deleted, or for the number of days in Settings › Privacy › `retain_ai_days`. Costs, approvals and the activity log stay after a conversation is deleted.
