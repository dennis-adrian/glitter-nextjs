CREATE TABLE "product_categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"store_category" "product_store_category" DEFAULT 'merch' NOT NULL,
	"image_url" text,
	"is_visible" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "merch_collection_products" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "product_category_id" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "discount_starts_at" timestamp;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "discount_ends_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "product_categories_section_slug_unique" ON "product_categories" USING btree ("store_category","slug");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_product_category_id_product_categories_id_fk" FOREIGN KEY ("product_category_id") REFERENCES "public"."product_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_product_category_idx" ON "products" USING btree ("product_category_id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_discount_window_ordered" CHECK ("products"."discount_starts_at" IS NULL OR "products"."discount_ends_at" IS NULL OR "products"."discount_ends_at" > "products"."discount_starts_at");