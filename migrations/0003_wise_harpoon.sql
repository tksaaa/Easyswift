CREATE INDEX `orders_day_ix` ON `orders` (COALESCE("scheduled_start", "created_at"));--> statement-breakpoint
CREATE INDEX `orders_customer_done_ix` ON `orders` (`customer_id`,`completed_at`);
