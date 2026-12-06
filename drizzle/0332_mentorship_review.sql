CREATE TYPE "public"."mentorship_result_email_kind" AS ENUM('accepted', 'rejected', 'waitlist');--> statement-breakpoint
CREATE TABLE "mentorship_application_notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"author_user_id" integer,
	"body" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_application_notes_body_length" CHECK (char_length("mentorship_application_notes"."body") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE "mentorship_result_emails" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"kind" "mentorship_result_email_kind" NOT NULL,
	"claimed_at" timestamp DEFAULT now() NOT NULL,
	"sent_at" timestamp,
	"sent_by_user_id" integer
);
--> statement-breakpoint
ALTER TABLE "mentorship_applications" ADD COLUMN "reviewed_by_user_id" integer;--> statement-breakpoint
ALTER TABLE "mentorship_applications" ADD COLUMN "reviewed_at" timestamp;--> statement-breakpoint
ALTER TABLE "mentorship_calls" ADD COLUMN "confirm_by" date;--> statement-breakpoint
ALTER TABLE "mentorship_application_notes" ADD CONSTRAINT "mentorship_application_notes_application_id_mentorship_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."mentorship_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_application_notes" ADD CONSTRAINT "mentorship_application_notes_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_result_emails" ADD CONSTRAINT "mentorship_result_emails_application_id_mentorship_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."mentorship_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_result_emails" ADD CONSTRAINT "mentorship_result_emails_sent_by_user_id_users_id_fk" FOREIGN KEY ("sent_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mentorship_application_notes_application_idx" ON "mentorship_application_notes" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "mentorship_result_emails_application_kind_unique" ON "mentorship_result_emails" USING btree ("application_id","kind");--> statement-breakpoint
ALTER TABLE "mentorship_applications" ADD CONSTRAINT "mentorship_applications_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;