ALTER TABLE "mentorship_result_emails" ADD COLUMN "first_attempt_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "mentorship_result_emails" ADD COLUMN "places" integer;--> statement-breakpoint
ALTER TABLE "mentorship_result_emails" ADD COLUMN "confirm_by" date;--> statement-breakpoint
-- A row written before this migration was first attempted when it was
-- claimed, not when the column was added: its retry window must not restart.
UPDATE "mentorship_result_emails" SET "first_attempt_at" = "claimed_at";
