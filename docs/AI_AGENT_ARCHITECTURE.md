# AI agent

A workspace at `/app/ai` where the owner gives a task in Arabic or English and gets an answer, a report, a draft or a request for approval. It is part of the same Worker and database as the rest of EasySwift.

**State:** built and tested on a local machine. No AI provider, search service or social account has ever been connected. With none connected, a built-in analyst answers common requests from the records. It is not a language model, it is free, and it is always named on screen.

## What happens to a request

```
 person sends a message ──► task saved in D1 ──► queue AI_JOBS ──► engine
                                                               │
      ┌────────────────────────────────────────────────────────┤ repeats, up to the step limit
      ▼                                                        ▼
 budget check ─► model or built-in analyst ─► tool, checked against the person's permissions
                                                               │
                         reads, drafts, files ◄────────────────┼──► approval card ──► stop and wait
                                                               ▼
                                                     answer, tables, sources, files
```

1. A task starts only from a message, a retry or a button. No timer starts one ([no scheduled tasks](#nothing-runs-by-itself)).
2. The task continues if the person closes the page. The page follows it with server-sent events and reconnects by itself.
3. Each queue run works for a limited time, saves its place and continues in the next run. A lease stops two runs working on one task.
4. A tool call has one stored result. A repeat of the same call returns that result instead of acting again.
5. When an action needs approval the task stops. Approval continues it.

States: created, planning, running, waiting for approval, executing, verifying, completed, failed, cancelled.

## Parts

| File in `apps/worker/src/ai` | Holds |
|---|---|
| `engine` | Tasks, steps, stopping, retrying, hiding personal data |
| `providers`, `local` | The four providers and the built-in analyst |
| `tools`, `actions` | What the agent may read, draft and propose. List: [AI_TOOL_REGISTRY.md](AI_TOOL_REGISTRY.md) |
| `approvals` | Cards, decisions, execution. [AI_APPROVALS.md](AI_APPROVALS.md) |
| `budget` | Prices, holds, limits, reports. [AI_BUDGETS.md](AI_BUDGETS.md) |
| `analysis` | Business calculations. The numbers come from here, never from a model's text |
| `memory`, `knowledge` | What it may remember, and company documents. [AI_MEMORY.md](AI_MEMORY.md) |
| `research` | Public web search and page reading |
| `creative`, `media` | Adverts, videos, voice. [CREATIVE_STUDIO.md](CREATIVE_STUDIO.md) |
| `campaigns`, `social` | WhatsApp campaigns and posts, always after approval |
| `connections`, `vault` | Accounts and their encrypted keys. [AI_PROVIDER_INTEGRATIONS.md](AI_PROVIDER_INTEGRATIONS.md) |

## Screens

Workspace, Conversations, Tasks (with files), Creative studio, Approval center, Project memory, Knowledge base, Connected accounts, Usage and costs, Activity log, Agent settings.

The model's private reasoning is never shown or stored. The screen shows the steps taken, tools used, sources, cost, and which provider and model answered.

## Limits, set by the owner

| Setting | Default |
|---|---|
| Steps in one task | 12 |
| Time for one task | 15 minutes |
| Longest answer | 4,000 tokens |
| Life of an approval request | 24 hours |
| Choice of model | Balanced |

## Nothing runs by itself

The five-minute timer only finishes work a person started: it resumes a task whose worker stopped, sends an already approved action again if the queue lost it, checks on a video being made, and expires old requests. It cannot create a task, campaign, post or report. A test runs the timers with an empty queue and checks that nothing appears.

One task runs later than it was asked for. Pressing "Continue with Meta" on the WhatsApp connect screen asks for a single analysis once the old chats have arrived; the screen says so before the press. It runs once per link, with the permissions the owner has at that moment. It uses the built-in analyst unless the owner connected a model and gave it a budget. See [WHATSAPP_INTEGRATION.md](WHATSAPP_INTEGRATION.md).

## If something fails

| Failure | Result |
|---|---|
| Provider busy or down | Up to three tries, then the task fails with a clear reason. It never moves to another provider without being asked |
| Budget used up | Nothing is called |
| The person loses permission while a task runs | Checked again at every step; the task stops |
| Answer from a paid call is lost | The amount stays counted, as an estimate |
| Post or message with a lost answer | Marked "unknown". It is not sent again; a person looks |
