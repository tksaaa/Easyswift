CREATE TABLE `ai_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`actor_id` text,
	`purpose` text NOT NULL,
	`provider` text NOT NULL,
	`ok` integer NOT NULL,
	`detail` text,
	`duration_ms` integer
);
--> statement-breakpoint
CREATE INDEX `ai_at_ix` ON `ai_requests` (`at`);--> statement-breakpoint
CREATE TABLE `attendance` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`employee_id` text NOT NULL,
	`day` text NOT NULL,
	`check_in_at` integer,
	`check_out_at` integer,
	`corrected_by` text,
	`correction_reason` text,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attendance_ck" CHECK("attendance"."check_out_at" is null or "attendance"."check_out_at" >= "attendance"."check_in_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_uq` ON `attendance` (`employee_id`,`day`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text,
	`detail` text,
	`correlation_id` text
);
--> statement-breakpoint
CREATE INDEX `audit_at_ix` ON `audit_logs` (`at`);--> statement-breakpoint
CREATE INDEX `audit_entity_ix` ON `audit_logs` (`entity`,`entity_id`);--> statement-breakpoint
CREATE TABLE `background_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`kind` text NOT NULL,
	`payload` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`error` text,
	`finished_at` integer,
	`correlation_id` text,
	`dedupe_key` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_dedupe_uq` ON `background_jobs` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `jobs_status_ix` ON `background_jobs` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `batch_guards` (
	`ok` integer NOT NULL,
	CONSTRAINT "batch_guard_ck" CHECK("batch_guards"."ok" = 1)
);
--> statement-breakpoint
CREATE TABLE `campaign_attribution` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`campaign_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`order_id` text,
	`evidence` text NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attr_order_uq` ON `campaign_attribution` (`order_id`);--> statement-breakpoint
CREATE TABLE `campaign_sends` (
	`campaign_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`message_id` text,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`campaign_id`, `customer_id`),
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`channel` text DEFAULT 'whatsapp' NOT NULL,
	`tracking_code` text,
	`starts_on` text,
	`ends_on` text,
	`budget_minor` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`audience` text DEFAULT 'inactive' NOT NULL,
	`template_id` text,
	`zone_id` text,
	`notes` text,
	FOREIGN KEY (`template_id`) REFERENCES `message_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `camp_code_uq` ON `campaigns` (`tracking_code`);--> statement-breakpoint
CREATE TABLE `closures` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'holiday' NOT NULL,
	`date_from` text NOT NULL,
	`date_to` text NOT NULL,
	`zone_id` text,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `consent_records` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`kind` text NOT NULL,
	`granted` integer NOT NULL,
	`source` text NOT NULL,
	`actor_id` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `consent_customer_ix` ON `consent_records` (`customer_id`,`at`);--> statement-breakpoint
CREATE TABLE `conversation_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`conversation_id` text NOT NULL,
	`user_id` text,
	`actor_id` text,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`phone` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`assigned_to` text,
	`unread` integer DEFAULT 0 NOT NULL,
	`last_message_at` integer,
	`last_inbound_at` integer,
	`last_preview` text,
	`summary` text,
	`intent` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conv_phone_uq` ON `conversations` (`phone`);--> statement-breakpoint
CREATE INDEX `conv_last_ix` ON `conversations` (`last_message_at`);--> statement-breakpoint
CREATE TABLE `counters` (
	`key` text PRIMARY KEY NOT NULL,
	`value` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `customer_locations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`label` text,
	`address` text,
	`lat` real,
	`lng` real,
	`source` text DEFAULT 'manual_pin' NOT NULL,
	`verified` integer DEFAULT 0 NOT NULL,
	`original` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cloc_lat_ck" CHECK("customer_locations"."lat" is null or ("customer_locations"."lat" between -90 and 90)),
	CONSTRAINT "cloc_lng_ck" CHECK("customer_locations"."lng" is null or ("customer_locations"."lng" between -180 and 180))
);
--> statement-breakpoint
CREATE INDEX `cloc_customer_ix` ON `customer_locations` (`customer_id`);--> statement-breakpoint
CREATE TABLE `customer_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`author_id` text,
	`body` text NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `cnotes_customer_ix` ON `customer_notes` (`customer_id`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`language` text DEFAULT 'ar' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`vip` integer DEFAULT 0 NOT NULL,
	`source` text,
	`campaign_id` text,
	`comm_pref` text DEFAULT 'whatsapp' NOT NULL,
	`marketing_consent` integer DEFAULT 0 NOT NULL,
	`opted_out` integer DEFAULT 0 NOT NULL,
	`notes` text,
	`merged_into_id` text,
	`erased_at` integer,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "customers_status_ck" CHECK("customers"."status" in ('active','blocked','merged','erased'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_phone_uq` ON `customers` (`phone`);--> statement-breakpoint
CREATE INDEX `customers_created_ix` ON `customers` (`created_at`);--> statement-breakpoint
CREATE INDEX `customers_name_ix` ON `customers` (`name`);--> statement-breakpoint
CREATE TABLE `districts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`region_id` text,
	`zone_id` text,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`lat` real,
	`lng` real,
	`source` text,
	`verified` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`region_id`) REFERENCES `operating_regions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `employee_availability` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`employee_id` text NOT NULL,
	`kind` text DEFAULT 'leave' NOT NULL,
	`date_from` text NOT NULL,
	`date_to` text NOT NULL,
	`reason` text,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `emp_avail_ix` ON `employee_availability` (`employee_id`,`date_from`);--> statement-breakpoint
CREATE TABLE `employee_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`employee_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "emp_sched_wd_ck" CHECK("employee_schedules"."weekday" between 0 and 6)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `emp_sched_uq` ON `employee_schedules` (`employee_id`,`weekday`);--> statement-breakpoint
CREATE TABLE `employees` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`email` text,
	`job_title` text,
	`status` text DEFAULT 'active' NOT NULL,
	`zone_id` text,
	`available` integer DEFAULT 1 NOT NULL,
	`hired_on` text,
	`notes` text,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "emp_status_ck" CHECK("employees"."status" in ('active','on_leave','terminated'))
);
--> statement-breakpoint
CREATE TABLE `equipment` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`serial` text,
	`status` text DEFAULT 'available' NOT NULL,
	`team_id` text,
	`purchased_on` text,
	`cost_minor` integer DEFAULT 0 NOT NULL,
	`next_maintenance_on` text,
	`notes` text,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `equipment_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`equipment_id` text NOT NULL,
	`team_id` text,
	`actor_id` text,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `expense_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`kind` text DEFAULT 'operating' NOT NULL,
	`code` text,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expcat_code_uq` ON `expense_categories` (`code`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`category_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`spent_on` text NOT NULL,
	`description` text,
	`method` text DEFAULT 'cash' NOT NULL,
	`order_id` text,
	`employee_id` text,
	`team_id` text,
	`district_id` text,
	`zone_id` text,
	`vehicle_label` text,
	`campaign_id` text,
	`supplier_id` text,
	`recorded_by` text,
	`voided_at` integer,
	`void_reason` text,
	`idempotency_key` text,
	FOREIGN KEY (`category_id`) REFERENCES `expense_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`district_id`) REFERENCES `districts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "exp_ck" CHECK("expenses"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exp_idem_uq` ON `expenses` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `exp_on_ix` ON `expenses` (`spent_on`);--> statement-breakpoint
CREATE TABLE `feature_flags` (
	`key` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `financial_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`kind` text NOT NULL,
	`source_id` text NOT NULL,
	`order_id` text,
	`amount_minor` integer NOT NULL,
	`method` text,
	`actor_id` text,
	`note` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ft_source_uq` ON `financial_transactions` (`kind`,`source_id`);--> statement-breakpoint
CREATE INDEX `ft_at_ix` ON `financial_transactions` (`at`);--> statement-breakpoint
CREATE TABLE `generated_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`definition_id` text,
	`kind` text NOT NULL,
	`language` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`data` text NOT NULL,
	`media_id` text,
	`dedupe_key` text,
	FOREIGN KEY (`definition_id`) REFERENCES `report_definitions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `genrep_uq` ON `generated_reports` (`dedupe_key`);--> statement-breakpoint
CREATE TABLE `geo_aggregates` (
	`day` text NOT NULL,
	`zone_id` text NOT NULL,
	`district_id` text NOT NULL,
	`orders` integer NOT NULL,
	`completed` integer NOT NULL,
	`cancelled` integer NOT NULL,
	`revenue_minor` integer NOT NULL,
	`computed_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`day`, `zone_id`, `district_id`)
);
--> statement-breakpoint
CREATE TABLE `idempotency_keys` (
	`key` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_id` text,
	`request_hash` text NOT NULL,
	`response` text,
	`status` integer
);
--> statement-breakpoint
CREATE TABLE `imports` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`kind` text NOT NULL,
	`filename` text,
	`status` text NOT NULL,
	`total` integer NOT NULL,
	`inserted` integer DEFAULT 0 NOT NULL,
	`skipped` integer DEFAULT 0 NOT NULL,
	`failed` integer DEFAULT 0 NOT NULL,
	`errors` text,
	`created_ids` text,
	`actor_id` text,
	`rolled_back_at` integer
);
--> statement-breakpoint
CREATE TABLE `incidents` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`order_id` text,
	`employee_id` text,
	`severity` text DEFAULT 'low' NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`resolution` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `integration_health` (
	`key` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`adapter` text NOT NULL,
	`detail` text,
	`last_ok_at` integer,
	`last_error_at` integer,
	`last_error` text,
	`error_count` integer DEFAULT 0 NOT NULL,
	`checked_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`kind` text DEFAULT 'consumable' NOT NULL,
	`unit` text DEFAULT 'pcs' NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`reorder_at` integer DEFAULT 0 NOT NULL,
	`unit_cost_minor` integer DEFAULT 0 NOT NULL,
	`supplier_id` text,
	`usage_per_order` real,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "inv_stock_ck" CHECK("inventory_items"."stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE `invoice_items` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_id` text NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`qty` integer NOT NULL,
	`unit_minor` integer NOT NULL,
	`total_minor` integer NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`number` text NOT NULL,
	`kind` text DEFAULT 'invoice' NOT NULL,
	`order_id` text,
	`payment_id` text,
	`customer_id` text,
	`language` text NOT NULL,
	`snapshot` text NOT NULL,
	`total_minor` integer NOT NULL,
	`media_id` text,
	`issued_by` text,
	`voided_at` integer,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inv_number_uq` ON `invoices` (`number`);--> statement-breakpoint
CREATE INDEX `inv_order_ix` ON `invoices` (`order_id`);--> statement-breakpoint
CREATE TABLE `loyalty_accounts` (
	`customer_id` text PRIMARY KEY NOT NULL,
	`balance` integer DEFAULT 0 NOT NULL,
	`referral_code` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "loy_ck" CHECK("loyalty_accounts"."balance" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loy_code_uq` ON `loyalty_accounts` (`referral_code`);--> statement-breakpoint
CREATE TABLE `loyalty_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`kind` text NOT NULL,
	`points` integer NOT NULL,
	`source_key` text NOT NULL,
	`order_id` text,
	`reward_id` text,
	`note` text,
	`actor_id` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loy_src_uq` ON `loyalty_transactions` (`source_key`);--> statement-breakpoint
CREATE INDEX `loy_customer_ix` ON `loyalty_transactions` (`customer_id`);--> statement-breakpoint
CREATE TABLE `maintenance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`equipment_id` text NOT NULL,
	`done_on` text NOT NULL,
	`kind` text DEFAULT 'service' NOT NULL,
	`cost_minor` integer DEFAULT 0 NOT NULL,
	`next_due_on` text,
	`notes` text,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`r2_key` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`kind` text NOT NULL,
	`sha256` text,
	`order_id` text,
	`message_id` text,
	`uploaded_by` text,
	`deleted_at` integer,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_key_uq` ON `media_assets` (`r2_key`);--> statement-breakpoint
CREATE INDEX `media_order_ix` ON `media_assets` (`order_id`);--> statement-breakpoint
CREATE TABLE `message_events` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`message_id` text NOT NULL,
	`status` text NOT NULL,
	`provider_at` integer,
	`detail` text,
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `msg_event_uq` ON `message_events` (`message_id`,`status`);--> statement-breakpoint
CREATE TABLE `message_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`language` text DEFAULT 'ar' NOT NULL,
	`category` text DEFAULT 'utility' NOT NULL,
	`body` text NOT NULL,
	`approval` text DEFAULT 'draft' NOT NULL,
	`purpose` text,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tpl_uq` ON `message_templates` (`name`,`language`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`conversation_id` text NOT NULL,
	`direction` text NOT NULL,
	`type` text NOT NULL,
	`body` text,
	`payload` text,
	`provider_id` text,
	`idempotency_key` text,
	`template_id` text,
	`media_id` text,
	`status` text DEFAULT 'received' NOT NULL,
	`error` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`author_id` text,
	`provider_at` integer,
	`order_id` text,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `msg_provider_uq` ON `messages` (`provider_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `msg_idem_uq` ON `messages` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `msg_conv_ix` ON `messages` (`conversation_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `msg_status_ix` ON `messages` (`status`);--> statement-breakpoint
CREATE TABLE `notification_prefs` (
	`user_id` text NOT NULL,
	`category` text NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`user_id`, `category`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `notification_reads` (
	`notification_id` text NOT NULL,
	`user_id` text NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`notification_id`, `user_id`),
	FOREIGN KEY (`notification_id`) REFERENCES `notifications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`category` text NOT NULL,
	`severity` text DEFAULT 'info' NOT NULL,
	`user_id` text,
	`permission` text,
	`params` text,
	`link` text,
	`dedupe_key` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notif_dedupe_uq` ON `notifications` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `notif_at_ix` ON `notifications` (`at`);--> statement-breakpoint
CREATE TABLE `operating_regions` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`west` real NOT NULL,
	`south` real NOT NULL,
	`east` real NOT NULL,
	`north` real NOT NULL,
	`active` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `order_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`employee_id` text,
	`team_id` text,
	`actor_id` text,
	`source` text DEFAULT 'manual' NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `oasg_order_ix` ON `order_assignments` (`order_id`);--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`service_id` text,
	`kind` text NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`qty` integer DEFAULT 1 NOT NULL,
	`unit_minor` integer NOT NULL,
	`total_minor` integer NOT NULL,
	`duration_min` integer DEFAULT 0 NOT NULL,
	`taxable` integer DEFAULT 1 NOT NULL,
	`material_cost_minor` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "oitems_ck" CHECK("order_items"."qty" > 0 and "order_items"."unit_minor" >= 0 and "order_items"."total_minor" = "order_items"."qty" * "order_items"."unit_minor")
);
--> statement-breakpoint
CREATE INDEX `oitems_order_ix` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `oitems_service_ix` ON `order_items` (`service_id`);--> statement-breakpoint
CREATE TABLE `order_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`author_id` text,
	`body` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `onotes_order_ix` ON `order_notes` (`order_id`);--> statement-breakpoint
CREATE TABLE `order_status_history` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`actor_id` text,
	`reason` text,
	`override` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `osh_order_ix` ON `order_status_history` (`order_id`,`at`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`ref` text NOT NULL,
	`customer_id` text NOT NULL,
	`vehicle_id` text,
	`vehicle_category_id` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`payment_status` text DEFAULT 'unpaid' NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`campaign_id` text,
	`conversation_id` text,
	`ai_generated` integer DEFAULT 0 NOT NULL,
	`confirmed_by` text,
	`priority` integer DEFAULT 0 NOT NULL,
	`scheduled_start` integer,
	`scheduled_end` integer,
	`address` text,
	`lat` real,
	`lng` real,
	`location_source` text,
	`location_status` text DEFAULT 'missing' NOT NULL,
	`original_location` text,
	`h3` text,
	`district_id` text,
	`district_estimated` integer DEFAULT 0 NOT NULL,
	`zone_id` text,
	`coverage` text DEFAULT 'unknown' NOT NULL,
	`employee_id` text,
	`team_id` text,
	`accepted_at` integer,
	`subtotal_minor` integer DEFAULT 0 NOT NULL,
	`travel_fee_minor` integer DEFAULT 0 NOT NULL,
	`discount_minor` integer DEFAULT 0 NOT NULL,
	`tax_minor` integer DEFAULT 0 NOT NULL,
	`total_minor` integer DEFAULT 0 NOT NULL,
	`vat_bp` integer DEFAULT 0 NOT NULL,
	`promotion_id` text,
	`paid_minor` integer DEFAULT 0 NOT NULL,
	`refunded_minor` integer DEFAULT 0 NOT NULL,
	`payment_method` text,
	`subscription_id` text,
	`subscription_value_minor` integer DEFAULT 0 NOT NULL,
	`customer_notes` text,
	`internal_notes` text,
	`cancel_reason` text,
	`travel_distance_m` integer,
	`travel_duration_s` integer,
	`travel_estimated` integer DEFAULT 1 NOT NULL,
	`departed_at` integer,
	`arrived_at` integer,
	`started_at` integer,
	`washed_at` integer,
	`completed_at` integer,
	`cancelled_at` integer,
	`recurring_id` text,
	`idempotency_key` text,
	`version` integer DEFAULT 1 NOT NULL,
	`rating` integer,
	`rating_comment` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`district_id`) REFERENCES `districts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`promotion_id`) REFERENCES `promotions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recurring_id`) REFERENCES `recurring_bookings`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "orders_status_ck" CHECK("orders"."status" in ('draft','pending_confirmation','confirmed','scheduled','assigned','on_the_way','arrived','washing','quality_check','completed','cancelled')),
	CONSTRAINT "orders_money_ck" CHECK("orders"."subtotal_minor" >= 0 and "orders"."travel_fee_minor" >= 0 and "orders"."discount_minor" >= 0 and "orders"."tax_minor" >= 0 and "orders"."total_minor" >= 0),
	CONSTRAINT "orders_paid_ck" CHECK("orders"."paid_minor" >= 0 and "orders"."paid_minor" - "orders"."refunded_minor" <= "orders"."total_minor"),
	CONSTRAINT "orders_refund_ck" CHECK("orders"."refunded_minor" >= 0 and "orders"."refunded_minor" <= "orders"."paid_minor"),
	CONSTRAINT "orders_rating_ck" CHECK("orders"."rating" is null or "orders"."rating" between 1 and 5)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_ref_uq` ON `orders` (`ref`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_idem_uq` ON `orders` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `orders_status_ix` ON `orders` (`status`,`scheduled_start`);--> statement-breakpoint
CREATE INDEX `orders_sched_ix` ON `orders` (`scheduled_start`);--> statement-breakpoint
CREATE INDEX `orders_created_ix` ON `orders` (`created_at`);--> statement-breakpoint
CREATE INDEX `orders_customer_ix` ON `orders` (`customer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_zone_ix` ON `orders` (`zone_id`,`scheduled_start`);--> statement-breakpoint
CREATE INDEX `orders_district_ix` ON `orders` (`district_id`,`scheduled_start`);--> statement-breakpoint
CREATE INDEX `orders_emp_ix` ON `orders` (`employee_id`,`scheduled_start`);--> statement-breakpoint
CREATE INDEX `orders_team_ix` ON `orders` (`team_id`,`scheduled_start`);--> statement-breakpoint
CREATE INDEX `orders_completed_ix` ON `orders` (`completed_at`);--> statement-breakpoint
CREATE INDEX `orders_h3_ix` ON `orders` (`h3`);--> statement-breakpoint
CREATE TABLE `package_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`package_id` text NOT NULL,
	`service_id` text NOT NULL,
	`qty` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`package_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pkg_items_uq` ON `package_items` (`package_id`,`service_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`order_id` text,
	`subscription_id` text,
	`customer_id` text,
	`amount_minor` integer NOT NULL,
	`refunded_minor` integer DEFAULT 0 NOT NULL,
	`method` text NOT NULL,
	`received_at` integer NOT NULL,
	`reference` text,
	`note` text,
	`idempotency_key` text NOT NULL,
	`recorded_by` text,
	`reconciliation_id` text,
	`provider` text DEFAULT 'manual' NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reconciliation_id`) REFERENCES `reconciliations`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pay_ck" CHECK("payments"."amount_minor" > 0 and "payments"."refunded_minor" >= 0 and "payments"."refunded_minor" <= "payments"."amount_minor")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pay_idem_uq` ON `payments` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `pay_order_ix` ON `payments` (`order_id`);--> statement-breakpoint
CREATE INDEX `pay_at_ix` ON `payments` (`received_at`);--> statement-breakpoint
CREATE TABLE `permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`area` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `promotions` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'percent' NOT NULL,
	`value` integer NOT NULL,
	`min_order_minor` integer DEFAULT 0 NOT NULL,
	`max_uses` integer,
	`used_count` integer DEFAULT 0 NOT NULL,
	`starts_on` text,
	`ends_on` text,
	`campaign_id` text,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "promo_uses_ck" CHECK("promotions"."max_uses" is null or "promotions"."used_count" <= "promotions"."max_uses"),
	CONSTRAINT "promo_val_ck" CHECK("promotions"."value" >= 0 and ("promotions"."kind" = 'fixed' or "promotions"."value" <= 10000))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `promo_code_uq` ON `promotions` (`code`);--> statement-breakpoint
CREATE TABLE `purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`supplier_id` text,
	`item_id` text NOT NULL,
	`qty` integer NOT NULL,
	`total_minor` integer NOT NULL,
	`purchased_on` text NOT NULL,
	`expense_id` text,
	`recorded_by` text,
	`idempotency_key` text NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "purchase_ck" CHECK("purchases"."qty" > 0 and "purchases"."total_minor" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_idem_uq` ON `purchases` (`idempotency_key`);--> statement-breakpoint
CREATE TABLE `quick_replies` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`title` text NOT NULL,
	`body_ar` text NOT NULL,
	`body_en` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reconciliations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`day` text NOT NULL,
	`method` text NOT NULL,
	`expected_minor` integer NOT NULL,
	`counted_minor` integer NOT NULL,
	`difference_minor` integer NOT NULL,
	`note` text,
	`closed_by` text,
	CONSTRAINT "recon_ck" CHECK("reconciliations"."difference_minor" = "reconciliations"."counted_minor" - "reconciliations"."expected_minor")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recon_uq` ON `reconciliations` (`day`,`method`);--> statement-breakpoint
CREATE TABLE `recurring_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`vehicle_id` text,
	`location_id` text,
	`service_id` text NOT NULL,
	`interval_days` integer NOT NULL,
	`time` text NOT NULL,
	`next_on` text NOT NULL,
	`ends_on` text,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `customer_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "recur_ck" CHECK("recurring_bookings"."interval_days" between 1 and 365)
);
--> statement-breakpoint
CREATE TABLE `referrals` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`referrer_id` text NOT NULL,
	`referred_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`rewarded_at` integer,
	FOREIGN KEY (`referrer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`referred_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ref_self_ck" CHECK("referrals"."referrer_id" <> "referrals"."referred_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `referred_uq` ON `referrals` (`referred_id`);--> statement-breakpoint
CREATE TABLE `refunds` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`payment_id` text NOT NULL,
	`order_id` text,
	`amount_minor` integer NOT NULL,
	`method` text NOT NULL,
	`reason` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`recorded_by` text,
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "refund_ck" CHECK("refunds"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `refund_idem_uq` ON `refunds` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `refund_pay_ix` ON `refunds` (`payment_id`);--> statement-breakpoint
CREATE TABLE `report_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'daily' NOT NULL,
	`language` text DEFAULT 'ar' NOT NULL,
	`hour` integer DEFAULT 21 NOT NULL,
	`recipients` text,
	`active` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "repdef_ck" CHECK("report_definitions"."hour" between 0 and 23 and "report_definitions"."kind" in ('daily','weekly','monthly'))
);
--> statement-breakpoint
CREATE TABLE `request_metrics` (
	`hour` integer NOT NULL,
	`route` text NOT NULL,
	`requests` integer DEFAULT 0 NOT NULL,
	`errors` integer DEFAULT 0 NOT NULL,
	`auth_failures` integer DEFAULT 0 NOT NULL,
	`total_ms` integer DEFAULT 0 NOT NULL,
	`max_ms` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`hour`, `route`)
);
--> statement-breakpoint
CREATE TABLE `resource_slots` (
	`resource` text NOT NULL,
	`slot` integer NOT NULL,
	`order_id` text NOT NULL,
	PRIMARY KEY(`resource`, `slot`),
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `slots_order_ix` ON `resource_slots` (`order_id`);--> statement-breakpoint
CREATE TABLE `rewards` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`points` integer NOT NULL,
	`value_minor` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rewards_ck" CHECK("rewards"."points" > 0)
);
--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`role_id` text NOT NULL,
	`permission_id` text NOT NULL,
	PRIMARY KEY(`role_id`, `permission_id`),
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`system` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `route_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`day` text NOT NULL,
	`name` text,
	`team_id` text,
	`employee_id` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`provider` text NOT NULL,
	`approximate` integer DEFAULT 1 NOT NULL,
	`distance_m` integer DEFAULT 0 NOT NULL,
	`duration_s` integer DEFAULT 0 NOT NULL,
	`fuel_cost_minor` integer DEFAULT 0 NOT NULL,
	`geometry` text,
	`created_by` text,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `route_day_ix` ON `route_plans` (`day`);--> statement-breakpoint
CREATE TABLE `route_stops` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`order_id` text NOT NULL,
	`seq` integer NOT NULL,
	`distance_m` integer DEFAULT 0 NOT NULL,
	`duration_s` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `route_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `route_stops_uq` ON `route_stops` (`plan_id`,`order_id`);--> statement-breakpoint
CREATE TABLE `service_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `service_prices` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`service_id` text NOT NULL,
	`vehicle_category_id` text,
	`price_minor` integer NOT NULL,
	`effective_from` text NOT NULL,
	`effective_to` text,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sprices_ck" CHECK("service_prices"."price_minor" >= 0)
);
--> statement-breakpoint
CREATE INDEX `sprices_ix` ON `service_prices` (`service_id`,`vehicle_category_id`,`effective_from`);--> statement-breakpoint
CREATE TABLE `services` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`category_id` text,
	`kind` text DEFAULT 'service' NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`description_en` text,
	`description_ar` text,
	`duration_min` integer DEFAULT 60 NOT NULL,
	`taxable` integer DEFAULT 1 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`is_public` integer DEFAULT 0 NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`material_cost_minor` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `service_categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "services_dur_ck" CHECK("services"."duration_min" between 0 and 1440),
	CONSTRAINT "services_kind_ck" CHECK("services"."kind" in ('service','package','addon'))
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`expires_at` integer NOT NULL,
	`last_seen_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_agent` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_ix` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_exp_ix` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`is_public` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`item_id` text NOT NULL,
	`kind` text NOT NULL,
	`qty` integer NOT NULL,
	`unit_cost_minor` integer DEFAULT 0 NOT NULL,
	`team_id` text,
	`order_id` text,
	`note` text,
	`actor_id` text,
	`idempotency_key` text NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sm_idem_uq` ON `stock_movements` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `sm_item_ix` ON `stock_movements` (`item_id`,`at`);--> statement-breakpoint
CREATE TABLE `subscription_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`period` text DEFAULT 'monthly' NOT NULL,
	`valid_days` integer DEFAULT 30 NOT NULL,
	`credits` integer NOT NULL,
	`price_minor` integer NOT NULL,
	`max_vehicles` integer DEFAULT 1 NOT NULL,
	`vehicle_category_id` text,
	`service_id` text,
	`cancellation_policy` text,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`vehicle_category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "plan_ck" CHECK("subscription_plans"."credits" > 0 and "subscription_plans"."price_minor" >= 0 and "subscription_plans"."valid_days" > 0)
);
--> statement-breakpoint
CREATE TABLE `subscription_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`subscription_id` text NOT NULL,
	`order_id` text NOT NULL,
	`delta` integer NOT NULL,
	`actor_id` text,
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subs_usage_uq` ON `subscription_usage` (`order_id`,`delta`);--> statement-breakpoint
CREATE TABLE `subscription_vehicles` (
	`subscription_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	PRIMARY KEY(`subscription_id`, `vehicle_id`),
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`starts_on` text NOT NULL,
	`expires_on` text NOT NULL,
	`credits_total` integer NOT NULL,
	`credits_used` integer DEFAULT 0 NOT NULL,
	`price_minor` integer NOT NULL,
	`paid_minor` integer DEFAULT 0 NOT NULL,
	`renewed_from_id` text,
	`cancel_reason` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "subs_credits_ck" CHECK("subscriptions"."credits_used" >= 0 and "subscriptions"."credits_used" <= "subscriptions"."credits_total"),
	CONSTRAINT "subs_paid_ck" CHECK("subscriptions"."paid_minor" >= 0 and "subscriptions"."paid_minor" <= "subscriptions"."price_minor")
);
--> statement-breakpoint
CREATE INDEX `subs_customer_ix` ON `subscriptions` (`customer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `subs_renew_uq` ON `subscriptions` (`renewed_from_id`);--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`email` text,
	`notes` text,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `team_members` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`team_id` text NOT NULL,
	`employee_id` text NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_members_uq` ON `team_members` (`team_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `team_members_emp_ix` ON `team_members` (`employee_id`);--> statement-breakpoint
CREATE TABLE `team_stock` (
	`team_id` text NOT NULL,
	`item_id` text NOT NULL,
	`qty` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`team_id`, `item_id`),
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "team_stock_ck" CHECK("team_stock"."qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE `teams` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`leader_id` text,
	`zone_id` text,
	`vehicle_label` text,
	`daily_capacity` integer DEFAULT 8 NOT NULL,
	`available` integer DEFAULT 1 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`leader_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `travel_estimates` (
	`key` text PRIMARY KEY NOT NULL,
	`distance_m` integer NOT NULL,
	`duration_s` integer NOT NULL,
	`provider` text NOT NULL,
	`approximate` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_roles` (
	`user_id` text NOT NULL,
	`role_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `role_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text,
	`locale` text DEFAULT 'ar' NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`must_change_password` integer DEFAULT 0 NOT NULL,
	`employee_id` text,
	`last_login_at` integer,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_uq` ON `users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_employee_uq` ON `users` (`employee_id`);--> statement-breakpoint
CREATE TABLE `vehicle_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`customer_id` text NOT NULL,
	`make` text,
	`model` text,
	`category_id` text,
	`color` text,
	`plate` text,
	`notes` text,
	`preferred_service_id` text,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`preferred_service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `vehicles_customer_ix` ON `vehicles` (`customer_id`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`received_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`provider` text NOT NULL,
	`event_key` text NOT NULL,
	`payload` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`error` text,
	`processed_at` integer,
	`correlation_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wh_key_uq` ON `webhook_events` (`provider`,`event_key`);--> statement-breakpoint
CREATE INDEX `wh_status_ix` ON `webhook_events` (`status`,`received_at`);--> statement-breakpoint
CREATE TABLE `whatsapp_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`phone_number_id` text NOT NULL,
	`display_phone` text,
	`adapter` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wa_acc_uq` ON `whatsapp_accounts` (`phone_number_id`);--> statement-breakpoint
CREATE TABLE `zone_services` (
	`zone_id` text NOT NULL,
	`service_id` text NOT NULL,
	`available` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`zone_id`, `service_id`),
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `zones` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`region_id` text,
	`code` text NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`color` text DEFAULT '#35559E' NOT NULL,
	`active` integer DEFAULT 0 NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`geometry` text,
	`area_km2` real,
	`west` real,
	`south` real,
	`east` real,
	`north` real,
	`approved` integer DEFAULT 0 NOT NULL,
	`synthetic` integer DEFAULT 0 NOT NULL,
	`open_time` text,
	`close_time` text,
	`daily_capacity` integer,
	`travel_fee_minor` integer DEFAULT 0 NOT NULL,
	`min_order_minor` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`region_id`) REFERENCES `operating_regions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `zones_code_uq` ON `zones` (`code`);--> statement-breakpoint
CREATE INDEX `zones_bbox_ix` ON `zones` (`active`,`west`,`east`);