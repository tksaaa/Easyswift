CREATE TABLE `whatsapp_link` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text NOT NULL,
	`verified` text NOT NULL,
	`verified_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`attempt_hash` text,
	`expires_at` integer,
	`linked_at` integer,
	`phone_id` text,
	`waba_id` text,
	`credential` text
);
