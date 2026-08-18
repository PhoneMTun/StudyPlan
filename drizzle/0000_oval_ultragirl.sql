CREATE TABLE `answer_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`section_id` text NOT NULL,
	`question_id` text NOT NULL,
	`content` text NOT NULL,
	`saved_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_answer_history_lookup` ON `answer_history` (`user_id`,`section_id`,`question_id`,`saved_at`);--> statement-breakpoint
CREATE TABLE `answers` (
	`user_id` text NOT NULL,
	`section_id` text NOT NULL,
	`question_id` text NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`user_id`, `section_id`, `question_id`)
);
--> statement-breakpoint
CREATE TABLE `notes` (
	`user_id` text NOT NULL,
	`question_id` text NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`user_id`, `question_id`)
);
--> statement-breakpoint
CREATE TABLE `progress` (
	`user_id` text NOT NULL,
	`question_id` text NOT NULL,
	`status` text DEFAULT 'not-started' NOT NULL,
	`starred` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`user_id`, `question_id`)
);
--> statement-breakpoint
PRAGMA optimize;
