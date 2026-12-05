CREATE TYPE "public"."mentorship_application_status" AS ENUM('pending', 'shortlisted', 'accepted', 'rejected', 'waitlist');--> statement-breakpoint
CREATE TYPE "public"."mentorship_merch_budget" AS ENUM('yes', 'not_yet', 'unknown_cost');--> statement-breakpoint
-- enum-labels: existing mentorship_referral_source 'other'
CREATE TYPE "public"."mentorship_referral_source" AS ENUM('instagram', 'tiktok', 'facebook', 'friend', 'illustrator', 'festival', 'other');--> statement-breakpoint
CREATE TYPE "public"."mentorship_weekly_hours" AS ENUM('lt_2', '2_4', '4_6', 'gt_6');--> statement-breakpoint
CREATE TABLE "mentorship_applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"call_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"artist_name" text,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"birthdate" date NOT NULL,
	"department" text NOT NULL,
	"city" text NOT NULL,
	"portfolio_url" text NOT NULL,
	"social_links" text[] DEFAULT '{}'::text[] NOT NULL,
	"art_description" text NOT NULL,
	"product_ideas" text NOT NULL,
	"motivation" text NOT NULL,
	"sales_experience" text,
	"weekly_hours" "mentorship_weekly_hours" NOT NULL,
	"merch_budget" "mentorship_merch_budget" NOT NULL,
	"referral_source" "mentorship_referral_source" NOT NULL,
	"terms_version" text NOT NULL,
	"privacy_notice_version" text NOT NULL,
	"consented_at" timestamp NOT NULL,
	"status" "mentorship_application_status" DEFAULT 'pending' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_applications_email_normalized" CHECK ("mentorship_applications"."email" = lower(btrim("mentorship_applications"."email"))),
	CONSTRAINT "mentorship_applications_art_description_length" CHECK (char_length("mentorship_applications"."art_description") <= 500),
	CONSTRAINT "mentorship_applications_product_ideas_length" CHECK (char_length("mentorship_applications"."product_ideas") <= 500),
	CONSTRAINT "mentorship_applications_motivation_length" CHECK (char_length("mentorship_applications"."motivation") <= 1000),
	CONSTRAINT "mentorship_applications_sales_experience_length" CHECK (char_length("mentorship_applications"."sales_experience") <= 300)
);
--> statement-breakpoint
CREATE TABLE "mentorship_calls" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"places" integer NOT NULL,
	"applications_open_at" timestamp NOT NULL,
	"applications_close_at" timestamp NOT NULL,
	"results_on" date NOT NULL,
	"target_festival_id" integer,
	"terms_version" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_calls_places_positive" CHECK ("mentorship_calls"."places" > 0),
	CONSTRAINT "mentorship_calls_closes_after_open" CHECK ("mentorship_calls"."applications_close_at" > "mentorship_calls"."applications_open_at")
);
--> statement-breakpoint
ALTER TABLE "mentorship_applications" ADD CONSTRAINT "mentorship_applications_call_id_mentorship_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."mentorship_calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_calls" ADD CONSTRAINT "mentorship_calls_target_festival_id_festivals_id_fk" FOREIGN KEY ("target_festival_id") REFERENCES "public"."festivals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mentorship_applications_call_email_unique" ON "mentorship_applications" USING btree ("call_id","email");--> statement-breakpoint
CREATE INDEX "mentorship_applications_call_status_idx" ON "mentorship_applications" USING btree ("call_id","status");--> statement-breakpoint
CREATE INDEX "mentorship_applications_call_created_idx" ON "mentorship_applications" USING btree ("call_id","created_at");