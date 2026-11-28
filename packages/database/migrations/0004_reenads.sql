CREATE TABLE "ad_pixel_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"provider" text DEFAULT 'meta' NOT NULL,
	"pixel_id" text,
	"pixel_code" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ad_pixel_configs_tenant_provider_uq" UNIQUE("tenant_id","provider")
);
--> statement-breakpoint
CREATE TABLE "ad_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"platform" text DEFAULT 'meta' NOT NULL,
	"objective" text DEFAULT 'OUTCOME_TRAFFIC' NOT NULL,
	"prompt" text,
	"image_media_id" uuid,
	"image_url" text,
	"headline" text,
	"primary_text" text,
	"description" text,
	"cta" text DEFAULT 'LEARN_MORE',
	"target_url" text,
	"audience" jsonb,
	"budget" jsonb,
	"meta_campaign_id" text,
	"meta_ad_set_id" text,
	"meta_ad_id" text,
	"meta_creative_id" text,
	"publish_error" text,
	"generated_by_ai" boolean DEFAULT false NOT NULL,
	"metadata" jsonb,
	"published_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ad_pixel_configs" ADD CONSTRAINT "ad_pixel_configs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_image_media_id_media_files_id_fk" FOREIGN KEY ("image_media_id") REFERENCES "public"."media_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ad_pixel_configs_tenant_idx" ON "ad_pixel_configs" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_campaigns_tenant_idx" ON "ad_campaigns" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_campaigns_tenant_status_idx" ON "ad_campaigns" USING btree ("tenant_id","status");