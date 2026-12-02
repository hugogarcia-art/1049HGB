CREATE TABLE "ad_campaign_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"angle" text,
	"headline" text,
	"primary_text" text,
	"description" text,
	"cta" text DEFAULT 'LEARN_MORE',
	"image_media_id" uuid,
	"image_url" text,
	"target_url" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"meta_creative_id" text,
	"meta_ad_id" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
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
CREATE TABLE "ad_publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"variant_id" uuid,
	"adset_id" uuid,
	"kind" text DEFAULT 'meta_ad' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"idempotency_key" text,
	"meta_campaign_id" text,
	"meta_ad_set_id" text,
	"meta_creative_id" text,
	"meta_ad_id" text,
	"request" jsonb,
	"response" jsonb,
	"error" text,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ad_publications_idempotency_uq" UNIQUE("tenant_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "ad_strategy_adsets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"variant_id" uuid,
	"name" text NOT NULL,
	"strategy_key" text NOT NULL,
	"strategy_label" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"audience" jsonb,
	"budget" jsonb,
	"placements" jsonb,
	"optimization_goal" text,
	"billing_event" text,
	"meta_ad_set_id" text,
	"meta_draft_id" text,
	"publish_error" text,
	"metadata" jsonb,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ad_variant_copies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"headline" text,
	"primary_text" text,
	"description" text,
	"cta" text DEFAULT 'LEARN_MORE',
	"is_selected" boolean DEFAULT false NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"provider" text DEFAULT 'meta' NOT NULL,
	"status" text DEFAULT 'disconnected' NOT NULL,
	"display_name" text,
	"meta_user_id" text,
	"access_token_encrypted" text,
	"token_expires_at" timestamp with time zone,
	"scopes" jsonb,
	"pages" jsonb,
	"ad_accounts" jsonb,
	"instagram_accounts" jsonb,
	"selected_page_id" text,
	"selected_ad_account_id" text,
	"selected_instagram_account_id" text,
	"last_error" text,
	"metadata" jsonb,
	"connected_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_connections_tenant_provider_uq" UNIQUE("tenant_id","provider")
);
--> statement-breakpoint
CREATE TABLE "social_content_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"connection_id" uuid,
	"source_type" text DEFAULT 'prompt' NOT NULL,
	"prompt" text,
	"image_media_id" uuid,
	"image_url" text,
	"title" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"generated_by_ai" boolean DEFAULT false NOT NULL,
	"publish_error" text,
	"metadata" jsonb,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_content_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"placement" text NOT NULL,
	"selected" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"headline" text,
	"caption" text,
	"cta" text,
	"hashtags" jsonb,
	"preview" jsonb,
	"media_url" text,
	"publish_result" jsonb,
	"error" text,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_content_variants_content_placement_uq" UNIQUE("content_id","placement")
);
--> statement-breakpoint
CREATE TABLE "whatsapp_bulk_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"bulk_send_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"message_wamid" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_bulk_recipient_unique" UNIQUE("bulk_send_id","contact_id")
);
--> statement-breakpoint
CREATE TABLE "whatsapp_bulk_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"prompt" text,
	"generated_by_ai" boolean DEFAULT false NOT NULL,
	"segment_id" uuid,
	"template_name" text,
	"message_body" text,
	"media_id" uuid,
	"audience_filter" jsonb,
	"rate_limit_per_minute" integer DEFAULT 60 NOT NULL,
	"total_recipients" integer DEFAULT 0 NOT NULL,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"metadata" jsonb,
	"scheduled_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "public_id" serial NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" text;--> statement-breakpoint
CREATE SEQUENCE IF NOT EXISTS users_public_id_seq;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "public_id" SET DEFAULT nextval('users_public_id_seq');--> statement-breakpoint
ALTER SEQUENCE users_public_id_seq OWNED BY users.public_id;--> statement-breakpoint
ALTER TABLE "ad_campaign_variants" ADD CONSTRAINT "ad_campaign_variants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaign_variants" ADD CONSTRAINT "ad_campaign_variants_campaign_id_ad_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."ad_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaign_variants" ADD CONSTRAINT "ad_campaign_variants_image_media_id_media_files_id_fk" FOREIGN KEY ("image_media_id") REFERENCES "public"."media_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_image_media_id_media_files_id_fk" FOREIGN KEY ("image_media_id") REFERENCES "public"."media_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_pixel_configs" ADD CONSTRAINT "ad_pixel_configs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_publications" ADD CONSTRAINT "ad_publications_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_publications" ADD CONSTRAINT "ad_publications_campaign_id_ad_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."ad_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_publications" ADD CONSTRAINT "ad_publications_variant_id_ad_campaign_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."ad_campaign_variants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_publications" ADD CONSTRAINT "ad_publications_adset_id_ad_strategy_adsets_id_fk" FOREIGN KEY ("adset_id") REFERENCES "public"."ad_strategy_adsets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_strategy_adsets" ADD CONSTRAINT "ad_strategy_adsets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_strategy_adsets" ADD CONSTRAINT "ad_strategy_adsets_campaign_id_ad_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."ad_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_strategy_adsets" ADD CONSTRAINT "ad_strategy_adsets_variant_id_ad_campaign_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."ad_campaign_variants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_variant_copies" ADD CONSTRAINT "ad_variant_copies_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_variant_copies" ADD CONSTRAINT "ad_variant_copies_campaign_id_ad_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."ad_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_variant_copies" ADD CONSTRAINT "ad_variant_copies_variant_id_ad_campaign_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."ad_campaign_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_connections" ADD CONSTRAINT "social_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_content_items" ADD CONSTRAINT "social_content_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_content_items" ADD CONSTRAINT "social_content_items_connection_id_social_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."social_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_content_items" ADD CONSTRAINT "social_content_items_image_media_id_media_files_id_fk" FOREIGN KEY ("image_media_id") REFERENCES "public"."media_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_content_items" ADD CONSTRAINT "social_content_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_content_variants" ADD CONSTRAINT "social_content_variants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_content_variants" ADD CONSTRAINT "social_content_variants_content_id_social_content_items_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."social_content_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_bulk_recipients" ADD CONSTRAINT "whatsapp_bulk_recipients_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_bulk_recipients" ADD CONSTRAINT "whatsapp_bulk_recipients_bulk_send_id_whatsapp_bulk_sends_id_fk" FOREIGN KEY ("bulk_send_id") REFERENCES "public"."whatsapp_bulk_sends"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_bulk_recipients" ADD CONSTRAINT "whatsapp_bulk_recipients_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_bulk_sends" ADD CONSTRAINT "whatsapp_bulk_sends_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_bulk_sends" ADD CONSTRAINT "whatsapp_bulk_sends_segment_id_segments_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."segments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_bulk_sends" ADD CONSTRAINT "whatsapp_bulk_sends_media_id_media_files_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_bulk_sends" ADD CONSTRAINT "whatsapp_bulk_sends_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ad_campaign_variants_tenant_idx" ON "ad_campaign_variants" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_campaign_variants_campaign_idx" ON "ad_campaign_variants" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "ad_campaigns_tenant_idx" ON "ad_campaigns" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_campaigns_tenant_status_idx" ON "ad_campaigns" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "ad_pixel_configs_tenant_idx" ON "ad_pixel_configs" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_publications_tenant_idx" ON "ad_publications" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_publications_campaign_idx" ON "ad_publications" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "ad_strategy_adsets_tenant_idx" ON "ad_strategy_adsets" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_strategy_adsets_campaign_idx" ON "ad_strategy_adsets" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "ad_variant_copies_tenant_idx" ON "ad_variant_copies" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ad_variant_copies_variant_idx" ON "ad_variant_copies" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "social_connections_tenant_idx" ON "social_connections" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "social_content_items_tenant_idx" ON "social_content_items" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "social_content_items_status_idx" ON "social_content_items" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "social_content_variants_tenant_idx" ON "social_content_variants" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "social_content_variants_content_idx" ON "social_content_variants" USING btree ("content_id");--> statement-breakpoint
CREATE INDEX "whatsapp_bulk_recipients_tenant_idx" ON "whatsapp_bulk_recipients" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "whatsapp_bulk_recipients_bulk_idx" ON "whatsapp_bulk_recipients" USING btree ("bulk_send_id");--> statement-breakpoint
CREATE INDEX "whatsapp_bulk_sends_tenant_idx" ON "whatsapp_bulk_sends" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "whatsapp_bulk_sends_status_idx" ON "whatsapp_bulk_sends" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_unique" ON "users" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX "users_public_id_unique" ON "users" USING btree ("public_id");
--> statement-breakpoint
SELECT setval(
	'users_public_id_seq',
	GREATEST(
		COALESCE((SELECT MAX(public_id) FROM users), 149999) + 1,
		(SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM users_public_id_seq),
		150000
	),
	false
);
--> statement-breakpoint
