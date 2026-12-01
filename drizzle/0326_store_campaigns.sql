CREATE TABLE "store_campaign_banners" (
	"id" serial PRIMARY KEY NOT NULL,
	"campaign_id" integer NOT NULL,
	"product_category_id" integer,
	"title" text NOT NULL,
	"subtitle" text,
	"image_url" text,
	"text_tone" text DEFAULT 'dark' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_campaign_products" (
	"campaign_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	CONSTRAINT "store_campaign_products_campaign_id_product_id_pk" PRIMARY KEY("campaign_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "store_campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"announcement_text" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "store_campaigns_slug_unique" UNIQUE("slug"),
	CONSTRAINT "store_campaigns_window_ordered" CHECK ("store_campaigns"."ends_at" > "store_campaigns"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "store_campaign_banners" ADD CONSTRAINT "store_campaign_banners_campaign_id_store_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."store_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_campaign_banners" ADD CONSTRAINT "store_campaign_banners_product_category_id_product_categories_id_fk" FOREIGN KEY ("product_category_id") REFERENCES "public"."product_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_campaign_products" ADD CONSTRAINT "store_campaign_products_campaign_id_store_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."store_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_campaign_products" ADD CONSTRAINT "store_campaign_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "store_campaign_banners_main_unique" ON "store_campaign_banners" USING btree ("campaign_id") WHERE "store_campaign_banners"."product_category_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "store_campaign_banners_category_unique" ON "store_campaign_banners" USING btree ("campaign_id","product_category_id") WHERE "store_campaign_banners"."product_category_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "store_campaign_banners_category_idx" ON "store_campaign_banners" USING btree ("product_category_id");--> statement-breakpoint
CREATE INDEX "store_campaign_products_product_idx" ON "store_campaign_products" USING btree ("product_id");