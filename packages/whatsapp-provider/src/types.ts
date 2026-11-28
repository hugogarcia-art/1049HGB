import type { MessageStatusUpdate, NormalizedIncomingMessage, ProviderSendResult } from '@sr/shared';

export interface PreparedMedia {
  mediaId?: string;
  link?: string;
  caption?: string;
  filename?: string;
}

export interface SendTextParams {
  phoneNumberId: string;
  to: string;
  body: string;
  previewUrl?: boolean;
}

export interface SendTemplateParams {
  phoneNumberId: string;
  to: string;
  templateName: string;
  language?: string;
  components?: unknown[];
  media?: PreparedMedia;
}

export interface SendMediaParams {
  phoneNumberId: string;
  to: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  media: PreparedMedia;
  caption?: string;
}

export interface UploadMediaParams {
  phoneNumberId: string;
  file: Buffer | Uint8Array;
  mimeType: string;
  filename: string;
}

export interface PhoneNumberInfo {
  id: string;
  displayName?: string;
  verifiedName?: string;
  e164?: string;
  countryCode?: string;
  status?: string;
  qualityRating?: string;
  messagingLimit?: string;
  throughput?: string;
}

/** Un `change` del payload de Meta. Puede existir más de uno por petición. */
export interface WebhookChange {
  phoneNumberId?: string;
  wabaId?: string;
  messages: NormalizedIncomingMessage[];
  statuses: MessageStatusUpdate[];
}

export interface ParsedWebhook {
  /** Agregado de todos los cambios (compatibilidad con consumidores existentes). */
  messages: NormalizedIncomingMessage[];
  /** Agregado de todos los cambios (compatibilidad con consumidores existentes). */
  statuses: MessageStatusUpdate[];
  /** Primer número encontrado, por compatibilidad. Usa `changes` para multi-WABA. */
  phoneNumberId?: string;
  /** Primera WABA encontrada, por compatibilidad. Usa `changes` para multi-WABA. */
  wabaId?: string;
  /** Cambios separados para resolver el tenant correcto en payloads multi-número. */
  changes: WebhookChange[];
}

/**
 * Capa de abstracción. Cualquier proveedor oficial futuro implementa esta
 * interfaz sin que CRM ni Campaign Manager conozcan detalles de Meta.
 */
export interface WhatsAppProvider {
  readonly name: string;
  verifyWebhook(mode: string | undefined, token: string | undefined, challenge: string | undefined): string | null;
  verifySignature(rawBody: string | Buffer, signatureHeader: string | undefined): boolean;
  parseWebhook(payload: unknown): ParsedWebhook;
  sendText(params: SendTextParams): Promise<ProviderSendResult>;
  sendTemplate(params: SendTemplateParams): Promise<ProviderSendResult>;
  sendMedia(params: SendMediaParams): Promise<ProviderSendResult>;
  uploadMedia(params: UploadMediaParams): Promise<{ id: string }>;
  markRead(phoneNumberId: string, messageId: string): Promise<void>;
  getPhoneNumber(phoneNumberId: string): Promise<PhoneNumberInfo>;
  getTemplates(wabaId: string): Promise<Array<{ id: string; name: string; category: string; status: string; language: string; components?: unknown[] }>>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}
