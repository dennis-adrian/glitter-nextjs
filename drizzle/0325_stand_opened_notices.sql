-- Opt-in notice when an admin's stand change opens a reservable stand: the
-- "stands still available" reminder narrowed to the opened stands, recorded
-- with what prompted it and the categories it told.
DO $$ BEGIN
	CREATE TYPE "public"."stands_available_trigger" AS ENUM('manual', 'stand_opened');
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
ALTER TABLE "festival_stands_available_reminders" ADD COLUMN IF NOT EXISTS "trigger" "stands_available_trigger" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "festival_stands_available_reminders" ADD COLUMN IF NOT EXISTS "categories" text[];--> statement-breakpoint
ALTER TABLE "festival_stands_available_reminders" ADD COLUMN IF NOT EXISTS "trigger_detail" text;
