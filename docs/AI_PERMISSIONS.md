# Who may use the agent

| Permission | Allows | Who has it at first |
|---|---|---|
| `ai.use` | Ask, read, draft, request | Owner, administrator, operations manager |
| `ai.approve` | Approve or reject a request | Owner |
| `ai.manage` | Accounts, budgets, models, memory, documents, all costs | Owner |

Dispatchers, support, finance, analysts and crew have no access, in the menu or in the API. The owner can grant it in Administration › Roles. The whole agent can be switched off with the flag `ai_assistant`.

## Rules

1. **The agent is never stronger than the person asking.** Each tool also needs the ordinary permission for its data. Someone without `finance.read` gets no amounts, however they phrase it.
2. Permissions are read again at every step and once more before an approved action runs.
3. The approver needs the ordinary permission for the action too, not only `ai.approve`.
4. Conversations, tasks and files belong to the person who made them. Other people's are not readable by changing an address.
5. A document can be limited to people who see finance figures, or to the owner.
6. The agent cannot propose a change to its own limits, to privacy settings, or to phone numbers, web addresses and legal details.

The permission for each tool is in [AI_TOOL_REGISTRY.md](AI_TOOL_REGISTRY.md).
