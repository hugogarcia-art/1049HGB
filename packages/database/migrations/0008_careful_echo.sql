ALTER TABLE "users" ADD COLUMN "preferred_country" text DEFAULT 'BO' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "preferred_currency" text DEFAULT 'BOB' NOT NULL;