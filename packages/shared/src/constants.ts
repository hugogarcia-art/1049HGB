/**
 * Constantes de negocio compartidas. Las reglas de WhatsApp se derivan de la
 * documentación oficial de Meta (consultada noviembre 2026) y se revisan en
 * cada upgrade de API.
 */

export const CONTACT_CLASSIFICATIONS = [
  'new',
  'hot',
  'cold',
  'buyer',
  'interested',
  'in_follow_up',
  'pending_order',
  'frequent',
  'vip',
  'inactive',
  'recovered',
] as const;

export const COMMERCIAL_STAGES = [
  'new',
  'contacted',
  'qualified',
  'proposal',
  'negotiation',
  'won',
  'lost',
] as const;

export const CONSENT_STATUSES = ['unknown', 'opted_in', 'opted_out'] as const;

export const CONTACT_GENDERS = ['female', 'male', 'non_binary', 'prefer_not_to_say'] as const;

export const FINANCIAL_TRANSACTION_TYPES = ['income', 'expense'] as const;

export const FINANCIAL_TRANSACTION_CATEGORIES = ['sale_payment', 'product_cost', 'shipping', 'advertising', 'other'] as const;

export const FINANCIAL_TRANSACTION_STATUSES = ['pending', 'paid'] as const;

export const CAMPAIGN_STATUSES = [
  'draft',
  'scheduled',
  'running',
  'paused',
  'completed',
  'cancelled',
] as const;

export const MESSAGE_DIRECTIONS = ['inbound', 'outbound'] as const;

export const MESSAGE_STATUSES = [
  'accepted',
  'sent',
  'delivered',
  'read',
  'failed',
  'deleted',
] as const;

/** Límites reales de la WhatsApp Cloud API por tipo de archivo. */
export const WHATSAPP_MEDIA_LIMITS = {
  image: { maxBytes: 5 * 1024 * 1024, mime: ['image/jpeg', 'image/png', 'image/webp'] },
  video: { maxBytes: 16 * 1024 * 1024, mime: ['video/mp4', 'video/3gpp'] },
  audio: { maxBytes: 16 * 1024 * 1024, mime: ['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4', 'audio/ogg'] },
  document: {
    maxBytes: 100 * 1024 * 1024,
    mime: [
      'text/plain',
      'application/pdf',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
  },
  sticker: { maxBytes: 500 * 1024, mime: ['image/webp'] },
} as const;

/** Límite global de la API para mensajes multimedia (documentos). */
export const WHATSAPP_GLOBAL_MEDIA_MAX_BYTES = 100 * 1024 * 1024;

/** Tamaño máximo que acepta el almacenamiento de la plataforma (no de WhatsApp). */
export const STORAGE_MAX_BYTES = 64 * 1024 * 1024 * 1024;
export const STORAGE_MAX_LABEL = '64 GB';

export const MESSAGING_TIERS = ['TIER_250', 'TIER_2K', 'TIER_10K', 'TIER_100K', 'TIER_UNLIMITED'] as const;

export const DEFAULT_RATE_LIMIT_PER_MINUTE = 60;
export const MAX_RATE_LIMIT_PER_MINUTE = 4800; // 80 msg/s * 60 (throughput por defecto)

export const ROLES = ['superadmin', 'admin', 'supervisor', 'agent'] as const;
