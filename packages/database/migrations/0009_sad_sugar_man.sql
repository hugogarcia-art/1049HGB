CREATE TABLE "user_webhook_tokens" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_integration_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"meta_app_secret_encrypted" text,
	"open_ai_api_key_encrypted" text,
	"open_ai_model" text DEFAULT 'gpt-4o-mini' NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_webhook_tokens" ADD CONSTRAINT "user_webhook_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_webhook_tokens" ADD CONSTRAINT "user_webhook_tokens_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_integration_settings" ADD CONSTRAINT "workspace_integration_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_integration_settings" ADD CONSTRAINT "workspace_integration_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_webhook_tokens_hash_unique" ON "user_webhook_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "user_webhook_tokens_tenant_idx" ON "user_webhook_tokens" USING btree ("tenant_id");