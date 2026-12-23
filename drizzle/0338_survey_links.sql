CREATE TABLE "survey_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"url" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "survey_links_slug_check" CHECK ("survey_links"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("survey_links"."slug") <= 80),
	CONSTRAINT "survey_links_url_check" CHECK ("survey_links"."url" ~ '^https://[^[:space:][:cntrl:]]+$' AND char_length("survey_links"."url") <= 2000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "survey_links_slug_unique" ON "survey_links" USING btree ("slug");