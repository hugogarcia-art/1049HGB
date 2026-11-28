import { createHmac, timingSafeEqual } from 'node:crypto';
import type { MessageStatusUpdate, NormalizedIncomingMessage, ProviderSendResult } from '@sr/shared';
import {
  ProviderError,
  type ParsedWebhook,
  type PhoneNumberInfo,
  type WebhookChange,
  type SendMediaParams,
  type SendTemplateParams,
  type SendTextParams,
  type UploadMediaParams,
  type WhatsAppProvider,
} from './types';

export interface MetaCloudConfig {
  accessToken: string;
  appSecret: string;
  verifyToken: string;
  apiVersion?: string;
}

type Json = Record<string, any>;

/**
 * Adaptador oficial de WhatsApp Business Cloud API (Meta Graph API).
 * No contiene lógica de reintentos que evada límites: los errores 130429 y
 * 131057 se propagan para que el motor de colas aplique backoff.
 */
export class MetaCloudProvider implements WhatsAppProvider {
  readonly name = 'meta-cloud-api';
  private readonly baseUrl: string;

  constructor(private readonly config: MetaCloudConfig) {
    this.baseUrl = `https://graph.facebook.com/${config.apiVersion ?? 'v27.0'}`;
    if (!config.accessToken) throw new Error('MetaCloudProvider requiere accessToken');
  }

  verifyWebhook(mode: string | undefined, token: string | undefined, challenge: string | undefined): string | null {
    if (mode === 'subscribe' && token && token === this.config.verifyToken && challenge) return challenge;
    return null;
  }

  verifySignature(rawBody: string | Buffer, signatureHeader: string | undefined): boolean {
    if (!signatureHeader || !this.config.appSecret) return false;
    const expected = `sha256=${createHmac('sha256', this.config.appSecret).update(rawBody).digest('hex')}`;
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhook(payload: unknown): ParsedWebhook {
    const messages: NormalizedIncomingMessage[] = [];
    const statuses: MessageStatusUpdate[] = [];
    const changes: WebhookChange[] = [];
    const root = payload as Json;
    const entries = Array.isArray(root?.entry) ? root.entry : [];

    for (const entry of entries) {
      const rawChanges = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const rawChange of rawChanges) {
        const value = (rawChange?.value ?? {}) as Json;
        const phoneNumberId = value?.metadata?.phone_number_id as string | undefined;
        const wabaId = value?.waba_id as string | undefined;
        const changeMessages: NormalizedIncomingMessage[] = [];
        const changeStatuses: MessageStatusUpdate[] = [];

        const profiles = new Map<string, string>();
        for (const contact of Array.isArray(value?.contacts) ? value.contacts : []) {
          if (contact?.wa_id && contact?.profile?.name) profiles.set(contact.wa_id, contact.profile.name);
        }

        for (const message of Array.isArray(value?.messages) ? value.messages : []) {
          const from = String(message?.from ?? '');
          const type = String(message?.type ?? 'unknown') as NormalizedIncomingMessage['type'];
          let text: string | undefined;
          let mediaId: string | undefined;
          let mediaMimeType: string | undefined;

          if (type === 'text') text = message?.text?.body;
          else if (type === 'interactive') {
            text = message?.interactive?.button_reply?.title ?? message?.interactive?.list_reply?.title;
          } else if (message?.[type]) {
            mediaId = message[type]?.id;
            mediaMimeType = message[type]?.mime_type;
            text = message[type]?.caption;
          }

          changeMessages.push({
            wamid: String(message?.id ?? ''),
            contactWaId: from,
            phoneE164: `+${from}`,
            name: profiles.get(from),
            type,
            text,
            timestamp: Number(message?.timestamp ?? 0),
            mediaId,
            mediaMimeType,
          });
        }

        for (const status of Array.isArray(value?.statuses) ? value.statuses : []) {
          const error = Array.isArray(status?.errors) ? status.errors[0] : undefined;
          changeStatuses.push({
            wamid: String(status?.id ?? ''),
            status: String(status?.status ?? 'accepted') as MessageStatusUpdate['status'],
            timestamp: Number(status?.timestamp ?? 0),
            errorCode: error?.code ? Number(error.code) : undefined,
            errorTitle: error?.title,
            pricingCategory: status?.pricing?.category,
            billable: typeof status?.pricing?.billable === 'boolean' ? status.pricing.billable : undefined,
          });
        }

        changes.push({ phoneNumberId, wabaId, messages: changeMessages, statuses: changeStatuses });
        messages.push(...changeMessages);
        statuses.push(...changeStatuses);
      }
    }

    return {
      messages,
      statuses,
      changes,
      phoneNumberId: changes.find((item) => item.phoneNumberId)?.phoneNumberId,
      wabaId: changes.find((item) => item.wabaId)?.wabaId,
    };
  }

  private async request<T = Json>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        ...(init?.headers ?? {}),
      },
    });
    const text = await response.text();
    let body: Json = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text };
    }
    if (!response.ok) {
      const err = body?.error;
      throw new ProviderError(
        err?.message ?? `Meta API respondió ${response.status}`,
        response.status,
        err,
      );
    }
    return body as T;
  }

  private toSendResult(data: Json): ProviderSendResult {
    const messageId = Array.isArray(data?.messages) ? String(data.messages[0]?.id ?? '') : '';
    if (!messageId) throw new ProviderError('Meta no devolvió un WAMID', 502, data);
    return {
      providerMessageId: messageId,
      acceptedAt: new Date().toISOString(),
      pacingStatus: data?.pacing_status ? String(data.pacing_status) : undefined,
    };
  }

  async sendText(params: SendTextParams): Promise<ProviderSendResult> {
    return this.toSendResult(await this.request<Json>(`/${params.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.to,
        type: 'text',
        text: { preview_url: params.previewUrl ?? false, body: params.body },
      }),
    }));
  }

  async sendTemplate(params: SendTemplateParams): Promise<ProviderSendResult> {
    const template: Json = {
      name: params.templateName,
      language: { code: params.language ?? 'es' },
    };
    if (params.components?.length) template.components = params.components;
    if (params.media?.mediaId || params.media?.link) {
      const header: Json = {
        type: params.media.mediaId ? 'image' : 'document',
        image: params.media.mediaId ? { id: params.media.mediaId } : undefined,
        document: params.media.link ? { link: params.media.link, filename: params.media.filename } : undefined,
      };
      template.components = [...(template.components ?? []), { type: 'header', parameters: [header] }];
    }
    return this.toSendResult(await this.request<Json>(`/${params.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.to,
        type: 'template',
        template,
      }),
    }));
  }

  async sendMedia(params: SendMediaParams): Promise<ProviderSendResult> {
    const payload: Json = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: params.to,
      type: params.kind,
      [params.kind]: {
        ...(params.media.mediaId ? { id: params.media.mediaId } : { link: params.media.link }),
        ...(params.kind !== 'audio' && params.caption ? { caption: params.caption } : {}),
        ...(params.kind === 'document' && params.media.filename ? { filename: params.media.filename } : {}),
      },
    };
    return this.toSendResult(await this.request<Json>(`/${params.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }));
  }

  async uploadMedia(params: UploadMediaParams): Promise<{ id: string }> {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', params.mimeType);
    const blob = new Blob([params.file], { type: params.mimeType });
    form.append('file', blob, params.filename);
    return this.request<{ id: string }>(`/${params.phoneNumberId}/media`, { method: 'POST', body: form });
  }

  async markRead(phoneNumberId: string, messageId: string): Promise<void> {
    await this.request(`/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
      }),
    });
  }

  async getPhoneNumber(phoneNumberId: string): Promise<PhoneNumberInfo> {
    const fields = [
      'id',
      'display_name',
      'verified_name',
      'country_code',
      'e164_number',
      'account_status',
      'quality_rating',
      'throughput',
      'whatsapp_business_manager_messaging_limit',
    ].join(',');
    const data = await this.request<Json>(`/${phoneNumberId}?fields=${fields}`);
    return {
      id: data.id,
      displayName: data.display_name,
      verifiedName: data.verified_name,
      countryCode: data.country_code,
      e164: data.e164_number,
      status: data.account_status,
      qualityRating: data.quality_rating,
      throughput: data.throughput,
      messagingLimit: data.whatsapp_business_manager_messaging_limit,
    };
  }

  async getTemplates(
    wabaId: string,
  ): Promise<Array<{ id: string; name: string; category: string; status: string; language: string; components?: unknown[] }>> {
    const data = await this.request<Json>(`/${wabaId}/message_templates?limit=100`);
    const items = Array.isArray(data?.data) ? data.data : [];
    return items.map((item: Json) => ({
      id: String(item.id),
      name: String(item.name),
      category: String(item.category),
      status: String(item.status),
      language: String(item.language),
      components: item.components,
    }));
  }
}
