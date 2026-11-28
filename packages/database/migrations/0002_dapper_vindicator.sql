ALTER TABLE "payment_intents" ADD COLUMN "verification_code" text;--> statement-breakpoint
ALTER TABLE "payment_intents" ADD COLUMN "verified_at" timestamp with time zone;