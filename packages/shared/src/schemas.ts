import { z } from 'zod';
import {
  CAMPAIGN_STATUSES,
  COMMERCIAL_STAGES,
  CONSENT_STATUSES,
  CONTACT_CLASSIFICATIONS,
  CONTACT_GENDERS,
  FINANCIAL_TRANSACTION_CATEGORIES,
  FINANCIAL_TRANSACTION_STATUSES,
  FINANCIAL_TRANSACTION_TYPES,
  ROLES,
} from './constants';
import { AMERICAN_COUNTRY_CODES, AMERICAN_CURRENCY_CODES } from './locale';

export const loginSchema = z.object({
  identifier: z.string().min(1).max(255),
  password: z.string().min(8).max(128),
});

export const oauthEmailVerificationSchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^[0-9]{6}$/),
});

export const SUPPORTED_LANGUAGES = ['es', 'en', 'pt', 'fr'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const userLocalePreferencesSchema = z.object({
  preferredCountry: z.enum(AMERICAN_COUNTRY_CODES),
  preferredCurrency: z.enum(AMERICAN_CURRENCY_CODES),
  preferredLanguage: z.enum(SUPPORTED_LANGUAGES).default('es'),
});

export const localCurrencySchema = z.enum(AMERICAN_CURRENCY_CODES);

export const metaAppSecretSchema = z.object({
  appSecret: z.string().trim().min(1).max(256),
});

export const openAiModelsRequestSchema = z.object({
  apiKey: z.string().trim().min(1).max(512).optional(),
});

export const openAiSettingsSchema = z.object({
  apiKey: z.string().trim().min(1).max(512).optional(),
  model: z.string().trim().min(1).max(100),
});

export const registerSchema = z.object({
  companyName: z.string().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/),
  fullName: z.string().min(2).max(120),
  email: z.email().max(255),
  username: z.string().min(2).max(60).regex(/^[a-zA-Z0-9_]+$/).optional(),
  password: z.string().min(8).max(128),
});

export const contactCreateSchema = z.object({
  name: z.string().trim().min(1).max(120).nullable().optional(),
  phoneE164: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, 'Formato E.164 requerido, por ejemplo +59171234567'),
  waId: z.string().trim().max(40).optional(),
  city: z.string().trim().max(120).nullable().optional(),
  gender: z.enum(CONTACT_GENDERS).nullable().optional(),
  origin: z.string().max(60).optional(),
  campaignId: z.string().uuid().optional(),
  productInterest: z.string().max(120).optional(),
  consentStatus: z.enum(CONSENT_STATUSES).optional(),
  consentSource: z.string().max(120).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  commercialStage: z.enum(COMMERCIAL_STAGES).optional(),
  classification: z.enum(CONTACT_CLASSIFICATIONS).optional(),
});

export const contactUpdateSchema = contactCreateSchema.partial().extend({
  archived: z.boolean().optional(),
  nextAction: z.string().max(240).optional(),
  ownerId: z.string().uuid().optional(),
  interestLevel: z.number().int().min(0).max(100).optional(),
  score: z.number().int().min(0).max(1000).optional(),
  classificationReason: z.string().max(500).optional(),
});

export const financialTransactionSchema = z.object({
  type: z.enum(FINANCIAL_TRANSACTION_TYPES),
  category: z.enum(FINANCIAL_TRANSACTION_CATEGORIES),
  amount: z.number().positive().max(999_999_999),
  currency: z.enum(AMERICAN_CURRENCY_CODES).default('BOB'),
  status: z.enum(FINANCIAL_TRANSACTION_STATUSES).default('paid'),
  contactId: z.uuid().optional(),
  saleId: z.uuid().optional(),
  adCampaignId: z.uuid().optional(),
  note: z.string().trim().max(500).optional(),
  occurredAt: z.iso.datetime().optional(),
}).superRefine((entry, ctx) => {
  if (entry.type === 'income' && entry.category !== 'sale_payment') {
    ctx.addIssue({ code: 'custom', message: 'Los ingresos deben registrarse como pago de venta', path: ['category'] });
  }
  if (entry.type === 'expense' && entry.category === 'sale_payment') {
    ctx.addIssue({ code: 'custom', message: 'Un pago de venta debe ser un ingreso', path: ['category'] });
  }
});

export const financialSettingsSchema = z.object({
  openingCapital: z.number().min(0).max(999_999_999),
  asOf: z.iso.datetime(),
});

export const segmentCreateSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(500).optional(),
  conditions: z.object({
    classifications: z.array(z.enum(CONTACT_CLASSIFICATIONS)).optional(),
    tags: z.array(z.string()).optional(),
    productInterest: z.array(z.string()).optional(),
    campaignOrigin: z.array(z.string()).optional(),
    hasPurchased: z.boolean().optional(),
    inactiveDays: z.number().int().min(1).max(3650).optional(),
    consentRequired: z.boolean().optional(),
  }),
});

export const campaignCreateSchema = z.object({
  name: z.string().min(2).max(120),
  segmentId: z.string().uuid().optional(),
  classifications: z.array(z.enum(CONTACT_CLASSIFICATIONS)).optional(),
  type: z.enum(['template', 'service']),
  templateName: z.string().max(100).optional(),
  content: z.object({
    body: z.string().max(4096).optional(),
    mediaFileId: z.string().uuid().optional(),
    mediaKind: z.enum(['image', 'video', 'document', 'audio']).optional(),
  }),
  scheduledAt: z.iso.datetime().optional(),
  rateLimitPerMinute: z.number().int().min(1).max(4800).optional(),
});

export const reenAdsGenerateSchema = z.object({
  prompt: z.string().trim().min(8).max(4000),
  imageMediaId: z.string().uuid().optional(),
  assetMediaIds: z.array(z.string().uuid()).min(1).max(10).optional(),
  imageUrl: z.string().url().max(2000).optional(),
  name: z.string().trim().max(120).optional(),
  objective: z.enum(['OUTCOME_ENGAGEMENT', 'OUTCOME_TRAFFIC', 'OUTCOME_SALES', 'OUTCOME_LEADS', 'OUTCOME_AWARENESS']).optional(),
  adAccountId: z.string().trim().max(120).optional(),
  pageId: z.string().trim().max(120).optional(),
  creativeType: z.enum(['single_image', 'carousel', 'video']).optional(),
  budgetMode: z.enum(['daily', 'lifetime']).optional(),
  publishToPage: z.boolean().optional(),
  placements: z.array(z.enum(['facebook_feed', 'facebook_stories', 'facebook_reels', 'instagram_feed', 'instagram_stories', 'instagram_reels'])).optional(),
  targetUrl: z.string().url().max(2000).optional(),
  cta: z.string().trim().max(60).optional(),
  audience: z.record(z.string(), z.unknown()).optional(),
  budget: z.record(z.string(), z.unknown()).optional(),
});

export const reenAdsUpdateSchema = z.object({
  name: z.string().trim().max(120).optional(),
  status: z.string().trim().max(40).optional(),
  objective: z.string().trim().max(80).optional(),
  prompt: z.string().trim().max(4000).optional(),
  imageUrl: z.string().url().max(2000).nullable().optional(),
  headline: z.string().trim().max(255).optional(),
  primaryText: z.string().trim().max(2000).optional(),
  description: z.string().trim().max(500).optional(),
  cta: z.string().trim().max(60).optional(),
  targetUrl: z.string().url().max(2000).nullable().optional(),
  audience: z.record(z.string(), z.unknown()).optional(),
  budget: z.record(z.string(), z.unknown()).optional(),
  variants: z.array(z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().max(120).optional(),
    angle: z.string().trim().max(200).optional(),
    headline: z.string().trim().max(255).optional(),
    primaryText: z.string().trim().max(2000).optional(),
    description: z.string().trim().max(500).optional(),
    cta: z.string().trim().max(60).optional(),
    imageUrl: z.string().url().max(2000).nullable().optional(),
    targetUrl: z.string().url().max(2000).nullable().optional(),
    status: z.string().trim().max(40).optional(),
    copies: z.array(z.object({
      id: z.string().uuid().optional(),
      headline: z.string().trim().max(255).optional(),
      primaryText: z.string().trim().max(2000).optional(),
      description: z.string().trim().max(500).optional(),
      cta: z.string().trim().max(60).optional(),
      isSelected: z.boolean().optional(),
    })).max(5).optional(),
  })).max(5).optional(),
  strategies: z.array(z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().max(120).optional(),
    strategyKey: z.string().trim().max(80).optional(),
    strategyLabel: z.string().trim().max(120).optional(),
    status: z.string().trim().max(40).optional(),
    audience: z.record(z.string(), z.unknown()).optional(),
    budget: z.record(z.string(), z.unknown()).optional(),
    placements: z.record(z.string(), z.unknown()).optional(),
    optimizationGoal: z.string().trim().max(80).optional(),
    billingEvent: z.string().trim().max(80).optional(),
  })).max(20).optional(),
});

export const socialGenerateSchema = z.object({
  prompt: z.string().trim().min(8).max(4000),
  imageMediaId: z.string().uuid().optional(),
  imageUrl: z.string().url().max(2000).optional(),
  title: z.string().trim().max(120).optional(),
  placements: z.array(z.enum(['feed', 'post', 'instagram_feed', 'story', 'reel', 'all'])).optional(),
});

export const socialPublishSchema = z.object({
  placements: z.array(z.enum(['feed', 'post', 'instagram_feed', 'story', 'reel', 'all'])).optional(),
  pageId: z.string().trim().max(120).optional(),
  instagramAccountId: z.string().trim().max(120).optional(),
});

export const whatsappBulkGenerateSchema = z.object({
  prompt: z.string().trim().min(8).max(4000),
  name: z.string().trim().max(120).optional(),
  segmentId: z.string().uuid().optional(),
  templateName: z.string().trim().max(120).optional(),
});

export const whatsappBulkSendSchema = z.object({
  name: z.string().trim().min(2).max(120),
  prompt: z.string().trim().max(4000).optional(),
  segmentId: z.string().uuid().optional(),
  templateName: z.string().trim().max(120).optional(),
  messageBody: z.string().trim().max(4096).optional(),
  mediaId: z.string().uuid().optional(),
  contactIds: z.array(z.string().uuid()).max(5000).optional(),
  audienceFilter: z.record(z.string(), z.unknown()).optional(),
  rateLimitPerMinute: z.number().int().min(1).max(4800).optional(),
  scheduledAt: z.iso.datetime().optional(),
  confirm: z.boolean().optional(),
});

export const aiAgentConfigSchema = z.object({
  enabled: z.boolean().optional(),
  name: z.string().trim().max(120).optional(),
  businessName: z.string().trim().max(120).optional(),
  businessDescription: z.string().trim().max(4000).optional(),
  salesGoal: z.string().trim().max(1000).optional(),
  tone: z.string().trim().max(120).optional(),
  language: z.string().trim().max(20).optional(),
  instructions: z.string().trim().max(8000).optional(),
  welcomeMessage: z.string().trim().max(1000).optional(),
  fallbackMessage: z.string().trim().max(1000).optional(),
  handoffMessage: z.string().trim().max(1000).optional(),
  offHoursMessage: z.string().trim().max(1000).optional(),
  autoReplyEnabled: z.boolean().optional(),
  replyToFirstMessageOnly: z.boolean().optional(),
  requireOptIn: z.boolean().optional(),
  stopKeywords: z.array(z.string().trim().max(40)).max(30).optional(),
  handoffKeywords: z.array(z.string().trim().max(40)).max(30).optional(),
  allowedMediaIds: z.array(z.string().uuid()).max(50).optional(),
  catalog: z.array(z.object({
    name: z.string().trim().max(120),
    description: z.string().trim().max(1000).optional(),
    price: z.union([z.string(), z.number()]).optional(),
    currency: z.string().trim().max(10).optional(),
    mediaId: z.string().uuid().optional(),
    url: z.string().url().max(2000).optional(),
  })).max(100).optional(),
  model: z.string().trim().max(120).optional(),
  temperature: z.number().int().min(0).max(100).optional(),
  maxRepliesPerConversation: z.number().int().min(1).max(500).optional(),
});

export const productSchema = z.object({
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().max(120).optional(),
  description: z.string().trim().max(4000).optional(),
  details: z.string().trim().max(120000).optional(), // > 10000 palabras
  price: z.union([z.string(), z.number()]).optional(),
  currency: z.string().trim().max(10).optional(),
  active: z.boolean().optional(),
  aiEnabled: z.boolean().optional(),
  mediaIds: z.array(z.string().uuid()).max(30).optional(),
});
export const aiAgentPreviewSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  contactName: z.string().trim().max(120).optional(),
});

export const campaignUpdateSchema = campaignCreateSchema.partial().extend({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
});

export const automationCreateSchema = z.object({
  name: z.string().min(2).max(120),
  trigger: z.object({
    type: z.enum(['no_reply', 'product_interest', 'purchase_confirmed', 'reactivation']),
    inactiveDays: z.number().int().min(1).optional(),
  }),
  conditions: z.object({
    classifications: z.array(z.enum(CONTACT_CLASSIFICATIONS)).optional(),
  }),
  actions: z.array(
    z.object({
      type: z.enum(['update_classification', 'create_task', 'add_to_segment', 'create_opportunity']),
      value: z.string().max(120).optional(),
    }),
  ),
  enabled: z.boolean().optional(),
});

export const inviteUserSchema = z.object({
  email: z.email().max(255),
  fullName: z.string().min(2).max(120),
  role: z.enum(ROLES),
  password: z.string().min(8).max(128),
});

export const whatsappConnectSchema = z.object({
  code: z.string().min(10),
  wabaId: z.string().min(5).optional(),
  phoneNumberId: z.string().min(5).optional(),
  displayName: z.string().max(120).optional(),
  redirectUri: z.string().url().optional(),
});

export const noteSchema = z.object({
  body: z.string().min(1).max(2000),
});

export const saleSchema = z.object({
  amount: z.number().positive(),
  currency: z.string().length(3).default('BOB'),
  product: z.string().max(120).optional(),
  externalOrderId: z.string().max(120).optional(),
  verifiedSource: z.string().min(2).max(80),
  attributedCampaignId: z.string().uuid().optional(),
});

