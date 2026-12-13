CREATE TYPE "public"."asset_category" AS ENUM('cash_savings', 'livestock', 'real_estate', 'investment', 'vehicle', 'electronics_equipment', 'business', 'other');--> statement-breakpoint
CREATE TYPE "public"."financial_activity_type" AS ENUM('asset_created', 'asset_valuation_updated', 'asset_archived', 'liability_created', 'liability_payment');--> statement-breakpoint
CREATE TABLE "asset_valuations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"value" numeric(20, 2) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"valuation_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category" "asset_category" NOT NULL,
	"name" varchar(120) NOT NULL,
	"quantity" integer,
	"currency" varchar(3) DEFAULT 'NGN' NOT NULL,
	"acquisition_cost" numeric(20, 2) NOT NULL,
	"current_value" numeric(20, 2) NOT NULL,
	"acquired_at" date,
	"valuation_date" date NOT NULL,
	"notes" text,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "financial_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "financial_activity_type" NOT NULL,
	"description" varchar(240) NOT NULL,
	"amount" numeric(20, 2),
	"currency" varchar(3),
	"asset_id" uuid,
	"liability_id" uuid,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "liabilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"currency" varchar(3) DEFAULT 'NGN' NOT NULL,
	"original_amount" numeric(20, 2) NOT NULL,
	"outstanding_balance" numeric(20, 2) NOT NULL,
	"interest_rate" numeric(8, 5),
	"started_at" date,
	"due_at" date,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "liability_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"liability_id" uuid NOT NULL,
	"amount" numeric(20, 2) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"paid_at" date NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "asset_valuations" ADD CONSTRAINT "asset_valuations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_valuations" ADD CONSTRAINT "asset_valuations_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_activities" ADD CONSTRAINT "financial_activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_activities" ADD CONSTRAINT "financial_activities_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_activities" ADD CONSTRAINT "financial_activities_liability_id_liabilities_id_fk" FOREIGN KEY ("liability_id") REFERENCES "public"."liabilities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liabilities" ADD CONSTRAINT "liabilities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liability_payments" ADD CONSTRAINT "liability_payments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liability_payments" ADD CONSTRAINT "liability_payments_liability_id_liabilities_id_fk" FOREIGN KEY ("liability_id") REFERENCES "public"."liabilities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_valuations_asset_date_idx" ON "asset_valuations" USING btree ("asset_id","valuation_date");--> statement-breakpoint
CREATE INDEX "asset_valuations_user_created_idx" ON "asset_valuations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "assets_user_created_idx" ON "assets" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "assets_user_category_idx" ON "assets" USING btree ("user_id","category");--> statement-breakpoint
CREATE INDEX "financial_activities_user_occurred_idx" ON "financial_activities" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "liabilities_user_created_idx" ON "liabilities" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "liability_payments_liability_date_idx" ON "liability_payments" USING btree ("liability_id","paid_at");--> statement-breakpoint
CREATE INDEX "liability_payments_user_created_idx" ON "liability_payments" USING btree ("user_id","created_at");