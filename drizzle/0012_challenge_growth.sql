ALTER TABLE "challenge_participants" ADD COLUMN "start_net_worth" numeric(20, 2);--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "measure" varchar(10) DEFAULT 'growth' NOT NULL;--> statement-breakpoint
-- Challenges made before this change counted the whole net worth.
UPDATE "challenges" SET "measure" = 'reach';