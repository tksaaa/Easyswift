CREATE TABLE `automation_events` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`message_id` text,
	`conversation_id` text,
	`order_id` text,
	`message_at` integer,
	`action` text NOT NULL,
	`rule` text NOT NULL,
	`basis` text NOT NULL,
	`confidence` integer,
	`extracted` text,
	`before` text,
	`after` text,
	`result` text NOT NULL,
	`actor_id` text,
	CONSTRAINT "auto_basis_ck" CHECK("automation_events"."basis" in ('confirmed','ai','estimated','corrected'))
);
--> statement-breakpoint
CREATE INDEX `auto_order_ix` ON `automation_events` (`order_id`,`at`);--> statement-breakpoint
CREATE INDEX `auto_message_ix` ON `automation_events` (`message_id`);--> statement-breakpoint
CREATE INDEX `auto_at_ix` ON `automation_events` (`at`);--> statement-breakpoint
CREATE TABLE `booking_intents` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`ref` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`basket` text NOT NULL,
	`message` text NOT NULL,
	`language` text NOT NULL,
	`cars` integer NOT NULL,
	`total_minor` integer NOT NULL,
	`plans_minor` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`order_id` text,
	`message_id` text,
	CONSTRAINT "intent_status_ck" CHECK("booking_intents"."status" in ('open','used'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `intent_ref_uq` ON `booking_intents` (`ref`);--> statement-breakpoint
CREATE INDEX `intent_expires_ix` ON `booking_intents` (`status`,`expires_at`);--> statement-breakpoint
CREATE TABLE `live_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `order_exceptions` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`kind` text NOT NULL,
	`order_id` text,
	`conversation_id` text,
	`message_id` text,
	`detail` text,
	`status` text DEFAULT 'open' NOT NULL,
	`resolved_at` integer,
	`resolved_by` text,
	`dedupe_key` text NOT NULL,
	CONSTRAINT "exception_status_ck" CHECK("order_exceptions"."status" in ('open','resolved','dismissed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exception_dedupe_uq` ON `order_exceptions` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `exception_status_ix` ON `order_exceptions` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `exception_order_ix` ON `order_exceptions` (`order_id`,`status`);--> statement-breakpoint
ALTER TABLE `invoices` ADD `auto_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `inv_auto_uq` ON `invoices` (`auto_key`);--> statement-breakpoint
ALTER TABLE `order_vehicles` ADD `requested_plan_id` text REFERENCES subscription_plans(id);--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_at` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_by` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_status` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_approx` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_confidence` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_message_id` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_confirmed_at` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `eta_confirmed_by` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `requested` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `count_unclear` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `intent_ref` text;