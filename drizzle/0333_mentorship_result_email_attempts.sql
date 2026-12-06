ALTER TABLE "mentorship_result_emails" ADD COLUMN "first_attempt_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "mentorship_result_emails" ADD COLUMN "places" integer;--> statement-breakpoint
ALTER TABLE "mentorship_result_emails" ADD COLUMN "confirm_by" date;