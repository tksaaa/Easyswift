CREATE TABLE `chat_facts` (
	`conversation_id` text PRIMARY KEY NOT NULL,
	`rev` integer DEFAULT 1 NOT NULL,
	`read_rev` integer DEFAULT 0 NOT NULL,
	`read_at` integer,
	`inbound` integer DEFAULT 0 NOT NULL,
	`outbound` integer DEFAULT 0 NOT NULL,
	`first_at` integer,
	`last_at` integer,
	`waiting_since` integer,
	`marks` text DEFAULT '[]' NOT NULL,
	`replies` text DEFAULT '[]' NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chat_unread_ix` ON `chat_facts` (`rev`) WHERE "chat_facts"."rev" > "chat_facts"."read_rev";--> statement-breakpoint
ALTER TABLE `whatsapp_link` ADD `linked_by` text;--> statement-breakpoint
ALTER TABLE `whatsapp_link` ADD `contacts_state` text;--> statement-breakpoint
ALTER TABLE `whatsapp_link` ADD `history_state` text;--> statement-breakpoint
ALTER TABLE `whatsapp_link` ADD `history_progress` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `whatsapp_link` ADD `history_at` integer;--> statement-breakpoint
ALTER TABLE `whatsapp_link` ADD `sync_error` text;--> statement-breakpoint
ALTER TABLE `whatsapp_link` ADD `analysis_task` text;--> statement-breakpoint
INSERT INTO `chat_facts` (`conversation_id`,`rev`) SELECT `id`,1 FROM `conversations`;