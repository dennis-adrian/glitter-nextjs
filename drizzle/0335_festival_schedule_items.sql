CREATE TABLE "festival_schedule_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"festival_id" integer NOT NULL,
	"title" text NOT NULL,
	"category" "live_act_category" NOT NULL,
	"category_label" text,
	"description" text,
	"location" text,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "festival_schedule_items_title_length" CHECK (char_length("festival_schedule_items"."title") BETWEEN 1 AND 120),
	CONSTRAINT "festival_schedule_items_category_label_length" CHECK ("festival_schedule_items"."category_label" IS NULL OR char_length("festival_schedule_items"."category_label") BETWEEN 1 AND 40),
	CONSTRAINT "festival_schedule_items_description_length" CHECK ("festival_schedule_items"."description" IS NULL OR char_length("festival_schedule_items"."description") BETWEEN 1 AND 300),
	CONSTRAINT "festival_schedule_items_location_length" CHECK ("festival_schedule_items"."location" IS NULL OR char_length("festival_schedule_items"."location") BETWEEN 1 AND 80),
	CONSTRAINT "festival_schedule_items_time_range_valid" CHECK ("festival_schedule_items"."ends_at" IS NULL OR "festival_schedule_items"."ends_at" > "festival_schedule_items"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "festival_schedule_items" ADD CONSTRAINT "festival_schedule_items_festival_id_festivals_id_fk" FOREIGN KEY ("festival_id") REFERENCES "public"."festivals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "festival_schedule_items_festival_starts_at_idx" ON "festival_schedule_items" USING btree ("festival_id","starts_at");