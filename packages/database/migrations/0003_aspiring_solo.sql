ALTER TABLE "payment_intents" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "payment_intents" ADD COLUMN "metadata" jsonb;