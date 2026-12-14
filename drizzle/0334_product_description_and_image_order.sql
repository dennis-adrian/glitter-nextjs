ALTER TABLE "product_images" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "description_json" jsonb;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "description_html" text;