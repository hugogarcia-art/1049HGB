CREATE TABLE "ai_agent_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"name" text DEFAULT 'Agente de ventas IA' NOT NULL,
	"business_name" text,
	"business_description" text,
	"sales_goal" text,
	"tone" text DEFAULT 'amable y profesional' NOT NULL,
	"language" text DEFAULT 'es' NOT NULL,
	"instructions" text,
	"welcome_message" text,
	"fallback_message" text,
	"handoff_message" text,
	"off_hours_message" text,
	"auto_reply_enabled" boolean DEFAULT true NOT NULL,
	"reply_to_first_message_only" boolean DEFAULT false NOT NULL,
	"require_opt_in" boolean DEFAULT false NOT NULL,
	"stop_keywords" jsonb DEFAULT '["stop","baja","salir","cancelar","no gracias"]'::jsonb,
	"handoff_keywords" jsonb DEFAULT '["humano","asesor","persona","agente"]'::jsonb,
	"allowed_media_ids" jsonb DEFAULT '[]'::jsonb,
	"catalog" jsonb DEFAULT '[]'::jsonb,
	"model" text,
	"temperature" integer DEFAULT 30 NOT NULL,
	"max_replies_per_conversation" integer DEFAULT 50 NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_agent_configs_tenant_uq" UNIQUE("tenant_id")
);
--> statement-breakpoint
ALTER TABLE "ai_agent_configs" ADD CONSTRAINT "ai_agent_configs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_agent_configs_tenant_idx" ON "ai_agent_configs" USING btree ("tenant_id");
