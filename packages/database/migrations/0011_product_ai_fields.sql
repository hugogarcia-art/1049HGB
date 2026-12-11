ALTER TABLE "products" ADD COLUMN "details" text;
ALTER TABLE "products" ADD COLUMN "media_ids" jsonb DEFAULT '[]'::jsonb;
ALTER TABLE "products" ADD COLUMN "ai_enabled" boolean DEFAULT true NOT NULL;
