# Database schema

Generated from the migrations by `npm run docs:generate`. Do not edit by hand. Source: `packages/database/src/schema.ts` and `migrations/` (0000_init.sql, 0001_guards_and_reference.sql, 0002_roles.sql, 0003_wise_harpoon.sql, 0004_al_ain_catalogue.sql, 0005_business_rules.sql, 0006_business_seed.sql, 0007_ai_agent.sql, 0008_ai_seed.sql, 0009_whatsapp_first.sql, 0010_live_sync.sql, 0011_hesitant_leopardon.sql, 0012_chunky_blackheart.sql, 0013_workers_ai_models.sql, 0014_public_quasimodo.sql).

Cloudflare D1 (SQLite). 132 tables, 141 indexes, 44 triggers.

- Money columns end in `_minor` and hold whole fils. Percentages end in `_bp` and hold basis points.
- Time columns hold Unix milliseconds; day columns (`day`, `*_on`) hold Dubai calendar days as text.
- Triggers keep financial, audit and history rows append-only, even if application code were wrong. Double bookings are blocked by the primary key of `resource_slots` (one row per employee or team and 15-minute slot).

## Triggers

| Table | Trigger | Runs |
|---|---|---|
| order_status_history | order_status_history_no_update | before update |
| order_status_history | order_status_history_no_delete | before delete |
| audit_logs | audit_logs_no_update | before update |
| audit_logs | audit_logs_no_delete | before delete |
| financial_transactions | financial_transactions_no_update | before update |
| financial_transactions | financial_transactions_no_delete | before delete |
| stock_movements | stock_movements_no_update | before update |
| stock_movements | stock_movements_no_delete | before delete |
| loyalty_transactions | loyalty_transactions_no_update | before update |
| loyalty_transactions | loyalty_transactions_no_delete | before delete |
| consent_records | consent_records_no_update | before update |
| consent_records | consent_records_no_delete | before delete |
| subscription_usage | subscription_usage_no_update | before update |
| subscription_usage | subscription_usage_no_delete | before delete |
| payments | payments_immutable | before update of amount_minor, method, order_id, subscription_id, received_at, idempotency_key |
| payments | payments_no_delete | before delete |
| refunds | refunds_no_update | before update |
| refunds | refunds_no_delete | before delete |
| orders | orders_completed_money_frozen | before update of subtotal_minor, travel_fee_minor, discount_minor, tax_minor, total_minor, vat_bp |
| order_items | order_items_frozen | before update |
| order_items | order_items_frozen | before update |
| subscriptions | subscriptions_credit_limit | before update of credits_used, credits_reserved |
| travel_fee_decisions | travel_fee_decisions_no_update | before update |
| travel_fee_decisions | travel_fee_decisions_no_delete | before delete |
| order_rule_decisions | order_rule_decisions_no_update | before update |
| order_rule_decisions | order_rule_decisions_no_delete | before delete |
| ai_approval_events | ai_approval_events_no_update | before update |
| ai_approval_events | ai_approval_events_no_delete | before delete |
| ai_events | ai_events_no_update | before update |
| ai_events | ai_events_no_delete | before delete |
| ai_memory_revisions | ai_memory_revisions_no_update | before update |
| ai_memory_revisions | ai_memory_revisions_no_delete | before delete |
| ai_usage | ai_usage_final | before update |
| ai_approvals | ai_approval_payload_fixed | before update of payload,payload_hash,action,requested_by |
| orders | live_orders_insert | after insert |
| orders | live_orders_update | after update |
| order_vehicles | live_order_vehicles_insert | after insert |
| order_vehicles | live_order_vehicles_update | after update |
| payments | live_payments_insert | after insert |
| invoices | live_invoices_insert | after insert |
| order_exceptions | live_order_exceptions_insert | after insert |
| order_exceptions | live_order_exceptions_update | after update |
| automation_events | automation_events_no_update | before update |
| automation_events | automation_events_no_delete | before delete |

## Tables

### ai_approval_events

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| approval_id | text | yes |  |
| kind | text | yes |  |
| actor_id | text |  |  |
| payload_hash | text | yes |  |
| note | text |  |  |

Indexes: aiappev_ix (approval_id, at).

### ai_approvals

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| action | text | yes |  |
| task_id | text |  |  |
| conversation_id | text |  |  |
| requested_by | text | yes | users.id |
| reason | text |  |  |
| payload | text | yes |  |
| payload_hash | text | yes |  |
| preview | text | yes |  |
| status | text | yes |  |
| expires_at | integer | yes |  |
| decided_by | text |  |  |
| decided_at | integer |  |  |
| note | text |  |  |
| approved_hash | text |  |  |
| executed_at | integer |  |  |
| result | text |  |  |
| supersedes_id | text |  |  |

Indexes: aiapp_status_ix (status, created_at); aiapp_task_ix (task_id).

### ai_artifacts

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| user_id | text | yes | users.id |
| conversation_id | text |  | ai_conversations.id |
| task_id | text |  |  |
| kind | text | yes |  |
| title | text | yes |  |
| media_id | text |  | media_assets.id |
| body | text |  |  |
| permission | text |  |  |

Indexes: aiart_user_ix (user_id, created_at).

### ai_budgets

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| scope | text | yes |  |
| scope_id | text | yes |  |
| limit_minor | integer | yes |  |
| warn_bp | integer | yes |  |
| hard | integer | yes |  |
| active | integer | yes |  |
| updated_by | text |  |  |

Indexes: aibud_uq (scope, scope_id) unique.

Checks: `"ai_budgets"."scope" in ('monthly','daily','provider','model','user','task','image','video','voice','whatsapp','research') and "ai_budgets"."limit_minor" >= 0 and "ai_budgets"."warn_bp" between 0 and 10000`.

### ai_campaign_recipients

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| campaign_id | text | yes | ai_campaigns.id |
| customer_id | text | yes | customers.id |
| language | text | yes |  |
| template_id | text | yes |  |
| body | text | yes |  |
| status | text | yes |  |
| skip_reason | text |  |  |
| message_id | text |  |  |
| at | integer |  |  |

### ai_campaigns

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| user_id | text | yes | users.id |
| task_id | text |  |  |
| conversation_id | text |  |  |
| name | text | yes |  |
| segment | text | yes |  |
| template_ar | text |  | message_templates.id |
| template_en | text |  | message_templates.id |
| status | text | yes |  |
| version | integer | yes |  |
| eligible | integer | yes |  |
| excluded | text | yes |  |
| est_cost_micros | integer |  |  |
| campaign_id | text |  | campaigns.id |
| finished_at | integer |  |  |

Indexes: aicamp_ix (status, created_at).

### ai_connections

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| provider | text | yes |  |
| account | text |  |  |
| external_id | text |  |  |
| credential | text |  |  |
| credential_hint | text |  |  |
| refresh_credential | text |  |  |
| client_id | text |  |  |
| client_credential | text |  |  |
| scopes | text |  |  |
| status | text | yes |  |
| expires_at | integer |  |  |
| last_tested_at | integer |  |  |
| last_error | text |  |  |
| connected_by | text |  |  |
| enabled | integer | yes |  |

Indexes: aicon_uq (provider, account) unique.

### ai_conversations

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| user_id | text | yes | users.id |
| title | text | yes |  |
| model | text |  |  |
| web | integer | yes |  |
| summary | text |  |  |
| summary_upto | integer |  |  |
| assumptions | text | yes |  |
| archived_at | integer |  |  |

Indexes: aiconv_user_ix (user_id, updated_at).

### ai_events

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| user_id | text |  |  |
| task_id | text |  |  |
| kind | text | yes |  |
| severity | text | yes |  |
| code | text | yes |  |
| detail | text |  |  |

Indexes: aiev_ix (at); aiev_kind_ix (kind, at).

### ai_memories

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| category | text | yes | ai_memory_categories.id |
| title | text | yes |  |
| body | text | yes |  |
| source | text | yes |  |
| source_ref | text |  |  |
| status | text | yes |  |
| version | integer | yes |  |
| created_by | text |  |  |
| approved_by | text |  |  |
| approved_at | integer |  |  |

Indexes: aimem_ix (status, category).

Checks: `"ai_memories"."status" in ('proposed','approved','rejected','deleted')`.

### ai_memory_categories

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| enabled | integer | yes |  |

### ai_memory_revisions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| memory_id | text | yes | ai_memories.id |
| version | integer | yes |  |
| title | text | yes |  |
| body | text | yes |  |
| status | text | yes |  |
| actor_id | text |  |  |

Indexes: aimemrev_ix (memory_id, at).

### ai_messages

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| conversation_id | text | yes | ai_conversations.id |
| role | text | yes |  |
| body | text | yes |  |
| blocks | text | yes |  |
| attachments | text | yes |  |
| task_id | text |  |  |
| provider | text |  |  |
| model | text |  |  |

Indexes: aimsg_conv_ix (conversation_id, created_at).

Checks: `"ai_messages"."role" in ('user','assistant')`.

### ai_models

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| provider | text | yes |  |
| model | text | yes |  |
| label | text | yes |  |
| kind | text | yes |  |
| caps | text | yes |  |
| price | text |  |  |
| price_source | text |  |  |
| price_checked_on | text |  |  |
| tier | text | yes |  |
| enabled | integer | yes |  |
| available | integer | yes |  |
| discovered_at | integer |  |  |

Indexes: aimodel_uq (provider, model) unique.

Checks: `"ai_models"."kind" in ('text','image','video','voice') and "ai_models"."tier" in ('economy','balanced','quality')`.

### ai_oauth_states

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| connection_id | text | yes | ai_connections.id |
| user_id | text | yes | users.id |
| redirect_uri | text | yes |  |
| expires_at | integer | yes |  |
| used_at | integer |  |  |

### ai_requests

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| actor_id | text |  |  |
| purpose | text | yes |  |
| provider | text | yes |  |
| ok | integer | yes |  |
| detail | text |  |  |
| duration_ms | integer |  |  |

Indexes: ai_at_ix (at).

### ai_task_steps

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| task_id | text | yes | ai_tasks.id |
| kind | text | yes |  |
| label | text | yes |  |
| status | text | yes |  |
| detail | text |  |  |
| finished_at | integer |  |  |

Indexes: aistep_ix (task_id, at).

### ai_tasks

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| user_id | text | yes | users.id |
| conversation_id | text | yes | ai_conversations.id |
| message_id | text |  |  |
| goal | text | yes |  |
| kind | text | yes |  |
| language | text | yes |  |
| provider | text |  |  |
| model | text |  |  |
| requested_model | text |  |  |
| web | integer | yes |  |
| status | text | yes |  |
| plan | text | yes |  |
| transcript | text | yes |  |
| draft | text | yes |  |
| steps | integer | yes |  |
| max_steps | integer | yes |  |
| spend_cap_micros | integer |  |  |
| est_micros | integer | yes |  |
| cost_micros | integer | yes |  |
| error | text |  |  |
| result | text |  |  |
| cancel_requested | integer | yes |  |
| lease_until | integer |  |  |
| attempts | integer | yes |  |
| started_at | integer |  |  |
| finished_at | integer |  |  |
| idempotency_key | text | yes |  |
| retry_of | text |  |  |

Indexes: aitask_idem_uq (idempotency_key) unique; aitask_user_ix (user_id, created_at); aitask_status_ix (status, lease_until); aitask_conv_ix (conversation_id).

Checks: `"ai_tasks"."status" in ('created','planning','running','waiting_approval','executing','verifying','completed','failed','cancelled')`.

### ai_tool_calls

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| task_id | text | yes | ai_tasks.id |
| user_id | text | yes |  |
| call_id | text | yes |  |
| tool | text | yes |  |
| risk | text | yes |  |
| input | text | yes |  |
| output | text |  |  |
| status | text | yes |  |
| error | text |  |  |
| finished_at | integer |  |  |

Indexes: aicall_uq (task_id, call_id) unique; aicall_tool_ix (tool, at).

### ai_usage

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| day | text | yes |  |
| key | text | yes |  |
| user_id | text |  |  |
| task_id | text |  |  |
| conversation_id | text |  |  |
| provider | text | yes |  |
| model | text | yes |  |
| feature | text | yes |  |
| status | text | yes |  |
| est_micros | integer |  |  |
| cost_micros | integer |  |  |
| estimated | integer | yes |  |
| aed_rate_e4 | integer | yes |  |
| input_tokens | integer | yes |  |
| cached_tokens | integer | yes |  |
| output_tokens | integer | yes |  |
| units | real |  |  |
| approval_id | text |  |  |
| settled_at | integer |  |  |

Indexes: aiuse_key_uq (key) unique; aiuse_day_ix (day); aiuse_task_ix (task_id).

Checks: `"ai_usage"."status" in ('reserved','settled','released','failed')`.

### attendance

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| employee_id | text | yes | employees.id |
| day | text | yes |  |
| check_in_at | integer |  |  |
| check_out_at | integer |  |  |
| corrected_by | text |  |  |
| correction_reason | text |  |  |

Indexes: attendance_uq (employee_id, day) unique.

Checks: `"attendance"."check_out_at" is null or "attendance"."check_out_at" >= "attendance"."check_in_at"`.

### audit_logs

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| actor_id | text |  |  |
| action | text | yes |  |
| entity | text | yes |  |
| entity_id | text |  |  |
| detail | text |  |  |
| correlation_id | text |  |  |

Indexes: audit_at_ix (at); audit_entity_ix (entity, entity_id).

### automation_events

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| message_id | text |  |  |
| conversation_id | text |  |  |
| order_id | text |  |  |
| message_at | integer |  |  |
| action | text | yes |  |
| rule | text | yes |  |
| basis | text | yes |  |
| confidence | integer |  |  |
| extracted | text |  |  |
| before | text |  |  |
| after | text |  |  |
| result | text | yes |  |
| actor_id | text |  |  |

Indexes: auto_order_ix (order_id, at); auto_message_ix (message_id); auto_at_ix (at).

Checks: `"automation_events"."basis" in ('confirmed','ai','estimated','corrected')`.

### background_jobs

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| kind | text | yes |  |
| payload | text |  |  |
| status | text | yes |  |
| attempts | integer | yes |  |
| error | text |  |  |
| finished_at | integer |  |  |
| correlation_id | text |  |  |
| dedupe_key | text |  |  |

Indexes: jobs_dedupe_uq (dedupe_key) unique; jobs_status_ix (status, created_at).

### batch_guards

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| ok | integer | yes |  |

Checks: `"batch_guards"."ok" = 1`.

### booking_intents

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| ref | text | yes |  |
| status | text | yes |  |
| basket | text | yes |  |
| message | text | yes |  |
| language | text | yes |  |
| cars | integer | yes |  |
| total_minor | integer | yes |  |
| plans_minor | integer | yes |  |
| expires_at | integer | yes |  |
| used_at | integer |  |  |
| order_id | text |  |  |
| message_id | text |  |  |

Indexes: intent_ref_uq (ref) unique; intent_expires_ix (status, expires_at).

Checks: `"booking_intents"."status" in ('open','used')`.

### campaign_attribution

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| campaign_id | text | yes | campaigns.id |
| customer_id | text | yes | customers.id |
| order_id | text |  | orders.id |
| evidence | text | yes |  |

Indexes: attr_order_uq (order_id) unique.

### campaign_sends

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| campaign_id | text | yes | campaigns.id |
| customer_id | text | yes | customers.id |
| message_id | text |  |  |
| at | integer | yes |  |

### campaigns

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| channel | text | yes |  |
| tracking_code | text |  |  |
| starts_on | text |  |  |
| ends_on | text |  |  |
| budget_minor | integer | yes |  |
| status | text | yes |  |
| audience | text | yes |  |
| template_id | text |  | message_templates.id |
| zone_id | text |  | zones.id |
| notes | text |  |  |

Indexes: camp_code_uq (tracking_code) unique.

### chat_facts

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| conversation_id (key) | text | yes | conversations.id |
| rev | integer | yes |  |
| read_rev | integer | yes |  |
| read_at | integer |  |  |
| inbound | integer | yes |  |
| outbound | integer | yes |  |
| first_at | integer |  |  |
| last_at | integer |  |  |
| waiting_since | integer |  |  |
| marks | text | yes |  |
| replies | text | yes |  |

Indexes: chat_unread_ix (rev).

### closures

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| kind | text | yes |  |
| date_from | text | yes |  |
| date_to | text | yes |  |
| zone_id | text |  | zones.id |

### consent_records

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| customer_id | text | yes | customers.id |
| kind | text | yes |  |
| granted | integer | yes |  |
| source | text | yes |  |
| actor_id | text |  |  |

Indexes: consent_customer_ix (customer_id, at).

### conversation_assignments

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| conversation_id | text | yes | conversations.id |
| user_id | text |  |  |
| actor_id | text |  |  |

### conversations

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| customer_id | text | yes | customers.id |
| phone | text | yes |  |
| status | text | yes |  |
| assigned_to | text |  | users.id |
| unread | integer | yes |  |
| last_message_at | integer |  |  |
| last_inbound_at | integer |  |  |
| last_preview | text |  |  |
| summary | text |  |  |
| intent | text |  |  |

Indexes: conv_phone_uq (phone) unique; conv_last_ix (last_message_at).

### counters

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| key (key) | text | yes |  |
| value | integer | yes |  |

### creative_assets

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| project_id | text | yes | creative_projects.id |
| project_version | integer | yes |  |
| kind | text | yes |  |
| media_id | text | yes | media_assets.id |
| origin | text | yes |  |
| provider | text |  |  |
| model | text |  |  |
| prompt | text |  |  |
| width | integer |  |  |
| height | integer |  |  |
| duration_ms | integer |  |  |
| checks | text |  |  |
| created_by | text |  |  |

Indexes: creasset_ix (project_id, created_at).

### creative_projects

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| user_id | text | yes | users.id |
| conversation_id | text |  |  |
| task_id | text |  |  |
| kind | text | yes |  |
| title | text | yes |  |
| format | text | yes |  |
| content | text | yes |  |
| version | integer | yes |  |
| current_asset_id | text |  |  |
| archived_at | integer |  |  |

Indexes: crea_ix (archived_at, updated_at).

Checks: `"creative_projects"."kind" in ('image','video','caption','calendar','brief')`.

### customer_locations

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| customer_id | text | yes | customers.id |
| label | text |  |  |
| address | text |  |  |
| lat | real |  |  |
| lng | real |  |  |
| source | text | yes |  |
| verified | integer | yes |  |
| original | text |  |  |

Indexes: cloc_customer_ix (customer_id).

Checks: `"customer_locations"."lat" is null or ("customer_locations"."lat" between -90 and 90)`; `"customer_locations"."lng" is null or ("customer_locations"."lng" between -180 and 180)`.

### customer_notes

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| customer_id | text | yes | customers.id |
| author_id | text |  |  |
| body | text | yes |  |

Indexes: cnotes_customer_ix (customer_id).

### customers

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| phone | text |  |  |
| language | text | yes |  |
| status | text | yes |  |
| vip | integer | yes |  |
| source | text |  |  |
| campaign_id | text |  | campaigns.id |
| comm_pref | text | yes |  |
| marketing_consent | integer | yes |  |
| opted_out | integer | yes |  |
| notes | text |  |  |
| merged_into_id | text |  |  |
| erased_at | integer |  |  |

Indexes: customers_phone_uq (phone) unique; customers_created_ix (created_at); customers_name_ix (name).

Checks: `"customers"."status" in ('active','blocked','merged','erased')`.

### districts

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| region_id | text |  | operating_regions.id |
| zone_id | text |  | zones.id |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| lat | real |  |  |
| lng | real |  |  |
| source | text |  |  |
| verified | integer | yes |  |
| active | integer | yes |  |

### employee_availability

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| employee_id | text | yes | employees.id |
| kind | text | yes |  |
| date_from | text | yes |  |
| date_to | text | yes |  |
| reason | text |  |  |

Indexes: emp_avail_ix (employee_id, date_from).

### employee_schedules

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| employee_id | text | yes | employees.id |
| weekday | integer | yes |  |
| start_time | text | yes |  |
| end_time | text | yes |  |

Indexes: emp_sched_uq (employee_id, weekday) unique.

Checks: `"employee_schedules"."weekday" between 0 and 6`.

### employees

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| phone | text |  |  |
| email | text |  |  |
| job_title | text |  |  |
| status | text | yes |  |
| zone_id | text |  | zones.id |
| available | integer | yes |  |
| hired_on | text |  |  |
| notes | text |  |  |

Checks: `"employees"."status" in ('active','on_leave','terminated')`.

### equipment

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| serial | text |  |  |
| status | text | yes |  |
| team_id | text |  | teams.id |
| fleet_vehicle_id | text |  | fleet_vehicles.id |
| purchased_on | text |  |  |
| cost_minor | integer | yes |  |
| next_maintenance_on | text |  |  |
| notes | text |  |  |

### equipment_assignments

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| equipment_id | text | yes | equipment.id |
| team_id | text |  | teams.id |
| actor_id | text |  |  |

### expense_categories

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| kind | text | yes |  |
| code | text |  |  |
| active | integer | yes |  |

Indexes: expcat_code_uq (code) unique.

### expenses

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| category_id | text | yes | expense_categories.id |
| amount_minor | integer | yes |  |
| spent_on | text | yes |  |
| description | text |  |  |
| method | text | yes |  |
| order_id | text |  | orders.id |
| employee_id | text |  | employees.id |
| team_id | text |  | teams.id |
| district_id | text |  | districts.id |
| zone_id | text |  | zones.id |
| vehicle_label | text |  |  |
| fleet_vehicle_id | text |  | fleet_vehicles.id |
| campaign_id | text |  | campaigns.id |
| supplier_id | text |  | suppliers.id |
| recorded_by | text |  |  |
| voided_at | integer |  |  |
| void_reason | text |  |  |
| idempotency_key | text |  |  |

Indexes: exp_idem_uq (idempotency_key) unique; exp_on_ix (spent_on).

Checks: `"expenses"."amount_minor" > 0`.

### feature_flags

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| key (key) | text | yes |  |
| enabled | integer | yes |  |
| updated_at | integer | yes |  |
| updated_by | text |  |  |

### financial_transactions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| kind | text | yes |  |
| source_id | text | yes |  |
| order_id | text |  |  |
| amount_minor | integer | yes |  |
| method | text |  |  |
| actor_id | text |  |  |
| note | text |  |  |

Indexes: ft_source_uq (kind, source_id) unique; ft_at_ix (at).

### fleet_maintenance

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| fleet_vehicle_id | text | yes | fleet_vehicles.id |
| done_on | text | yes |  |
| kind | text | yes |  |
| odometer_km | integer |  |  |
| cost_minor | integer | yes |  |
| next_due_on | text |  |  |
| notes | text |  |  |

Indexes: fleet_maint_ix (fleet_vehicle_id, done_on).

### fleet_vehicles

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| plate | text |  |  |
| make | text |  |  |
| model | text |  |  |
| year | integer |  |  |
| registration_expires_on | text |  |  |
| insurance_expires_on | text |  |  |
| status | text | yes |  |
| daily_capacity | integer |  |  |
| odometer_km | integer |  |  |
| fuel_l_per_100km | real |  |  |
| next_maintenance_on | text |  |  |
| notes | text |  |  |

Checks: `"fleet_vehicles"."status" in ('active','maintenance','inactive')`.

### generated_reports

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| definition_id | text |  | report_definitions.id |
| kind | text | yes |  |
| language | text | yes |  |
| period_from | text | yes |  |
| period_to | text | yes |  |
| data | text | yes |  |
| media_id | text |  | media_assets.id |
| dedupe_key | text |  |  |

Indexes: genrep_uq (dedupe_key) unique.

### geo_aggregates

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| day | text | yes |  |
| zone_id | text | yes |  |
| district_id | text | yes |  |
| orders | integer | yes |  |
| completed | integer | yes |  |
| cancelled | integer | yes |  |
| revenue_minor | integer | yes |  |
| computed_at | integer | yes |  |

### geo_rules

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| zone_id | text | yes | zones.id |
| min_inside | integer | yes |  |
| min_outside | integer | yes |  |
| effective_from | text | yes |  |
| effective_to | text |  |  |
| active | integer | yes |  |
| allow_exceptions | integer | yes |  |
| explanation_en | text | yes |  |
| explanation_ar | text | yes |  |

Checks: `"geo_rules"."min_inside" between 1 and 50 and "geo_rules"."min_outside" between 1 and 50`.

### idempotency_keys

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| key (key) | text | yes |  |
| created_at | integer | yes |  |
| user_id | text |  |  |
| request_hash | text | yes |  |
| response | text |  |  |
| status | integer |  |  |

### imports

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| kind | text | yes |  |
| filename | text |  |  |
| status | text | yes |  |
| total | integer | yes |  |
| inserted | integer | yes |  |
| skipped | integer | yes |  |
| failed | integer | yes |  |
| errors | text |  |  |
| created_ids | text |  |  |
| actor_id | text |  |  |
| rolled_back_at | integer |  |  |

### incidents

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| order_id | text |  | orders.id |
| employee_id | text |  | employees.id |
| severity | text | yes |  |
| body | text | yes |  |
| status | text | yes |  |
| resolution | text |  |  |

### integration_health

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| key (key) | text | yes |  |
| status | text | yes |  |
| adapter | text | yes |  |
| detail | text |  |  |
| last_ok_at | integer |  |  |
| last_error_at | integer |  |  |
| last_error | text |  |  |
| error_count | integer | yes |  |
| checked_at | integer | yes |  |

### inventory_items

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| kind | text | yes |  |
| unit | text | yes |  |
| stock | integer | yes |  |
| reorder_at | integer | yes |  |
| unit_cost_minor | integer | yes |  |
| supplier_id | text |  | suppliers.id |
| usage_per_order | real |  |  |
| active | integer | yes |  |

Checks: `"inventory_items"."stock" >= 0`.

### invoice_items

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| invoice_id | text | yes | invoices.id |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| qty | integer | yes |  |
| unit_minor | integer | yes |  |
| total_minor | integer | yes |  |

### invoices

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| number | text | yes |  |
| kind | text | yes |  |
| order_id | text |  | orders.id |
| payment_id | text |  | payments.id |
| customer_id | text |  | customers.id |
| language | text | yes |  |
| snapshot | text | yes |  |
| total_minor | integer | yes |  |
| media_id | text |  | media_assets.id |
| issued_by | text |  |  |
| voided_at | integer |  |  |
| auto_key | text |  |  |

Indexes: inv_number_uq (number) unique; inv_auto_uq (auto_key) unique; inv_order_ix (order_id).

### kb_chunks

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| document_id | text | yes | kb_documents.id |
| seq | integer | yes |  |
| locator | text | yes |  |
| body | text | yes |  |
| folded | text | yes |  |

Indexes: kbchunk_ix (document_id, seq).

### kb_documents

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| title | text | yes |  |
| filename | text | yes |  |
| mime | text | yes |  |
| media_id | text |  | media_assets.id |
| sha256 | text | yes |  |
| version | integer | yes |  |
| replaces_id | text |  |  |
| status | text | yes |  |
| permission | text |  |  |
| chunks | integer | yes |  |
| chars | integer | yes |  |
| retain_until | text |  |  |
| uploaded_by | text |  |  |
| error | text |  |  |

Indexes: kbdoc_ix (status, created_at).

### live_state

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | integer | yes |  |
| revision | integer | yes |  |
| changed_at | integer | yes |  |

### loyalty_accounts

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| customer_id (key) | text | yes | customers.id |
| balance | integer | yes |  |
| referral_code | text | yes |  |
| created_at | integer | yes |  |

Indexes: loy_code_uq (referral_code) unique.

Checks: `"loyalty_accounts"."balance" >= 0`.

### loyalty_transactions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| customer_id | text | yes | customers.id |
| kind | text | yes |  |
| points | integer | yes |  |
| source_key | text | yes |  |
| order_id | text |  |  |
| reward_id | text |  |  |
| note | text |  |  |
| actor_id | text |  |  |

Indexes: loy_src_uq (source_key) unique; loy_customer_ix (customer_id).

### maintenance_records

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| equipment_id | text | yes | equipment.id |
| done_on | text | yes |  |
| kind | text | yes |  |
| cost_minor | integer | yes |  |
| next_due_on | text |  |  |
| notes | text |  |  |

### media_assets

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| r2_key | text | yes |  |
| mime | text | yes |  |
| size | integer | yes |  |
| kind | text | yes |  |
| sha256 | text |  |  |
| order_id | text |  | orders.id |
| message_id | text |  |  |
| uploaded_by | text |  |  |
| deleted_at | integer |  |  |

Indexes: media_key_uq (r2_key) unique; media_order_ix (order_id).

### media_jobs

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| project_id | text | yes | creative_projects.id |
| user_id | text | yes |  |
| approval_id | text |  |  |
| kind | text | yes |  |
| provider | text | yes |  |
| model | text | yes |  |
| status | text | yes |  |
| request | text | yes |  |
| provider_job_id | text |  |  |
| usage_key | text | yes |  |
| attempts | integer | yes |  |
| error | text |  |  |
| asset_id | text |  |  |
| finished_at | integer |  |  |

Indexes: mediajob_uq (usage_key) unique; mediajob_ix (status, updated_at).

### message_events

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| message_id | text | yes | messages.id |
| status | text | yes |  |
| provider_at | integer |  |  |
| detail | text |  |  |

Indexes: msg_event_uq (message_id, status) unique.

### message_templates

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| language | text | yes |  |
| category | text | yes |  |
| body | text | yes |  |
| approval | text | yes |  |
| purpose | text |  |  |
| active | integer | yes |  |

Indexes: tpl_uq (name, language) unique.

### messages

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| conversation_id | text | yes | conversations.id |
| direction | text | yes |  |
| type | text | yes |  |
| body | text |  |  |
| payload | text |  |  |
| provider_id | text |  |  |
| idempotency_key | text |  |  |
| template_id | text |  |  |
| media_id | text |  |  |
| status | text | yes |  |
| error | text |  |  |
| attempts | integer | yes |  |
| author_id | text |  |  |
| provider_at | integer |  |  |
| order_id | text |  |  |

Indexes: msg_provider_uq (provider_id) unique; msg_idem_uq (idempotency_key) unique; msg_conv_ix (conversation_id, created_at); msg_status_ix (status).

### notification_prefs

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| user_id | text | yes | users.id |
| category | text | yes |  |
| enabled | integer | yes |  |

### notification_reads

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| notification_id | text | yes | notifications.id |
| user_id | text | yes | users.id |
| at | integer | yes |  |

### notifications

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| category | text | yes |  |
| severity | text | yes |  |
| user_id | text |  | users.id |
| permission | text |  |  |
| params | text |  |  |
| link | text |  |  |
| dedupe_key | text |  |  |

Indexes: notif_dedupe_uq (dedupe_key) unique; notif_at_ix (at).

### operating_regions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| west | real | yes |  |
| south | real | yes |  |
| east | real | yes |  |
| north | real | yes |  |
| active | integer | yes |  |

### order_assignments

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| order_id | text | yes | orders.id |
| at | integer | yes |  |
| employee_id | text |  |  |
| team_id | text |  |  |
| actor_id | text |  |  |
| source | text | yes |  |

Indexes: oasg_order_ix (order_id).

### order_exceptions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| kind | text | yes |  |
| order_id | text |  |  |
| conversation_id | text |  |  |
| message_id | text |  |  |
| detail | text |  |  |
| status | text | yes |  |
| resolved_at | integer |  |  |
| resolved_by | text |  |  |
| dedupe_key | text | yes |  |

Indexes: exception_dedupe_uq (dedupe_key) unique; exception_status_ix (status, created_at); exception_order_ix (order_id, status).

Checks: `"order_exceptions"."status" in ('open','resolved','dismissed')`.

### order_items

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| order_vehicle_id | text |  | order_vehicles.id |
| id (key) | text | yes |  |
| order_id | text | yes | orders.id |
| service_id | text |  | services.id |
| kind | text | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| qty | integer | yes |  |
| unit_minor | integer | yes |  |
| total_minor | integer | yes |  |
| duration_min | integer | yes |  |
| taxable | integer | yes |  |
| material_cost_minor | integer | yes |  |

Indexes: oitems_order_ix (order_id); oitems_service_ix (service_id).

Checks: `"order_items"."qty" > 0 and "order_items"."unit_minor" >= 0 and "order_items"."total_minor" = "order_items"."qty" * "order_items"."unit_minor"`.

### order_notes

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| order_id | text | yes | orders.id |
| created_at | integer | yes |  |
| author_id | text |  |  |
| body | text | yes |  |

Indexes: onotes_order_ix (order_id).

### order_rule_decisions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| order_id | text | yes | orders.id |
| kind | text | yes |  |
| value | text | yes |  |
| rule_id | text |  |  |
| vehicle_count | integer | yes |  |
| required_vehicles | integer | yes |  |
| reason | text | yes |  |
| actor_id | text |  |  |

Indexes: rule_decision_order_ix (order_id, at); rule_decision_at_ix (at).

### order_status_history

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| order_id | text | yes | orders.id |
| at | integer | yes |  |
| from_status | text |  |  |
| to_status | text | yes |  |
| actor_id | text |  |  |
| reason | text |  |  |
| override | integer | yes |  |

Indexes: osh_order_ix (order_id, at).

### order_vehicles

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| order_id | text | yes | orders.id |
| position | integer | yes |  |
| vehicle_id | text |  | vehicles.id |
| vehicle_category_id | text |  | vehicle_categories.id |
| label | text |  |  |
| duration_min | integer | yes |  |
| subtotal_minor | integer | yes |  |
| status | text | yes |  |
| started_at | integer |  |  |
| finished_at | integer |  |  |
| done_by | text |  |  |
| skip_reason | text |  |  |
| subscription_id | text |  | subscriptions.id |
| covered_minor | integer | yes |  |
| subscription_value_minor | integer | yes |  |
| requested_plan_id | text |  | subscription_plans.id |

Indexes: order_vehicles_order_ix (order_id, position); order_vehicles_vehicle_ix (vehicle_id).

Checks: `"order_vehicles"."status" in ('pending','washing','done','skipped') and "order_vehicles"."duration_min" > 0`.

### orders

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| ref | text | yes |  |
| customer_id | text | yes | customers.id |
| vehicle_id | text |  | vehicles.id |
| vehicle_category_id | text |  | vehicle_categories.id |
| status | text | yes |  |
| payment_status | text | yes |  |
| source | text | yes |  |
| campaign_id | text |  | campaigns.id |
| conversation_id | text |  | conversations.id |
| ai_generated | integer | yes |  |
| confirmed_by | text |  |  |
| priority | integer | yes |  |
| scheduled_start | integer |  |  |
| scheduled_end | integer |  |  |
| address | text |  |  |
| lat | real |  |  |
| lng | real |  |  |
| location_source | text |  |  |
| location_status | text | yes |  |
| original_location | text |  |  |
| h3 | text |  |  |
| district_id | text |  | districts.id |
| district_estimated | integer | yes |  |
| zone_id | text |  | zones.id |
| coverage | text | yes |  |
| employee_id | text |  | employees.id |
| team_id | text |  | teams.id |
| accepted_at | integer |  |  |
| subtotal_minor | integer | yes |  |
| travel_fee_minor | integer | yes |  |
| discount_minor | integer | yes |  |
| tax_minor | integer | yes |  |
| total_minor | integer | yes |  |
| vat_bp | integer | yes |  |
| promotion_id | text |  | promotions.id |
| paid_minor | integer | yes |  |
| refunded_minor | integer | yes |  |
| payment_method | text |  |  |
| subscription_id | text |  | subscriptions.id |
| subscription_value_minor | integer | yes |  |
| customer_notes | text |  |  |
| internal_notes | text |  |  |
| cancel_reason | text |  |  |
| travel_distance_m | integer |  |  |
| travel_duration_s | integer |  |  |
| travel_estimated | integer | yes |  |
| departed_at | integer |  |  |
| arrived_at | integer |  |  |
| started_at | integer |  |  |
| washed_at | integer |  |  |
| completed_at | integer |  |  |
| cancelled_at | integer |  |  |
| recurring_id | text |  | recurring_bookings.id |
| idempotency_key | text |  |  |
| version | integer | yes |  |
| rating | integer |  |  |
| rating_comment | text |  |  |
| vehicle_count | integer | yes |  |
| fleet_vehicle_id | text |  | fleet_vehicles.id |
| area_status | text | yes |  |
| area_reviewed | integer | yes |  |
| rule_id | text |  | geo_rules.id |
| required_vehicles | integer | yes |  |
| rule_exception | integer | yes |  |
| travel_fee_set | integer | yes |  |
| travel_vat | text |  |  |
| eta_at | integer |  |  |
| eta_by | text |  |  |
| eta_status | text |  |  |
| eta_approx | integer | yes |  |
| eta_confidence | integer |  |  |
| eta_message_id | text |  |  |
| eta_confirmed_at | integer |  |  |
| eta_confirmed_by | text |  |  |
| requested | text |  |  |
| count_unclear | integer | yes |  |
| intent_ref | text |  |  |

Indexes: orders_ref_uq (ref) unique; orders_idem_uq (idempotency_key) unique; orders_status_ix (status, scheduled_start); orders_sched_ix (scheduled_start); orders_created_ix (created_at); orders_customer_ix (customer_id, created_at); orders_zone_ix (zone_id, scheduled_start); orders_district_ix (district_id, scheduled_start); orders_emp_ix (employee_id, scheduled_start); orders_team_ix (team_id, scheduled_start); orders_completed_ix (completed_at); orders_day_ix (COALESCE("scheduled_start", "created_at")); orders_customer_done_ix (customer_id, completed_at); orders_h3_ix (h3).

Checks: `"orders"."status" in ('draft','pending_confirmation','confirmed','scheduled','assigned','on_the_way','arrived','washing','quality_check','completed','cancelled')`; `"orders"."subtotal_minor" >= 0 and "orders"."travel_fee_minor" >= 0 and "orders"."discount_minor" >= 0 and "orders"."tax_minor" >= 0 and "orders"."total_minor" >= 0`; `"orders"."paid_minor" >= 0 and "orders"."paid_minor" - "orders"."refunded_minor" <= "orders"."total_minor"`; `"orders"."refunded_minor" >= 0 and "orders"."refunded_minor" <= "orders"."paid_minor"`; `"orders"."rating" is null or "orders"."rating" between 1 and 5`.

### package_items

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| package_id | text | yes | services.id |
| service_id | text | yes | services.id |
| qty | integer | yes |  |

Indexes: pkg_items_uq (package_id, service_id) unique.

### payments

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| order_id | text |  | orders.id |
| subscription_id | text |  | subscriptions.id |
| customer_id | text |  | customers.id |
| amount_minor | integer | yes |  |
| refunded_minor | integer | yes |  |
| method | text | yes |  |
| received_at | integer | yes |  |
| reference | text |  |  |
| note | text |  |  |
| idempotency_key | text | yes |  |
| recorded_by | text |  |  |
| reconciliation_id | text |  | reconciliations.id |
| provider | text | yes |  |

Indexes: pay_idem_uq (idempotency_key) unique; pay_order_ix (order_id); pay_at_ix (received_at).

Checks: `"payments"."amount_minor" > 0 and "payments"."refunded_minor" >= 0 and "payments"."refunded_minor" <= "payments"."amount_minor"`.

### permissions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| area | text | yes |  |

### promotions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| code | text | yes |  |
| name | text | yes |  |
| kind | text | yes |  |
| value | integer | yes |  |
| min_order_minor | integer | yes |  |
| max_uses | integer |  |  |
| used_count | integer | yes |  |
| starts_on | text |  |  |
| ends_on | text |  |  |
| campaign_id | text |  | campaigns.id |
| active | integer | yes |  |

Indexes: promo_code_uq (code) unique.

Checks: `"promotions"."max_uses" is null or "promotions"."used_count" <= "promotions"."max_uses"`; `"promotions"."value" >= 0 and ("promotions"."kind" = 'fixed' or "promotions"."value" <= 10000)`.

### purchases

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| supplier_id | text |  | suppliers.id |
| item_id | text | yes | inventory_items.id |
| qty | integer | yes |  |
| total_minor | integer | yes |  |
| purchased_on | text | yes |  |
| expense_id | text |  | expenses.id |
| recorded_by | text |  |  |
| idempotency_key | text | yes |  |

Indexes: purchase_idem_uq (idempotency_key) unique.

Checks: `"purchases"."qty" > 0 and "purchases"."total_minor" >= 0`.

### quick_replies

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| title | text | yes |  |
| body_ar | text | yes |  |
| body_en | text | yes |  |
| sort | integer | yes |  |
| active | integer | yes |  |

### rate_limits

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| key (key) | text | yes |  |
| count | integer | yes |  |
| reset_at | integer | yes |  |

### reconciliations

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| day | text | yes |  |
| method | text | yes |  |
| expected_minor | integer | yes |  |
| counted_minor | integer | yes |  |
| difference_minor | integer | yes |  |
| note | text |  |  |
| closed_by | text |  |  |

Indexes: recon_uq (day, method) unique.

Checks: `"reconciliations"."difference_minor" = "reconciliations"."counted_minor" - "reconciliations"."expected_minor"`.

### recurring_bookings

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| customer_id | text | yes | customers.id |
| vehicle_id | text |  | vehicles.id |
| location_id | text |  | customer_locations.id |
| service_id | text | yes | services.id |
| interval_days | integer | yes |  |
| time | text | yes |  |
| next_on | text | yes |  |
| ends_on | text |  |  |
| active | integer | yes |  |

Checks: `"recurring_bookings"."interval_days" between 1 and 365`.

### referrals

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| referrer_id | text | yes | customers.id |
| referred_id | text | yes | customers.id |
| status | text | yes |  |
| rewarded_at | integer |  |  |

Indexes: referred_uq (referred_id) unique.

Checks: `"referrals"."referrer_id" <> "referrals"."referred_id"`.

### refunds

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| payment_id | text | yes | payments.id |
| order_id | text |  | orders.id |
| amount_minor | integer | yes |  |
| method | text | yes |  |
| reason | text | yes |  |
| idempotency_key | text | yes |  |
| recorded_by | text |  |  |

Indexes: refund_idem_uq (idempotency_key) unique; refund_pay_ix (payment_id).

Checks: `"refunds"."amount_minor" > 0`.

### report_definitions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| kind | text | yes |  |
| language | text | yes |  |
| hour | integer | yes |  |
| recipients | text |  |  |
| active | integer | yes |  |

Checks: `"report_definitions"."hour" between 0 and 23 and "report_definitions"."kind" in ('daily','weekly','monthly')`.

### request_metrics

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| hour | integer | yes |  |
| route | text | yes |  |
| requests | integer | yes |  |
| errors | integer | yes |  |
| auth_failures | integer | yes |  |
| total_ms | integer | yes |  |
| max_ms | integer | yes |  |

### resource_slots

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| resource | text | yes |  |
| slot | integer | yes |  |
| order_id | text | yes | orders.id |

Indexes: slots_order_ix (order_id).

### rewards

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| points | integer | yes |  |
| value_minor | integer | yes |  |
| active | integer | yes |  |

Checks: `"rewards"."points" > 0`.

### role_permissions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| role_id | text | yes | roles.id |
| permission_id | text | yes | permissions.id |

### roles

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| system | integer | yes |  |
| created_at | integer | yes |  |

### route_plans

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| day | text | yes |  |
| name | text |  |  |
| team_id | text |  | teams.id |
| employee_id | text |  | employees.id |
| status | text | yes |  |
| provider | text | yes |  |
| approximate | integer | yes |  |
| distance_m | integer | yes |  |
| duration_s | integer | yes |  |
| fuel_cost_minor | integer | yes |  |
| geometry | text |  |  |
| created_by | text |  |  |

Indexes: route_day_ix (day).

### route_stops

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| plan_id | text | yes | route_plans.id |
| order_id | text | yes | orders.id |
| seq | integer | yes |  |
| distance_m | integer | yes |  |
| duration_s | integer | yes |  |

Indexes: route_stops_uq (plan_id, order_id) unique.

### service_categories

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| sort | integer | yes |  |
| active | integer | yes |  |

### service_prices

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| service_id | text | yes | services.id |
| vehicle_category_id | text |  | vehicle_categories.id |
| price_minor | integer | yes |  |
| effective_from | text | yes |  |
| effective_to | text |  |  |

Indexes: sprices_ix (service_id, vehicle_category_id, effective_from).

Checks: `"service_prices"."price_minor" >= 0`.

### services

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| category_id | text |  | service_categories.id |
| kind | text | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| description_en | text |  |  |
| description_ar | text |  |  |
| duration_min | integer | yes |  |
| taxable | integer | yes |  |
| active | integer | yes |  |
| is_public | integer | yes |  |
| sort | integer | yes |  |
| material_cost_minor | integer | yes |  |

Checks: `"services"."duration_min" between 0 and 1440`; `"services"."kind" in ('service','package','addon')`.

### sessions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| user_id | text | yes | users.id |
| created_at | integer | yes |  |
| expires_at | integer | yes |  |
| last_seen_at | integer | yes |  |
| user_agent | text |  |  |

Indexes: sessions_user_ix (user_id); sessions_exp_ix (expires_at).

### settings

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| key (key) | text | yes |  |
| value | text | yes |  |
| is_public | integer | yes |  |
| updated_at | integer | yes |  |
| updated_by | text |  |  |

### social_publications

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| approval_id | text | yes |  |
| connection_id | text | yes | ai_connections.id |
| asset_id | text | yes | creative_assets.id |
| project_id | text | yes |  |
| caption | text | yes |  |
| options | text | yes |  |
| status | text | yes |  |
| container_id | text |  |  |
| provider_ref | text |  |  |
| permalink | text |  |  |
| response | text |  |  |
| error | text |  |  |
| attempts | integer | yes |  |
| published_at | integer |  |  |

Indexes: socpub_app_uq (approval_id) unique; socpub_ix (status, updated_at).

### stock_movements

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| item_id | text | yes | inventory_items.id |
| kind | text | yes |  |
| qty | integer | yes |  |
| unit_cost_minor | integer | yes |  |
| team_id | text |  | teams.id |
| order_id | text |  | orders.id |
| note | text |  |  |
| actor_id | text |  |  |
| idempotency_key | text | yes |  |

Indexes: sm_idem_uq (idempotency_key) unique; sm_item_ix (item_id, at).

### subscription_plans

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| period | text | yes |  |
| valid_days | integer | yes |  |
| credits | integer | yes |  |
| price_minor | integer | yes |  |
| max_vehicles | integer | yes |  |
| vehicle_category_id | text |  | vehicle_categories.id |
| service_id | text |  | services.id |
| cancellation_policy | text |  |  |
| active | integer | yes |  |

Checks: `"subscription_plans"."credits" > 0 and "subscription_plans"."price_minor" >= 0 and "subscription_plans"."valid_days" > 0`.

### subscription_reservations

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| subscription_id | text | yes | subscriptions.id |
| order_id | text | yes | orders.id |
| order_vehicle_id | text | yes | order_vehicles.id |
| status | text | yes |  |
| actor_id | text |  |  |

Indexes: subs_hold_uq (order_vehicle_id) unique; subs_hold_sub_ix (subscription_id, status).

Checks: `"subscription_reservations"."status" in ('held','consumed','released')`.

### subscription_usage

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| subscription_id | text | yes | subscriptions.id |
| order_id | text | yes | orders.id |
| delta | integer | yes |  |
| actor_id | text |  |  |
| order_vehicle_id | text |  | order_vehicles.id |

Indexes: subs_usage_vehicle_uq (order_vehicle_id, delta) unique; subs_usage_order_ix (order_id).

### subscription_vehicles

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| subscription_id | text | yes | subscriptions.id |
| vehicle_id | text | yes | vehicles.id |

### subscriptions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| customer_id | text | yes | customers.id |
| plan_id | text | yes | subscription_plans.id |
| status | text | yes |  |
| starts_on | text | yes |  |
| expires_on | text | yes |  |
| valid_days | integer | yes |  |
| credits_reserved | integer | yes |  |
| opening_used | integer | yes |  |
| activated_at | integer |  |  |
| activated_by_order_id | text |  |  |
| vat_bp | integer | yes |  |
| import_key | text |  |  |
| credits_total | integer | yes |  |
| credits_used | integer | yes |  |
| price_minor | integer | yes |  |
| paid_minor | integer | yes |  |
| renewed_from_id | text |  |  |
| cancel_reason | text |  |  |

Indexes: subs_customer_ix (customer_id); subs_renew_uq (renewed_from_id) unique; subs_import_uq (import_key) unique.

Checks: `"subscriptions"."credits_used" >= 0 and "subscriptions"."credits_used" <= "subscriptions"."credits_total"`; `"subscriptions"."paid_minor" >= 0 and "subscriptions"."paid_minor" <= "subscriptions"."price_minor"`.

### suppliers

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| phone | text |  |  |
| email | text |  |  |
| notes | text |  |  |
| active | integer | yes |  |

### team_members

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| team_id | text | yes | teams.id |
| employee_id | text | yes | employees.id |

Indexes: team_members_uq (team_id, employee_id) unique; team_members_emp_ix (employee_id).

### team_stock

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| team_id | text | yes | teams.id |
| item_id | text | yes | inventory_items.id |
| qty | integer | yes |  |

Checks: `"team_stock"."qty" >= 0`.

### teams

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| leader_id | text |  | employees.id |
| zone_id | text |  | zones.id |
| vehicle_label | text |  |  |
| daily_capacity | integer | yes |  |
| available | integer | yes |  |
| active | integer | yes |  |
| fleet_vehicle_id | text |  | fleet_vehicles.id |

### travel_estimates

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| key (key) | text | yes |  |
| distance_m | integer | yes |  |
| duration_s | integer | yes |  |
| provider | text | yes |  |
| approximate | integer | yes |  |
| expires_at | integer | yes |  |

### travel_fee_decisions

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| at | integer | yes |  |
| order_id | text | yes | orders.id |
| from_minor | integer | yes |  |
| to_minor | integer | yes |  |
| suggested_minor | integer |  |  |
| vat_treatment | text | yes |  |
| reason | text | yes |  |
| actor_id | text |  |  |

Indexes: travel_fee_order_ix (order_id, at).

### user_roles

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| user_id | text | yes | users.id |
| role_id | text | yes | roles.id |

### users

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| email | text | yes |  |
| name | text | yes |  |
| password_hash | text |  |  |
| locale | text | yes |  |
| active | integer | yes |  |
| must_change_password | integer | yes |  |
| employee_id | text |  | employees.id |
| last_login_at | integer |  |  |
| deleted_at | integer |  |  |

Indexes: users_email_uq (email) unique; users_employee_uq (employee_id) unique.

### vehicle_categories

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| sort | integer | yes |  |
| active | integer | yes |  |

### vehicles

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| customer_id | text | yes | customers.id |
| make | text |  |  |
| model | text |  |  |
| category_id | text |  | vehicle_categories.id |
| color | text |  |  |
| plate | text |  |  |
| notes | text |  |  |
| preferred_service_id | text |  | services.id |
| active | integer | yes |  |

Indexes: vehicles_customer_ix (customer_id).

### webhook_events

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| received_at | integer | yes |  |
| provider | text | yes |  |
| event_key | text | yes |  |
| payload | text |  |  |
| status | text | yes |  |
| attempts | integer | yes |  |
| error | text |  |  |
| processed_at | integer |  |  |
| correlation_id | text |  |  |

Indexes: wh_key_uq (provider, event_key) unique; wh_status_ix (status, received_at).

### whatsapp_accounts

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| phone_number_id | text | yes |  |
| display_phone | text |  |  |
| adapter | text | yes |  |
| active | integer | yes |  |

Indexes: wa_acc_uq (phone_number_id) unique.

### whatsapp_link

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| app_id | text | yes |  |
| verified | text | yes |  |
| verified_at | integer | yes |  |
| attempt_hash | text |  |  |
| expires_at | integer |  |  |
| linked_at | integer |  |  |
| phone_id | text |  |  |
| waba_id | text |  |  |
| credential | text |  |  |
| linked_by | text |  |  |
| contacts_state | text |  |  |
| history_state | text |  |  |
| history_progress | integer | yes |  |
| history_at | integer |  |  |
| sync_error | text |  |  |
| analysis_task | text |  |  |

### work_breaks

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| name | text | yes |  |
| team_id | text |  | teams.id |
| start_time | text | yes |  |
| end_time | text | yes |  |
| active | integer | yes |  |

### zone_services

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| zone_id | text | yes | zones.id |
| service_id | text | yes | services.id |
| available | integer | yes |  |

### zones

| Column | Type | Required | Refers to |
|---|---|:-:|---|
| id (key) | text | yes |  |
| created_at | integer | yes |  |
| updated_at | integer | yes |  |
| region_id | text |  | operating_regions.id |
| code | text | yes |  |
| name_en | text | yes |  |
| name_ar | text | yes |  |
| color | text | yes |  |
| active | integer | yes |  |
| priority | integer | yes |  |
| geometry | text |  |  |
| area_km2 | real |  |  |
| west | real |  |  |
| south | real |  |  |
| east | real |  |  |
| north | real |  |  |
| approved | integer | yes |  |
| synthetic | integer | yes |  |
| open_time | text |  |  |
| close_time | text |  |  |
| daily_capacity | integer |  |  |
| travel_fee_minor | integer | yes |  |
| min_order_minor | integer | yes |  |
| deleted_at | integer |  |  |

Indexes: zones_code_uq (code) unique; zones_bbox_ix (active, west, east).
