ALTER TABLE "carts" ADD COLUMN "avoid_allergens" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "order_previews" ADD COLUMN "ack_requested_at" timestamp with time zone;