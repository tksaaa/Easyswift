# Agent costs and budgets

The owner approved **$20 a month** on 25 December 2026. It is kept as 73.45 dirhams with a hard stop: at the limit, paid tasks are refused until the next month. The built-in analyst can still be chosen and costs nothing. The $5 a month for Cloudflare hosting is separate.

## Without a monthly budget

Every task that costs money stops and asks for an amount. The built-in analyst, reports from records, posters and the browser video cost nothing and always work.

## Budgets

| Kind | Applies to |
|---|---|
| Monthly, daily | Everything |
| Provider, model, person | One of them, each month |
| Task | One task |
| Pictures, video, voice, WhatsApp, research | That kind of work, each month |

Several can apply at once; the tightest wins. Each has a warning point (80% at first) and is either a hard stop or a warning.

## How a limit is kept

1. Before a paid call the highest likely cost is worked out and **held**.
2. The check and the hold are one database statement, so two tasks cannot both take the last dirham. A test tries.
3. After the call the hold is replaced by the real cost. A failed call that was not charged is released. If the answer was lost, the hold stays counted.
4. A task that would pass its allowance stops and asks.

## Reading the costs page

- **Actual** comes from the usage a provider reported, times its listed price. **Estimated** is our own reckoning. They are never added together without saying so.
- Dollars become dirhams at 3.6725, the official peg. The rate is a setting, and each record keeps the rate it used.
- By day, week or month, and by provider, model, person, task and kind. CSV export.
- The provider's invoice is the final word. Compare it monthly.

## WhatsApp

Meta's price for the UAE could not be read from an official page, so a campaign's cost shows as unknown until the owner enters the price per message in Settings › AI Agent.

## Never

The system cannot buy credit, raise a limit or change a budget by itself.
