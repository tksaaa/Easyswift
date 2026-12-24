# Agent controls

The orchestration entry is apps/worker/src/ai/engine.ts. Tools are declared in ai/tools.ts. Identity and object access apply before business reads. Model calls use ai/budget.ts and external effects require a matching approval. The task hold checks concurrency and idempotency. An execution receipt survives follow-up errors. Recovery for an interrupted continuation remains open.

[Acceptance coverage](AI_ACCEPTANCE_TEST_REPORT.md) distinguishes internal tool execution from external contracts. The public Worker imports no agent routes or scheduled handlers. No paid budget, publication, messaging or model connection was activated.
