CREATE TABLE "push_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "challenge_participants" ADD COLUMN "status" varchar(10) DEFAULT 'joined' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenge_participants" ADD COLUMN "team" smallint;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "mode" varchar(10) DEFAULT 'race' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "team_one_name" varchar(30);--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "team_two_name" varchar(30);--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "push_tokens_token_unique" ON "push_tokens" USING btree ("token");--> statement-breakpoint
CREATE INDEX "push_tokens_user_idx" ON "push_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "challenges_public_idx" ON "challenges" USING btree ("is_public","ends_on");