# Defects and residual risks

The severity describes the potential impact of the reproduced issue in a future full deployment. There is no evidence of real customer impact. Fixed means corrected in source with local coverage.

|ID|Priority|Finding|Disposition and verification|
|---|---|---|---|
|01|P0|Completed refunds overstated trend profit|Fixed. Reconcile refund dates in analytics. Finance regression tests.|
|02|P0|Imported payments could bypass a closed day|Fixed. The import now uses the payment service. Business and finance tests.|
|03|P1|Service revenue rounding could change the sum|Fixed. Cumulative whole-fils allocations reconcile. Finance tests.|
|04|P1|A failed subscription payment could leave a subscription|Fixed. Both writes share a batch. Import tests.|
|05|P1|Different monthly plans shared a validity description|Fixed. Group by service, credits and days. Site tests.|
|06|P1|Concurrent charges could evade a task ceiling or reuse a pending key|Fixed. Guarded reservation insert and duplicate check. AI suite.|
|07|P1|A follow-up failure could recast an approved action as failed|Execution outcome separated from continuation. Open until recovery from interrupted settlement is proven.|
|08|P2|The map silently omitted orders after the first page|Fixed. Stable pages, filtering and incremental display. Order tests.|
|09|P2|Agent starter discarded the draft context|Fixed. Browser check covers attachment, choice and draft.|
|10|P2|Unclear service comparison and weak night contrast|Fixed in public design. Photo cards, category controls and separate theme values.|
|11|P3|Old deployment claims obscured actual release status|Fixed in deployment guide and inventory headers.|
|12|P1|No independent recovery copy of uploaded photos|Open. Replicate to authorized storage and exercise recovery.|
|13|P2|Delayed team updates use arrival time|Open. Store event time separately and verify conflict handling.|
|14|P2|Visual fixture references were stale|Selectable seed file added. Recheck all deep links on the same fixture.|

Totals under this grouping are P0 2 fixed of 2, P1 4 fixed of 6, P2 3 fixed of 5, P3 1 fixed of 1. External activation is tracked separately.
