CREATE TABLE `ai_approval_events` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`approval_id` text NOT NULL,
	`kind` text NOT NULL,
	`actor_id` text,
	`payload_hash` text NOT NULL,
	`note` text
);
--> statement-breakpoint
CREATE INDEX `aiappev_ix` ON `ai_approval_events` (`approval_id`,`at`);--> statement-breakpoint
CREATE TABLE `ai_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`action` text NOT NULL,
	`task_id` text,
	`conversation_id` text,
	`requested_by` text NOT NULL,
	`reason` text,
	`payload` text NOT NULL,
	`payload_hash` text NOT NULL,
	`preview` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` integer NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	`note` text,
	`approved_hash` text,
	`executed_at` integer,
	`result` text,
	`supersedes_id` text,
	FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `aiapp_status_ix` ON `ai_approvals` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `aiapp_task_ix` ON `ai_approvals` (`task_id`);--> statement-breakpoint
CREATE TABLE `ai_artifacts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_id` text NOT NULL,
	`conversation_id` text,
	`task_id` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`media_id` text,
	`body` text,
	`permission` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `aiart_user_ix` ON `ai_artifacts` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ai_budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`scope` text NOT NULL,
	`scope_id` text DEFAULT '' NOT NULL,
	`limit_minor` integer NOT NULL,
	`warn_bp` integer DEFAULT 8000 NOT NULL,
	`hard` integer DEFAULT 1 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`updated_by` text,
	CONSTRAINT "aibud_ck" CHECK("ai_budgets"."scope" in ('monthly','daily','provider','model','user','task','image','video','voice','whatsapp','research') and "ai_budgets"."limit_minor" >= 0 and "ai_budgets"."warn_bp" between 0 and 10000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aibud_uq` ON `ai_budgets` (`scope`,`scope_id`);--> statement-breakpoint
CREATE TABLE `ai_campaign_recipients` (
	`campaign_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`language` text NOT NULL,
	`template_id` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`skip_reason` text,
	`message_id` text,
	`at` integer,
	PRIMARY KEY(`campaign_id`, `customer_id`),
	FOREIGN KEY (`campaign_id`) REFERENCES `ai_campaigns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `ai_campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_id` text NOT NULL,
	`task_id` text,
	`conversation_id` text,
	`name` text NOT NULL,
	`segment` text NOT NULL,
	`template_ar` text,
	`template_en` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`eligible` integer DEFAULT 0 NOT NULL,
	`excluded` text DEFAULT '{}' NOT NULL,
	`est_cost_micros` integer,
	`campaign_id` text,
	`finished_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`template_ar`) REFERENCES `message_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`template_en`) REFERENCES `message_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `aicamp_ix` ON `ai_campaigns` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `ai_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`provider` text NOT NULL,
	`account` text,
	`external_id` text,
	`credential` text,
	`credential_hint` text,
	`refresh_credential` text,
	`client_id` text,
	`client_credential` text,
	`scopes` text,
	`status` text DEFAULT 'not_connected' NOT NULL,
	`expires_at` integer,
	`last_tested_at` integer,
	`last_error` text,
	`connected_by` text,
	`enabled` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aicon_uq` ON `ai_connections` (`provider`,`account`);--> statement-breakpoint
CREATE TABLE `ai_conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`model` text,
	`web` integer DEFAULT 0 NOT NULL,
	`summary` text,
	`summary_upto` integer,
	`assumptions` text DEFAULT '{}' NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `aiconv_user_ix` ON `ai_conversations` (`user_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `ai_events` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_id` text,
	`task_id` text,
	`kind` text NOT NULL,
	`severity` text DEFAULT 'info' NOT NULL,
	`code` text NOT NULL,
	`detail` text
);
--> statement-breakpoint
CREATE INDEX `aiev_ix` ON `ai_events` (`at`);--> statement-breakpoint
CREATE INDEX `aiev_kind_ix` ON `ai_events` (`kind`,`at`);--> statement-breakpoint
CREATE TABLE `ai_memories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`category` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`source` text DEFAULT 'owner' NOT NULL,
	`source_ref` text,
	`status` text DEFAULT 'approved' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text,
	`approved_by` text,
	`approved_at` integer,
	FOREIGN KEY (`category`) REFERENCES `ai_memory_categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "aimem_ck" CHECK("ai_memories"."status" in ('proposed','approved','rejected','deleted'))
);
--> statement-breakpoint
CREATE INDEX `aimem_ix` ON `ai_memories` (`status`,`category`);--> statement-breakpoint
CREATE TABLE `ai_memory_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_memory_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`memory_id` text NOT NULL,
	`version` integer NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`status` text NOT NULL,
	`actor_id` text,
	FOREIGN KEY (`memory_id`) REFERENCES `ai_memories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `aimemrev_ix` ON `ai_memory_revisions` (`memory_id`,`at`);--> statement-breakpoint
CREATE TABLE `ai_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`conversation_id` text NOT NULL,
	`role` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`blocks` text DEFAULT '[]' NOT NULL,
	`attachments` text DEFAULT '[]' NOT NULL,
	`task_id` text,
	`provider` text,
	`model` text,
	FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "aimsg_ck" CHECK("ai_messages"."role" in ('user','assistant'))
);
--> statement-breakpoint
CREATE INDEX `aimsg_conv_ix` ON `ai_messages` (`conversation_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ai_models` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`label` text NOT NULL,
	`kind` text NOT NULL,
	`caps` text DEFAULT '{}' NOT NULL,
	`price` text,
	`price_source` text,
	`price_checked_on` text,
	`tier` text DEFAULT 'balanced' NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`available` integer DEFAULT 0 NOT NULL,
	`discovered_at` integer,
	CONSTRAINT "aimodel_ck" CHECK("ai_models"."kind" in ('text','image','video','voice') and "ai_models"."tier" in ('economy','balanced','quality'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aimodel_uq` ON `ai_models` (`provider`,`model`);--> statement-breakpoint
CREATE TABLE `ai_oauth_states` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`connection_id` text NOT NULL,
	`user_id` text NOT NULL,
	`redirect_uri` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`connection_id`) REFERENCES `ai_connections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `ai_task_steps` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`task_id` text NOT NULL,
	`kind` text NOT NULL,
	`label` text NOT NULL,
	`status` text DEFAULT 'done' NOT NULL,
	`detail` text,
	`finished_at` integer,
	FOREIGN KEY (`task_id`) REFERENCES `ai_tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `aistep_ix` ON `ai_task_steps` (`task_id`,`at`);--> statement-breakpoint
CREATE TABLE `ai_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`message_id` text,
	`goal` text NOT NULL,
	`kind` text DEFAULT 'general' NOT NULL,
	`language` text DEFAULT 'ar' NOT NULL,
	`provider` text,
	`model` text,
	`requested_model` text,
	`web` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'created' NOT NULL,
	`plan` text DEFAULT '[]' NOT NULL,
	`transcript` text DEFAULT '[]' NOT NULL,
	`draft` text DEFAULT '' NOT NULL,
	`steps` integer DEFAULT 0 NOT NULL,
	`max_steps` integer DEFAULT 12 NOT NULL,
	`spend_cap_micros` integer,
	`est_micros` integer DEFAULT 0 NOT NULL,
	`cost_micros` integer DEFAULT 0 NOT NULL,
	`error` text,
	`result` text,
	`cancel_requested` integer DEFAULT 0 NOT NULL,
	`lease_until` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`idempotency_key` text NOT NULL,
	`retry_of` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "aitask_ck" CHECK("ai_tasks"."status" in ('created','planning','running','waiting_approval','executing','verifying','completed','failed','cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aitask_idem_uq` ON `ai_tasks` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `aitask_user_ix` ON `ai_tasks` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `aitask_status_ix` ON `ai_tasks` (`status`,`lease_until`);--> statement-breakpoint
CREATE INDEX `aitask_conv_ix` ON `ai_tasks` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `ai_tool_calls` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`task_id` text NOT NULL,
	`user_id` text NOT NULL,
	`call_id` text NOT NULL,
	`tool` text NOT NULL,
	`risk` text NOT NULL,
	`input` text NOT NULL,
	`output` text,
	`status` text DEFAULT 'running' NOT NULL,
	`error` text,
	`finished_at` integer,
	FOREIGN KEY (`task_id`) REFERENCES `ai_tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aicall_uq` ON `ai_tool_calls` (`task_id`,`call_id`);--> statement-breakpoint
CREATE INDEX `aicall_tool_ix` ON `ai_tool_calls` (`tool`,`at`);--> statement-breakpoint
CREATE TABLE `ai_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`day` text NOT NULL,
	`key` text NOT NULL,
	`user_id` text,
	`task_id` text,
	`conversation_id` text,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`feature` text NOT NULL,
	`status` text DEFAULT 'reserved' NOT NULL,
	`est_micros` integer,
	`cost_micros` integer,
	`estimated` integer DEFAULT 0 NOT NULL,
	`aed_rate_e4` integer NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`cached_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`units` real,
	`approval_id` text,
	`settled_at` integer,
	CONSTRAINT "aiuse_ck" CHECK("ai_usage"."status" in ('reserved','settled','released','failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aiuse_key_uq` ON `ai_usage` (`key`);--> statement-breakpoint
CREATE INDEX `aiuse_day_ix` ON `ai_usage` (`day`);--> statement-breakpoint
CREATE INDEX `aiuse_task_ix` ON `ai_usage` (`task_id`);--> statement-breakpoint
CREATE TABLE `creative_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`project_id` text NOT NULL,
	`project_version` integer NOT NULL,
	`kind` text NOT NULL,
	`media_id` text NOT NULL,
	`origin` text NOT NULL,
	`provider` text,
	`model` text,
	`prompt` text,
	`width` integer,
	`height` integer,
	`duration_ms` integer,
	`checks` text,
	`created_by` text,
	FOREIGN KEY (`project_id`) REFERENCES `creative_projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `creasset_ix` ON `creative_assets` (`project_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `creative_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_id` text NOT NULL,
	`conversation_id` text,
	`task_id` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`format` text DEFAULT 'post' NOT NULL,
	`content` text DEFAULT '{}' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`current_asset_id` text,
	`archived_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "crea_ck" CHECK("creative_projects"."kind" in ('image','video','caption','calendar','brief'))
);
--> statement-breakpoint
CREATE INDEX `crea_ix` ON `creative_projects` (`archived_at`,`updated_at`);--> statement-breakpoint
CREATE TABLE `kb_chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`document_id` text NOT NULL,
	`seq` integer NOT NULL,
	`locator` text NOT NULL,
	`body` text NOT NULL,
	`folded` text NOT NULL,
	FOREIGN KEY (`document_id`) REFERENCES `kb_documents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `kbchunk_ix` ON `kb_chunks` (`document_id`,`seq`);--> statement-breakpoint
CREATE TABLE `kb_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`title` text NOT NULL,
	`filename` text NOT NULL,
	`mime` text NOT NULL,
	`media_id` text,
	`sha256` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`replaces_id` text,
	`status` text DEFAULT 'indexed' NOT NULL,
	`permission` text,
	`chunks` integer DEFAULT 0 NOT NULL,
	`chars` integer DEFAULT 0 NOT NULL,
	`retain_until` text,
	`uploaded_by` text,
	`error` text,
	FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `kbdoc_ix` ON `kb_documents` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `media_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`approval_id` text,
	`kind` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`request` text NOT NULL,
	`provider_job_id` text,
	`usage_key` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`error` text,
	`asset_id` text,
	`finished_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `creative_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mediajob_uq` ON `media_jobs` (`usage_key`);--> statement-breakpoint
CREATE INDEX `mediajob_ix` ON `media_jobs` (`status`,`updated_at`);--> statement-breakpoint
CREATE TABLE `social_publications` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`approval_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`project_id` text NOT NULL,
	`caption` text NOT NULL,
	`options` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`container_id` text,
	`provider_ref` text,
	`permalink` text,
	`response` text,
	`error` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`published_at` integer,
	FOREIGN KEY (`connection_id`) REFERENCES `ai_connections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `creative_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `socpub_app_uq` ON `social_publications` (`approval_id`);--> statement-breakpoint
CREATE INDEX `socpub_ix` ON `social_publications` (`status`,`updated_at`);