ALTER TYPE "public"."financial_activity_type" ADD VALUE 'liability_updated';
ALTER TYPE "public"."financial_activity_type" ADD VALUE 'liability_archived';

--> statement-breakpoint

UPDATE "financial_activities" AS activity
SET "liability_id" = NULL
WHERE activity."type" = 'liability_archived'
  AND activity."liability_id" IS NOT NULL;
