# Evidence scorecard

This conservative internal score counts four equally weighted gates per category. Each gate has only two states. A missing verification scores zero. The first column counts evidence at baseline 81909f0 plus inherited changes, the second includes subsequent local fixes and the public release. These are review judgments, not customer satisfaction measures.

|Area|Weight|Initial /4|Current /4|Four gates in order, with remaining gates outstanding|
|---|---:|---:|---:|---|
|Product|15|1|2|Implemented modules, public release, individual verification, gap closure|
|Visual|15|1|3|Bilingual screens, service interaction, animated film, all-screen QA|
|Workflows|10|2|3|Orders, subscriptions, closed-day imports, real-device workflows|
|Agent|15|2|3|Internal tools, provider contracts, task cap regression, live chain|
|Security|15|1|2|Role tests, isolated public route checks, Access validation, independent assessment|
|Finance and data|10|1|3|Ledger, refund reconciliation, allocation reconciliation, owner statement check|
|Reliability|8|1|2|Build, recovery drill, field load test, hosted recovery|
|Accessibility|5|1|2|Language checks, sampled public layouts, manual assistive technology, complete matrix|
|Infrastructure|5|1|2|Local dry run, public TLS and D1, staging, private production|
|Code and docs|2|2|3|Types, lint, defect ledger, response contracts|

Weighted points are the sum of weight multiplied by passed gates divided by four. Initial 31.75 and current 63.0. The target is 95. Independent release gates still apply.
