CREATE TABLE `fleet_maintenance` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`fleet_vehicle_id` text NOT NULL,
	`done_on` text NOT NULL,
	`kind` text DEFAULT 'service' NOT NULL,
	`odometer_km` integer,
	`cost_minor` integer DEFAULT 0 NOT NULL,
	`next_due_on` text,
	`notes` text,
	FOREIGN KEY (`fleet_vehicle_id`) REFERENCES `fleet_vehicles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `fleet_maint_ix` ON `fleet_maintenance` (`fleet_vehicle_id`,`done_on`);--> statement-breakpoint
CREATE TABLE `fleet_vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`plate` text,
	`make` text,
	`model` text,
	`year` integer,
	`registration_expires_on` text,
	`insurance_expires_on` text,
	`status` text DEFAULT 'active' NOT NULL,
	`daily_capacity` integer,
	`odometer_km` integer,
	`fuel_l_per_100km` real,
	`next_maintenance_on` text,
	`notes` text,
	CONSTRAINT "fleet_status_ck" CHECK("fleet_vehicles"."status" in ('active','maintenance','inactive'))
);
--> statement-breakpoint
CREATE TABLE `geo_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name_en` text NOT NULL,
	`name_ar` text NOT NULL,
	`zone_id` text NOT NULL,
	`min_inside` integer DEFAULT 1 NOT NULL,
	`min_outside` integer DEFAULT 3 NOT NULL,
	`effective_from` text NOT NULL,
	`effective_to` text,
	`active` integer DEFAULT 1 NOT NULL,
	`allow_exceptions` integer DEFAULT 1 NOT NULL,
	`explanation_en` text NOT NULL,
	`explanation_ar` text NOT NULL,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "geo_rule_ck" CHECK("geo_rules"."min_inside" between 1 and 50 and "geo_rules"."min_outside" between 1 and 50)
);
--> statement-breakpoint
CREATE TABLE `order_rule_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`order_id` text NOT NULL,
	`kind` text NOT NULL,
	`value` text NOT NULL,
	`rule_id` text,
	`vehicle_count` integer NOT NULL,
	`required_vehicles` integer NOT NULL,
	`reason` text NOT NULL,
	`actor_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `rule_decision_order_ix` ON `order_rule_decisions` (`order_id`,`at`);--> statement-breakpoint
CREATE INDEX `rule_decision_at_ix` ON `order_rule_decisions` (`at`);--> statement-breakpoint
CREATE TABLE `order_vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`order_id` text NOT NULL,
	`position` integer DEFAULT 1 NOT NULL,
	`vehicle_id` text,
	`vehicle_category_id` text,
	`label` text,
	`duration_min` integer DEFAULT 40 NOT NULL,
	`subtotal_minor` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`done_by` text,
	`skip_reason` text,
	`subscription_id` text,
	`covered_minor` integer DEFAULT 0 NOT NULL,
	`subscription_value_minor` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_vehicle_ck" CHECK("order_vehicles"."status" in ('pending','washing','done','skipped') and "order_vehicles"."duration_min" > 0)
);
--> statement-breakpoint
CREATE INDEX `order_vehicles_order_ix` ON `order_vehicles` (`order_id`,`position`);--> statement-breakpoint
CREATE INDEX `order_vehicles_vehicle_ix` ON `order_vehicles` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `subscription_reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`subscription_id` text NOT NULL,
	`order_id` text NOT NULL,
	`order_vehicle_id` text NOT NULL,
	`status` text DEFAULT 'held' NOT NULL,
	`actor_id` text,
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_vehicle_id`) REFERENCES `order_vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "subs_hold_ck" CHECK("subscription_reservations"."status" in ('held','consumed','released'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subs_hold_uq` ON `subscription_reservations` (`order_vehicle_id`) WHERE "subscription_reservations"."status" <> 'released';--> statement-breakpoint
CREATE INDEX `subs_hold_sub_ix` ON `subscription_reservations` (`subscription_id`,`status`);--> statement-breakpoint
CREATE TABLE `travel_fee_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`order_id` text NOT NULL,
	`from_minor` integer NOT NULL,
	`to_minor` integer NOT NULL,
	`suggested_minor` integer,
	`vat_treatment` text NOT NULL,
	`reason` text NOT NULL,
	`actor_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `travel_fee_order_ix` ON `travel_fee_decisions` (`order_id`,`at`);--> statement-breakpoint
CREATE TABLE `work_breaks` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`name` text NOT NULL,
	`team_id` text,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
DROP INDEX `subs_usage_uq`;--> statement-breakpoint
ALTER TABLE `subscription_usage` ADD `order_vehicle_id` text REFERENCES order_vehicles(id);--> statement-breakpoint
CREATE UNIQUE INDEX `subs_usage_vehicle_uq` ON `subscription_usage` (`order_vehicle_id`,`delta`);--> statement-breakpoint
CREATE INDEX `subs_usage_order_ix` ON `subscription_usage` (`order_id`);--> statement-breakpoint
ALTER TABLE `equipment` ADD `fleet_vehicle_id` text REFERENCES fleet_vehicles(id);--> statement-breakpoint
ALTER TABLE `expenses` ADD `fleet_vehicle_id` text REFERENCES fleet_vehicles(id);--> statement-breakpoint
ALTER TABLE `order_items` ADD `order_vehicle_id` text REFERENCES order_vehicles(id);--> statement-breakpoint
ALTER TABLE `orders` ADD `vehicle_count` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `fleet_vehicle_id` text REFERENCES fleet_vehicles(id);--> statement-breakpoint
ALTER TABLE `orders` ADD `area_status` text DEFAULT 'review' NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `area_reviewed` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `rule_id` text REFERENCES geo_rules(id);--> statement-breakpoint
ALTER TABLE `orders` ADD `required_vehicles` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `rule_exception` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `travel_fee_set` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `travel_vat` text;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `valid_days` integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `credits_reserved` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `opening_used` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `activated_at` integer;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `activated_by_order_id` text;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `vat_bp` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `import_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `subs_import_uq` ON `subscriptions` (`import_key`);--> statement-breakpoint
ALTER TABLE `teams` ADD `fleet_vehicle_id` text REFERENCES fleet_vehicles(id);