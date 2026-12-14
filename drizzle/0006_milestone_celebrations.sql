ALTER TABLE "wealth_milestones" ADD COLUMN "celebrated_at" timestamp with time zone;
--> statement-breakpoint
-- Goals reached before celebrations existed should not all be celebrated at once.
UPDATE "wealth_milestones" SET "celebrated_at" = "reward_granted_at" WHERE "reward_granted_at" IS NOT NULL;
