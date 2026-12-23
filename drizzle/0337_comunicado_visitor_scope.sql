CREATE TYPE "public"."comunicado_visitor_scope" AS ENUM('all', 'festival_checkin');--> statement-breakpoint
ALTER TABLE "comunicados" ADD COLUMN "visitor_scope" "comunicado_visitor_scope" DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "comunicados" ADD COLUMN "visitor_festival_id" integer;--> statement-breakpoint
ALTER TABLE "comunicados" ADD COLUMN "visitor_survey" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_visitor_festival_id_festivals_id_fk" FOREIGN KEY ("visitor_festival_id") REFERENCES "public"."festivals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_visitor_scope_fields" CHECK ("comunicados"."visitor_scope" = 'festival_checkin' OR ("comunicados"."visitor_festival_id" IS NULL AND NOT "comunicados"."visitor_survey"));--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_visitor_scope_festival" CHECK ("comunicados"."status" = 'draft' OR "comunicados"."visitor_scope" = 'all' OR "comunicados"."visitor_festival_id" IS NOT NULL);