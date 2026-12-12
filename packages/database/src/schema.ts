import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

const tenantRef = () => uuid('tenant_id').notNull();

/* ------------------------------------------------------------------ */
/* NÃºcleo SaaS                                                          */
/* ------------------------------------------------------------------ */

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    status: text('status').notNull().default('active'),
    currency: text('currency').notNull().default('BOB'),
    timezone: text('timezone').notNull().default('America/La_Paz'),
    settings: jsonb('settings').$type<Record<string, unknown>>(),
    ...timestamps(),
  },
  (table) => [uniqueIndex('tenants_slug_unique').on(table.slug)],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    publicId: serial('public_id'),
    tenantId: uuid('tenant_id'),
    username: text('username'),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    preferredCountry: text('preferred_country').notNull().default('BO'),
    preferredCurrency: text('preferred_currency').notNull().default('BOB'),
    preferredLanguage: text('preferred_language').notNull().default('es'),
    isSuperAdmin: boolean('is_super_admin').notNull().default(false),
    status: text('status').notNull().default('active'),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('users_email_unique').on(table.email),
    uniqueIndex('users_username_unique').on(table.username),
    uniqueIndex('users_public_id_unique').on(table.publicId),
    index('users_tenant_idx').on(table.tenantId),
  ],
);

export const oauthIdentities = pgTable(
  'user_oauth_identities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerSubject: text('provider_subject').notNull(),
    email: text('email').notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('user_oauth_identity_provider_subject_uq').on(table.provider, table.providerSubject),
    uniqueIndex('user_oauth_identity_provider_user_uq').on(table.provider, table.userId),
    index('user_oauth_identity_user_idx').on(table.userId),
  ],
);

export const authEmailChallenges = pgTable(
  'auth_email_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerSubject: text('provider_subject').notNull(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index('auth_email_challenges_expiry_idx').on(table.expiresAt),
    index('auth_email_challenges_user_idx').on(table.userId),
  ],
);

export const userWebhookTokens = pgTable(
  'user_webhook_tokens',
  {
    userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('user_webhook_tokens_hash_unique').on(table.tokenHash),
    index('user_webhook_tokens_tenant_idx').on(table.tenantId),
  ],
);

export const workspaceIntegrationSettings = pgTable(
  'workspace_integration_settings',
  {
    tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
    metaAppSecretEncrypted: text('meta_app_secret_encrypted'),
    openAiApiKeyEncrypted: text('open_ai_api_key_encrypted'),
    openAiModel: text('open_ai_model').notNull().default('gpt-4o-mini'),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    ...timestamps(),
  },
);

export const roles = pgTable('roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id'),
  key: text('key').notNull(),
  name: text('name').notNull(),
  permissions: jsonb('permissions').$type<string[]>(),
  ...timestamps(),
});

export const permissions = pgTable('permissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull(),
  description: text('description'),
});

export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleId] })],
);

export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    roleKey: text('role_key').notNull().default('agent'),
    status: text('status').notNull().default('active'),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('tenant_membership_unique').on(table.tenantId, table.userId),
    index('tenant_memberships_user_idx').on(table.userId),
  ],
);

export const plans = pgTable(
  'plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    limits: jsonb('limits').$type<Record<string, number | null>>().notNull(),
    features: jsonb('features').$type<string[]>().notNull(),
    priceAmount: numeric('price_amount', { precision: 12, scale: 2 }),
    currency: text('currency').notNull().default('BOB'),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps(),
  },
  (table) => [uniqueIndex('plans_key_unique').on(table.key)],
);

export const planLimits = pgTable(
  'plan_limits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    planKey: text('plan_key').notNull(),
    resource: text('resource').notNull(),
    limitValue: integer('limit_value'),
  },
  (table) => [uniqueIndex('plan_limits_unique').on(table.planKey, table.resource)],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    planKey: text('plan_key').notNull().default('starter'),
    status: text('status').notNull().default('trialing'),
    provider: text('provider'),
    externalId: text('external_id'),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [index('subscriptions_tenant_idx').on(table.tenantId)],
);

export const featureFlags = pgTable(
  'feature_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    enabled: boolean('enabled').notNull().default(false),
  },
  (table) => [uniqueIndex('feature_flags_unique').on(table.tenantId, table.key)],
);

/* ------------------------------------------------------------------ */
/* WhatsApp                                                            */
/* ------------------------------------------------------------------ */

export const whatsappAccounts = pgTable(
  'whatsapp_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    wabaId: text('waba_id').notNull(),
    name: text('name'),
    tokenCiphertext: text('token_ciphertext').notNull(),
    tokenIv: text('token_iv').notNull(),
    tokenTag: text('token_tag').notNull(),
    status: text('status').notNull().default('connected'),
    qualityRating: text('quality_rating'),
    messagingLimit: text('messaging_limit'),
    throughput: text('throughput'),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('whatsapp_accounts_waba_unique').on(table.tenantId, table.wabaId),
    index('whatsapp_accounts_tenant_idx').on(table.tenantId),
  ],
);

export const whatsappPhoneNumbers = pgTable(
  'whatsapp_phone_numbers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').notNull().references(() => whatsappAccounts.id, { onDelete: 'cascade' }),
    phoneNumberId: text('phone_number_id').notNull(),
    displayName: text('display_name'),
    verifiedName: text('verified_name'),
    e164: text('e164'),
    countryCode: text('country_code'),
    status: text('status').notNull().default('active'),
    qualityRating: text('quality_rating'),
    messagingLimit: text('messaging_limit'),
    throughput: text('throughput'),
    webhookSubscribed: boolean('webhook_subscribed').notNull().default(false),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('whatsapp_phones_number_unique').on(table.tenantId, table.phoneNumberId),
    index('whatsapp_phones_account_idx').on(table.accountId),
  ],
);

export const messageTemplates = pgTable(
  'message_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').references(() => whatsappAccounts.id, { onDelete: 'cascade' }),
    templateMetaId: text('template_meta_id'),
    name: text('name').notNull(),
    category: text('category').notNull().default('MARKETING'),
    language: text('language').notNull().default('es'),
    components: jsonb('components').$type<unknown[]>(),
    status: text('status').notNull().default('PENDING'),
    quality: text('quality'),
    ...timestamps(),
  },
  (table) => [index('message_templates_tenant_idx').on(table.tenantId)],
);

/* ------------------------------------------------------------------ */
/* Contactos y conversaciones                                          */
/* ------------------------------------------------------------------ */

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    waId: text('wa_id'),
    phoneE164: text('phone_e164').notNull(),
    name: text('name'),
    city: text('city'),
    gender: text('gender'),
    origin: text('origin').notNull().default('manual'),
    campaignOrigin: text('campaign_origin'),
    productInterest: text('product_interest'),
    commercialStage: text('commercial_stage').notNull().default('new'),
    classification: text('classification').notNull().default('new'),
    classificationReason: text('classification_reason'),
    interestLevel: integer('interest_level').notNull().default(0),
    score: integer('score').notNull().default(0),
    consentStatus: text('consent_status').notNull().default('unknown'),
    consentAt: timestamp('consent_at', { withTimezone: true }),
    consentSource: text('consent_source'),
    lastInteractionAt: timestamp('last_interaction_at', { withTimezone: true }),
    lastEvaluatedAt: timestamp('last_evaluated_at', { withTimezone: true }),
    nextAction: text('next_action'),
    ownerId: uuid('owner_id'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('contacts_tenant_phone_unique').on(table.tenantId, table.phoneE164),
    uniqueIndex('contacts_tenant_waid_unique').on(table.tenantId, table.waId),
    index('contacts_tenant_classification_idx').on(table.tenantId, table.classification),
    index('contacts_tenant_last_interaction_idx').on(table.tenantId, table.lastInteractionAt),
    index('contacts_tenant_created_idx').on(table.tenantId, table.createdAt),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#3B82F6'),
  },
  (table) => [uniqueIndex('tags_tenant_name_unique').on(table.tenantId, table.name)],
);

export const contactTags = pgTable(
  'contact_tags',
  {
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.contactId, table.tagId] })],
);

export const consentRecords = pgTable(
  'consent_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    source: text('source').notNull(),
    evidenceText: text('evidence_text'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('consent_records_contact_idx').on(table.contactId)],
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    phoneNumberId: uuid('phone_number_id').references(() => whatsappPhoneNumbers.id),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    status: text('status').notNull().default('open'),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('conversations_contact_phone_unique').on(table.contactId, table.phoneNumberId),
    index('conversations_tenant_idx').on(table.tenantId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id'),
    wamid: text('wamid'),
    direction: text('direction').notNull(),
    type: text('type').notNull().default('text'),
    body: text('body'),
    mediaId: uuid('media_id'),
    status: text('status').notNull().default('accepted'),
    pricingCategory: text('pricing_category'),
    billable: boolean('billable'),
    errorCode: integer('error_code'),
    errorTitle: text('error_title'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('messages_wamid_unique').on(table.wamid),
    index('messages_conversation_idx').on(table.conversationId),
    index('messages_contact_idx').on(table.contactId),
    index('messages_campaign_idx').on(table.campaignId),
    index('messages_tenant_created_idx').on(table.tenantId, table.createdAt),
  ],
);

export const messageStatusEvents = pgTable(
  'message_status_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id').references(() => messages.id, { onDelete: 'cascade' }),
    wamid: text('wamid').notNull(),
    status: text('status').notNull(),
    providerTimestamp: bigint('provider_timestamp', { mode: 'number' }),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    ...timestamps(),
  },
  (table) => [index('message_status_wamid_idx').on(table.wamid)],
);

export const notes = pgTable(
  'notes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').references(() => users.id),
    body: text('body').notNull(),
    ...timestamps(),
  },
  (table) => [index('notes_contact_idx').on(table.contactId)],
);

/* ------------------------------------------------------------------ */
/* Segmentos y campaÃ±as                                                */
/* ------------------------------------------------------------------ */

export const segments = pgTable(
  'segments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    conditions: jsonb('conditions').$type<Record<string, unknown>>().notNull(),
    isDynamic: boolean('is_dynamic').notNull().default(true),
    ...timestamps(),
  },
  (table) => [index('segments_tenant_idx').on(table.tenantId)],
);

export const segmentConditions = pgTable(
  'segment_conditions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    segmentId: uuid('segment_id').notNull().references(() => segments.id, { onDelete: 'cascade' }),
    field: text('field').notNull(),
    operator: text('operator').notNull(),
    value: jsonb('value').$type<unknown>(),
  },
  (table) => [index('segment_conditions_segment_idx').on(table.segmentId)],
);

export const campaigns = pgTable(
  'campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: text('status').notNull().default('draft'),
    type: text('type').notNull().default('template'),
    segmentId: uuid('segment_id').references(() => segments.id),
    templateName: text('template_name'),
    content: jsonb('content').$type<Record<string, unknown>>().notNull(),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    rateLimitPerMinute: integer('rate_limit_per_minute').notNull().default(60),
    createdBy: uuid('created_by').references(() => users.id),
    ...timestamps(),
  },
  (table) => [
    index('campaigns_tenant_status_idx').on(table.tenantId, table.status),
    index('campaigns_tenant_created_idx').on(table.tenantId, table.createdAt),
  ],
);

export const campaignRecipients = pgTable(
  'campaign_recipients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    messageWamid: text('message_wamid'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('campaign_recipient_unique').on(table.campaignId, table.contactId),
    index('campaign_recipients_status_idx').on(table.campaignId, table.status),
  ],
);

export const campaignEvents = pgTable(
  'campaign_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
    recipientId: uuid('recipient_id').references(() => campaignRecipients.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    ...timestamps(),
  },
  (table) => [index('campaign_events_campaign_idx').on(table.campaignId, table.createdAt)],
);

export const exclusionLists = pgTable(
  'exclusion_lists',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    reason: text('reason'),
    ...timestamps(),
  },
  (table) => [uniqueIndex('exclusion_contact_unique').on(table.tenantId, table.contactId)],
);

/* ------------------------------------------------------------------ */
/* Automatizaciones y comercial                                        */
/* ------------------------------------------------------------------ */

export const automationWorkflows = pgTable(
  'automation_workflows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    trigger: jsonb('trigger').$type<Record<string, unknown>>().notNull(),
    conditions: jsonb('conditions').$type<Record<string, unknown>>().notNull(),
    actions: jsonb('actions').$type<unknown[]>().notNull(),
    enabled: boolean('enabled').notNull().default(true),
    ...timestamps(),
  },
  (table) => [index('automations_tenant_idx').on(table.tenantId)],
);

export const automationExecutions = pgTable(
  'automation_executions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    workflowId: uuid('workflow_id').notNull().references(() => automationWorkflows.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    context: jsonb('context').$type<Record<string, unknown>>(),
    error: text('error'),
    ...timestamps(),
  },
  (table) => [index('automation_executions_workflow_idx').on(table.workflowId)],
);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }),
    status: text('status').notNull().default('pending'),
    assigneeId: uuid('assignee_id').references(() => users.id),
    ...timestamps(),
  },
  (table) => [index('tasks_tenant_status_idx').on(table.tenantId, table.status)],
);

export const opportunities = pgTable(
  'opportunities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }),
    product: text('product'),
    amount: numeric('amount', { precision: 14, scale: 2 }),
    currency: text('currency').notNull().default('BOB'),
    stage: text('stage').notNull().default('qualified'),
    ownerId: uuid('owner_id').references(() => users.id),
    ...timestamps(),
  },
  (table) => [index('opportunities_tenant_idx').on(table.tenantId)],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    sku: text('sku'),
    name: text('name').notNull(),
    description: text('description'),
    details: text('details'),
    mediaIds: jsonb('media_ids').$type<string[]>().default([]),
    price: numeric('price', { precision: 14, scale: 2 }),
    currency: text('currency').notNull().default('BOB'),
    active: boolean('active').notNull().default(true),
    aiEnabled: boolean('ai_enabled').notNull().default(true),
    ...timestamps(),
  },
  (table) => [index('products_tenant_idx').on(table.tenantId)],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }),
    externalId: text('external_id'),
    status: text('status').notNull().default('pending'),
    total: numeric('total', { precision: 14, scale: 2 }).notNull().default('0'),
    currency: text('currency').notNull().default('BOB'),
    orderedAt: timestamp('ordered_at', { withTimezone: true }).defaultNow().notNull(),
    ...timestamps(),
  },
  (table) => [index('orders_tenant_idx').on(table.tenantId)],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull().default('0'),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)],
);

export const sales = pgTable(
  'sales',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id').references(() => orders.id),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('BOB'),
    attributedCampaignId: uuid('attributed_campaign_id').references(() => campaigns.id),
    verifiedSource: text('verified_source').notNull(),
    soldAt: timestamp('sold_at', { withTimezone: true }).defaultNow().notNull(),
    ...timestamps(),
  },
  (table) => [index('sales_tenant_sold_idx').on(table.tenantId, table.soldAt)],
);

/* ------------------------------------------------------------------ */
/* Archivos, auditorÃ­a, colas                                          */
/* ------------------------------------------------------------------ */

export const mediaFiles = pgTable(
  'media_files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    kind: text('kind').notNull(),
    storageKey: text('storage_key').notNull(),
    providerMediaId: text('provider_media_id'),
    uploadedBy: uuid('uploaded_by').references(() => users.id),
    ...timestamps(),
  },
  (table) => [index('media_files_tenant_idx').on(table.tenantId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id'),
    actorId: uuid('actor_id'),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('audit_logs_tenant_created_idx').on(table.tenantId, table.createdAt)],
);

export const paymentIntents = pgTable(
  'payment_intents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    planKey: text('plan_key').notNull(),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('BOB'),
    provider: text('provider').notNull().default('manual'),
    status: text('status').notNull().default('pending'),
    reference: text('reference'),
    checkoutUrl: text('checkout_url'),
    externalId: text('external_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    verificationCode: text('verification_code'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [index('payment_intents_tenant_idx').on(table.tenantId)],
);

export const usageRecords = pgTable(
  'usage_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    resource: text('resource').notNull(),
    quantity: integer('quantity').notNull().default(0),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
  },
  (table) => [uniqueIndex('usage_records_unique').on(table.tenantId, table.resource, table.periodStart)],
);

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventKey: text('event_key').notNull(),
    tenantId: uuid('tenant_id'),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    error: text('error'),
    ...timestamps(),
  },
  (table) => [uniqueIndex('webhook_events_key_unique').on(table.eventKey)],
);

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    runAt: timestamp('run_at', { withTimezone: true }).defaultNow().notNull(),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lastError: text('last_error'),
    ...timestamps(),
  },
  (table) => [index('jobs_status_run_idx').on(table.status, table.runAt)],
);

export const adPixelConfigs = pgTable(
  'ad_pixel_configs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull().default('meta'),
    pixelId: text('pixel_id'),
    pixelCode: text('pixel_code'),
    isActive: boolean('is_active').notNull().default(true),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ...timestamps(),
  },
  (table) => [
    index('ad_pixel_configs_tenant_idx').on(table.tenantId),
    unique('ad_pixel_configs_tenant_provider_uq').on(table.tenantId, table.provider),
  ],
);

export const adCampaigns = pgTable(
  'ad_campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: text('status').notNull().default('draft'),
    platform: text('platform').notNull().default('meta'),
    objective: text('objective').notNull().default('OUTCOME_TRAFFIC'),
    prompt: text('prompt'),
    imageMediaId: uuid('image_media_id').references(() => mediaFiles.id, { onDelete: 'set null' }),
    imageUrl: text('image_url'),
    headline: text('headline'),
    primaryText: text('primary_text'),
    description: text('description'),
    cta: text('cta').default('LEARN_MORE'),
    targetUrl: text('target_url'),
    audience: jsonb('audience').$type<Record<string, unknown>>(),
    budget: jsonb('budget').$type<Record<string, unknown>>(),
    metaCampaignId: text('meta_campaign_id'),
    metaAdSetId: text('meta_ad_set_id'),
    metaAdId: text('meta_ad_id'),
    metaCreativeId: text('meta_creative_id'),
    publishError: text('publish_error'),
    generatedByAi: boolean('generated_by_ai').notNull().default(false),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    ...timestamps(),
  },
  (table) => [
    index('ad_campaigns_tenant_idx').on(table.tenantId),
    index('ad_campaigns_tenant_status_idx').on(table.tenantId, table.status),
  ],
);

export const financialSettings = pgTable(
  'financial_settings',
  {
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }).primaryKey(),
    openingCapital: numeric('opening_capital', { precision: 14, scale: 2 }).notNull().default('0'),
    currency: text('currency').notNull().default('BOB'),
    asOf: timestamp('as_of', { withTimezone: true }).defaultNow().notNull(),
    ...timestamps(),
  },
);

export const financialTransactions = pgTable(
  'financial_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    category: text('category').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('BOB'),
    status: text('status').notNull().default('paid'),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
    saleId: uuid('sale_id').references(() => sales.id, { onDelete: 'set null' }),
    adCampaignId: uuid('ad_campaign_id').references(() => adCampaigns.id, { onDelete: 'set null' }),
    note: text('note'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    ...timestamps(),
  },
  (table) => [
    index('financial_transactions_tenant_occurred_idx').on(table.tenantId, table.occurredAt),
    index('financial_transactions_tenant_category_idx').on(table.tenantId, table.category),
    index('financial_transactions_sale_idx').on(table.saleId),
    index('financial_transactions_ad_campaign_idx').on(table.adCampaignId),
  ],
);

export const socialConnections = pgTable(
  'social_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull().default('meta'),
    status: text('status').notNull().default('disconnected'),
    displayName: text('display_name'),
    metaUserId: text('meta_user_id'),
    accessTokenEncrypted: text('access_token_encrypted'),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    scopes: jsonb('scopes').$type<string[]>(),
    pages: jsonb('pages').$type<Array<Record<string, unknown>>>(),
    adAccounts: jsonb('ad_accounts').$type<Array<Record<string, unknown>>>(),
    instagramAccounts: jsonb('instagram_accounts').$type<Array<Record<string, unknown>>>(),
    selectedPageId: text('selected_page_id'),
    selectedAdAccountId: text('selected_ad_account_id'),
    selectedInstagramAccountId: text('selected_instagram_account_id'),
    lastError: text('last_error'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    connectedAt: timestamp('connected_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index('social_connections_tenant_idx').on(table.tenantId),
    unique('social_connections_tenant_provider_uq').on(table.tenantId, table.provider),
  ],
);

export const adCampaignVariants = pgTable(
  'ad_campaign_variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull().references(() => adCampaigns.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    name: text('name').notNull(),
    angle: text('angle'),
    headline: text('headline'),
    primaryText: text('primary_text'),
    description: text('description'),
    cta: text('cta').default('LEARN_MORE'),
    imageMediaId: uuid('image_media_id').references(() => mediaFiles.id, { onDelete: 'set null' }),
    imageUrl: text('image_url'),
    targetUrl: text('target_url'),
    status: text('status').notNull().default('draft'),
    metaCreativeId: text('meta_creative_id'),
    metaAdId: text('meta_ad_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ...timestamps(),
  },
  (table) => [
    index('ad_campaign_variants_tenant_idx').on(table.tenantId),
    index('ad_campaign_variants_campaign_idx').on(table.campaignId),
  ],
);

export const adVariantCopies = pgTable(
  'ad_variant_copies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull().references(() => adCampaigns.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').notNull().references(() => adCampaignVariants.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    headline: text('headline'),
    primaryText: text('primary_text'),
    description: text('description'),
    cta: text('cta').default('LEARN_MORE'),
    isSelected: boolean('is_selected').notNull().default(false),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ...timestamps(),
  },
  (table) => [
    index('ad_variant_copies_tenant_idx').on(table.tenantId),
    index('ad_variant_copies_variant_idx').on(table.variantId),
  ],
);

export const adStrategyAdsets = pgTable(
  'ad_strategy_adsets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull().references(() => adCampaigns.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => adCampaignVariants.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    strategyKey: text('strategy_key').notNull(),
    strategyLabel: text('strategy_label').notNull(),
    status: text('status').notNull().default('draft'),
    audience: jsonb('audience').$type<Record<string, unknown>>(),
    budget: jsonb('budget').$type<Record<string, unknown>>(),
    placements: jsonb('placements').$type<Record<string, unknown>>(),
    optimizationGoal: text('optimization_goal'),
    billingEvent: text('billing_event'),
    metaAdSetId: text('meta_ad_set_id'),
    metaDraftId: text('meta_draft_id'),
    publishError: text('publish_error'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index('ad_strategy_adsets_tenant_idx').on(table.tenantId),
    index('ad_strategy_adsets_campaign_idx').on(table.campaignId),
  ],
);

export const adPublications = pgTable(
  'ad_publications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull().references(() => adCampaigns.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => adCampaignVariants.id, { onDelete: 'set null' }),
    adsetId: uuid('adset_id').references(() => adStrategyAdsets.id, { onDelete: 'set null' }),
    kind: text('kind').notNull().default('meta_ad'),
    status: text('status').notNull().default('pending'),
    idempotencyKey: text('idempotency_key'),
    metaCampaignId: text('meta_campaign_id'),
    metaAdSetId: text('meta_ad_set_id'),
    metaCreativeId: text('meta_creative_id'),
    metaAdId: text('meta_ad_id'),
    request: jsonb('request').$type<Record<string, unknown>>(),
    response: jsonb('response').$type<Record<string, unknown>>(),
    error: text('error'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index('ad_publications_tenant_idx').on(table.tenantId),
    index('ad_publications_campaign_idx').on(table.campaignId),
    unique('ad_publications_idempotency_uq').on(table.tenantId, table.idempotencyKey),
  ],
);

export const socialContentItems = pgTable(
  'social_content_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id').references(() => socialConnections.id, { onDelete: 'set null' }),
    sourceType: text('source_type').notNull().default('prompt'),
    prompt: text('prompt'),
    imageMediaId: uuid('image_media_id').references(() => mediaFiles.id, { onDelete: 'set null' }),
    imageUrl: text('image_url'),
    title: text('title'),
    status: text('status').notNull().default('draft'),
    generatedByAi: boolean('generated_by_ai').notNull().default(false),
    publishError: text('publish_error'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdBy: uuid('created_by').references(() => users.id),
    ...timestamps(),
  },
  (table) => [
    index('social_content_items_tenant_idx').on(table.tenantId),
    index('social_content_items_status_idx').on(table.tenantId, table.status),
  ],
);

export const socialContentVariants = pgTable(
  'social_content_variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    contentId: uuid('content_id').notNull().references(() => socialContentItems.id, { onDelete: 'cascade' }),
    placement: text('placement').notNull(),
    selected: boolean('selected').notNull().default(true),
    status: text('status').notNull().default('draft'),
    headline: text('headline'),
    caption: text('caption'),
    cta: text('cta'),
    hashtags: jsonb('hashtags').$type<string[]>(),
    preview: jsonb('preview').$type<Record<string, unknown>>(),
    mediaUrl: text('media_url'),
    publishResult: jsonb('publish_result').$type<Record<string, unknown>>(),
    error: text('error'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index('social_content_variants_tenant_idx').on(table.tenantId),
    index('social_content_variants_content_idx').on(table.contentId),
    unique('social_content_variants_content_placement_uq').on(table.contentId, table.placement),
  ],
);

export const whatsappBulkSends = pgTable(
  'whatsapp_bulk_sends',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: text('status').notNull().default('draft'),
    prompt: text('prompt'),
    generatedByAi: boolean('generated_by_ai').notNull().default(false),
    segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'set null' }),
    templateName: text('template_name'),
    messageBody: text('message_body'),
    mediaId: uuid('media_id').references(() => mediaFiles.id, { onDelete: 'set null' }),
    audienceFilter: jsonb('audience_filter').$type<Record<string, unknown>>(),
    rateLimitPerMinute: integer('rate_limit_per_minute').notNull().default(60),
    totalRecipients: integer('total_recipients').notNull().default(0),
    sentCount: integer('sent_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    skippedCount: integer('skipped_count').notNull().default(0),
    lastError: text('last_error'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    ...timestamps(),
  },
  (table) => [
    index('whatsapp_bulk_sends_tenant_idx').on(table.tenantId),
    index('whatsapp_bulk_sends_status_idx').on(table.tenantId, table.status),
  ],
);

export const whatsappBulkRecipients = pgTable(
  'whatsapp_bulk_recipients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    bulkSendId: uuid('bulk_send_id').notNull().references(() => whatsappBulkSends.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    messageWamid: text('message_wamid'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index('whatsapp_bulk_recipients_tenant_idx').on(table.tenantId),
    index('whatsapp_bulk_recipients_bulk_idx').on(table.bulkSendId),
    unique('whatsapp_bulk_recipient_unique').on(table.bulkSendId, table.contactId),
  ],
);

export const aiAgentConfigs = pgTable(
  'ai_agent_configs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: tenantRef().references(() => tenants.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull().default(false),
    name: text('name').notNull().default('Agente de ventas IA'),
    businessName: text('business_name'),
    businessDescription: text('business_description'),
    salesGoal: text('sales_goal'),
    tone: text('tone').notNull().default('amable y profesional'),
    language: text('language').notNull().default('es'),
    instructions: text('instructions'),
    welcomeMessage: text('welcome_message'),
    fallbackMessage: text('fallback_message'),
    handoffMessage: text('handoff_message'),
    offHoursMessage: text('off_hours_message'),
    autoReplyEnabled: boolean('auto_reply_enabled').notNull().default(true),
    replyToFirstMessageOnly: boolean('reply_to_first_message_only').notNull().default(false),
    requireOptIn: boolean('require_opt_in').notNull().default(false),
    stopKeywords: jsonb('stop_keywords').$type<string[]>().default(['stop', 'baja', 'salir', 'cancelar', 'no gracias']),
    handoffKeywords: jsonb('handoff_keywords').$type<string[]>().default(['humano', 'asesor', 'persona', 'agente']),
    allowedMediaIds: jsonb('allowed_media_ids').$type<string[]>().default([]),
    catalog: jsonb('catalog').$type<Array<Record<string, unknown>>>().default([]),
    model: text('model'),
    temperature: integer('temperature').notNull().default(30),
    maxRepliesPerConversation: integer('max_replies_per_conversation').notNull().default(50),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ...timestamps(),
  },
  (table) => [
    index('ai_agent_configs_tenant_idx').on(table.tenantId),
    unique('ai_agent_configs_tenant_uq').on(table.tenantId),
  ],
);

/** Utilidad para migraciones RLS: todas las tablas con tenant_id. */
export const TENANT_SCOPED_TABLES = [
  'tenant_memberships',
  'subscriptions',
  'feature_flags',
  'whatsapp_accounts',
  'whatsapp_phone_numbers',
  'message_templates',
  'contacts',
  'tags',
  'contact_tags',
  'consent_records',
  'conversations',
  'messages',
  'message_status_events',
  'notes',
  'segments',
  'segment_conditions',
  'campaigns',
  'campaign_recipients',
  'campaign_events',
  'exclusion_lists',
  'automation_workflows',
  'automation_executions',
  'tasks',
  'opportunities',
  'products',
  'orders',
  'order_items',
  'sales',
  'media_files',
  'payment_intents',
  'webhook_events',
  'jobs',
  'ad_pixel_configs',
  'ad_campaigns',
  'social_connections',
  'ad_campaign_variants',
  'ad_variant_copies',
  'ad_strategy_adsets',
  'ad_publications',
  'social_content_items',
  'social_content_variants',
  'whatsapp_bulk_sends',
  'whatsapp_bulk_recipients',
  'ai_agent_configs',
] as const;

export const schema = {
  tenants,
  users,
  oauthIdentities,
  authEmailChallenges,
  roles,
  permissions,
  userRoles,
  tenantMemberships,
  plans,
  planLimits,
  subscriptions,
  featureFlags,
  whatsappAccounts,
  whatsappPhoneNumbers,
  messageTemplates,
  contacts,
  tags,
  contactTags,
  consentRecords,
  conversations,
  messages,
  messageStatusEvents,
  notes,
  segments,
  segmentConditions,
  campaigns,
  campaignRecipients,
  campaignEvents,
  exclusionLists,
  automationWorkflows,
  automationExecutions,
  tasks,
  opportunities,
  products,
  orders,
  orderItems,
  sales,
  mediaFiles,
  paymentIntents,
  auditLogs,
  usageRecords,
  webhookEvents,
  jobs,
  adPixelConfigs,
  adCampaigns,
  socialConnections,
  adCampaignVariants,
  adVariantCopies,
  adStrategyAdsets,
  adPublications,
  socialContentItems,
  socialContentVariants,
  whatsappBulkSends,
  whatsappBulkRecipients,
  aiAgentConfigs,
};

export { sql };

