ALTER TYPE "public"."order_status" ADD VALUE 'preparing' BEFORE 'delivered';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'ready' BEFORE 'delivered';