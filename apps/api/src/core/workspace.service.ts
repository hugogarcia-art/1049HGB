import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  db,
  withTenant,
  withPlatform,
  tenants,
  users,
  tenantMemberships,
  plans,
  subscriptions,
  usageRecords,
  mediaFiles,
  paymentIntents,
  auditLogs,
  whatsappAccounts,
  whatsappPhoneNumbers,
  messageTemplates,
  contacts,
  messages,
  campaigns,
  campaignRecipients,
  campaignEvents,
  exclusionLists,
  sales,
  webhookEvents,
  jobs,
  type Transaction,
} from '@sr/database';
import { MetaCloudProvider, SecretBox, type WhatsAppProvider } from '@sr/whatsapp-provider';
import { STORAGE_MAX_BYTES, STORAGE_MAX_LABEL, WHATSAPP_MEDIA_LIMITS } from '@sr/shared';
import type { UploadedFile } from '../types/upload';
import { isRetryableProviderError, retryMarker } from '../jobs/job-utils';

const secretBox = () => new SecretBox(process.env.TOKEN_ENCRYPTION_KEY);

/** El cifrador devuelve claves genéricas; la BD usa nombres token*. */
export function toStoredToken(encrypted: { ciphertext: string; iv: string; tag: string }) {
  return { tokenCiphertext: encrypted.ciphertext, tokenIv: encrypted.iv, tokenTag: encrypted.tag };
}

@Injectable()
export class WorkspaceService {
  /* ---------------------------- Dashboard --------------------------- */

  async summary(tenantId: string, days = 30) {
    return withTenant(tenantId, async (tx) => {
      const since = new Date(Date.now() - days * 86_400_000);
      const [contactStats] = await tx
        .select({
          total: count(),
          hot: sql<number>`count(*) filter (where ${contacts.classification} = 'hot')`,
          cold: sql<number>`count(*) filter (where ${contacts.classification} = 'cold')`,
          buyers: sql<number>`count(*) filter (where ${contacts.classification} in ('buyer','frequent','vip'))`,
          vip: sql<number>`count(*) filter (where ${contacts.classification} = 'vip')`,
          recovered: sql<number>`count(*) filter (where ${contacts.classification} = 'recovered')`,
          newInPeriod: sql<number>`count(*) filter (where ${contacts.createdAt} >= ${since})`,
        })
        .from(contacts)
        .where(eq(contacts.tenantId, tenantId));

      const [campaignStats] = await tx
        .select({
          active: sql<number>`count(*) filter (where ${campaigns.status} in ('running','scheduled'))`,
          total: count(),
        })
        .from(campaigns)
        .where(eq(campaigns.tenantId, tenantId));

      const [messageStats] = await tx
        .select({
          sent: sql<number>`count(*) filter (where ${messages.direction} = 'outbound' and ${messages.sentAt} is not null)`,
          delivered: sql<number>`count(*) filter (where ${messages.deliveredAt} is not null)`,
          read: sql<number>`count(*) filter (where ${messages.readAt} is not null)`,
          failed: sql<number>`count(*) filter (where ${messages.status} = 'failed')`,
          inbound: sql<number>`count(*) filter (where ${messages.direction} = 'inbound')`,
        })
        .from(messages)
        .where(and(eq(messages.tenantId, tenantId), gte(messages.createdAt, since)));

      const [salesStats] = await tx
        .select({
          count: count(),
          revenue: sql<string>`coalesce(sum(${sales.amount}), 0)`,
        })
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), gte(sales.soldAt, since)));

      const sent = Number(messageStats?.sent ?? 0);
      const inbound = Number(messageStats?.inbound ?? 0);
      return {
        contacts: {
          total: Number(contactStats?.total ?? 0),
          new: Number(contactStats?.newInPeriod ?? 0),
          hot: Number(contactStats?.hot ?? 0),
          cold: Number(contactStats?.cold ?? 0),
          buyers: Number(contactStats?.buyers ?? 0),
          vip: Number(contactStats?.vip ?? 0),
          recovered: Number(contactStats?.recovered ?? 0),
        },
        campaigns: { active: Number(campaignStats?.active ?? 0), total: Number(campaignStats?.total ?? 0) },
        messages: {
          sent,
          delivered: Number(messageStats?.delivered ?? 0),
          read: Number(messageStats?.read ?? 0),
          failed: Number(messageStats?.failed ?? 0),
          responseRate: sent > 0 ? Math.round((inbound / sent) * 1000) / 10 : 0,
        },
        sales: { count: Number(salesStats?.count ?? 0), revenue: Number(salesStats?.revenue ?? 0) },
        periodDays: days,
      };
    });
  }

  async series(tenantId: string, days = 30) {
    return withTenant(tenantId, async (tx) => {
      const since = new Date(Date.now() - days * 86_400_000);
      const contactRows = await tx
        .select({ day: sql<string>`to_char(${contacts.createdAt}, 'YYYY-MM-DD')`, value: count() })
        .from(contacts)
        .where(and(eq(contacts.tenantId, tenantId), gte(contacts.createdAt, since)))
        .groupBy(sql`1`)
        .orderBy(sql`1`);
      const messageRows = await tx
        .select({
          day: sql<string>`to_char(${messages.createdAt}, 'YYYY-MM-DD')`,
          sent: sql<number>`count(*) filter (where ${messages.direction} = 'outbound')`,
          delivered: sql<number>`count(*) filter (where ${messages.deliveredAt} is not null)`,
        })
        .from(messages)
        .where(and(eq(messages.tenantId, tenantId), gte(messages.createdAt, since)))
        .groupBy(sql`1`)
        .orderBy(sql`1`);
      const saleRows = await tx
        .select({ day: sql<string>`to_char(${sales.soldAt}, 'YYYY-MM-DD')`, value: sql<string>`sum(${sales.amount})`, count: count() })
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), gte(sales.soldAt, since)))
        .groupBy(sql`1`)
        .orderBy(sql`1`);
      const campaignRows = await tx
        .select({ id: campaigns.id, name: campaigns.name, status: campaigns.status })
        .from(campaigns)
        .where(eq(campaigns.tenantId, tenantId))
        .limit(10);
      const campaignSeries = [];
      for (const campaign of campaignRows) {
        const [stats] = await tx
          .select({
            total: count(),
            sent: sql<number>`count(*) filter (where ${campaignRecipients.sentAt} is not null)`,
            delivered: sql<number>`count(*) filter (where ${campaignRecipients.deliveredAt} is not null)`,
            read: sql<number>`count(*) filter (where ${campaignRecipients.readAt} is not null)`,
          })
          .from(campaignRecipients)
          .where(eq(campaignRecipients.campaignId, campaign.id));
        campaignSeries.push({ ...campaign, ...(stats ?? {}) });
      }
      return { contacts: contactRows, messages: messageRows, sales: saleRows, campaigns: campaignSeries };
    });
  }

  async activity(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const newContacts = await tx.select({ id: contacts.id, name: contacts.name, phoneE164: contacts.phoneE164, createdAt: contacts.createdAt }).from(contacts).where(eq(contacts.tenantId, tenantId)).orderBy(desc(contacts.createdAt)).limit(8);
      const campaignRows = await tx.select({ id: campaigns.id, name: campaigns.name, status: campaigns.status, createdAt: campaigns.createdAt }).from(campaigns).where(eq(campaigns.tenantId, tenantId)).orderBy(desc(campaigns.createdAt)).limit(5);
      const saleRows = await tx.select({ id: sales.id, amount: sales.amount, soldAt: sales.soldAt, verifiedSource: sales.verifiedSource }).from(sales).where(eq(sales.tenantId, tenantId)).orderBy(desc(sales.soldAt)).limit(5);
      const errorEvents = await tx.select({ id: webhookEvents.id, eventType: webhookEvents.eventType, error: webhookEvents.error, createdAt: webhookEvents.createdAt }).from(webhookEvents).where(and(eq(webhookEvents.tenantId, tenantId), sql`${webhookEvents.error} is not null`)).orderBy(desc(webhookEvents.createdAt)).limit(5);
      return { newContacts, campaigns: campaignRows, sales: saleRows, errors: errorEvents };
    });
  }

  /* ---------------------------- WhatsApp ---------------------------- */

  async providerFor(tenantId: string): Promise<{ provider: WhatsAppProvider; account: any; phone?: any }> {
    const accounts = await withTenant(tenantId, (tx) => tx.select().from(whatsappAccounts).where(eq(whatsappAccounts.tenantId, tenantId)).limit(1));
    const account = accounts[0];
    if (!account || account.status !== 'connected') throw new ServiceUnavailableException('No hay una cuenta de WhatsApp conectada');
    if (!process.env.META_APP_SECRET || !process.env.META_WEBHOOK_VERIFY_TOKEN) {
      throw new ServiceUnavailableException('Faltan META_APP_SECRET o META_WEBHOOK_VERIFY_TOKEN');
    }
    const box = secretBox();
    const token = box.decrypt(account.tokenCiphertext, account.tokenIv, account.tokenTag);
    const provider = new MetaCloudProvider({
      accessToken: token,
      appSecret: process.env.META_APP_SECRET,
      verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN,
    });
    const phones = await withTenant(tenantId, (tx) => tx.select().from(whatsappPhoneNumbers).where(eq(whatsappPhoneNumbers.tenantId, tenantId)).limit(1));
    return { provider, account, phone: phones[0] };
  }

  /**
   * El estado del webhook vive en Meta, no solo en nuestra BD. Si el panel se
   * configuró fuera de la app, el flag local queda desactualizado; consultar
   * subscribed_apps permite reflejar el estado real y curar el registro local.
   */
  private async refreshWebhookSubscription(
    tenantId: string,
    accounts: any[],
    phones: any[],
  ): Promise<Map<string, boolean | undefined>> {
    const token = process.env.META_SYSTEM_USER_TOKEN;
    const appId = process.env.META_APP_ID;
    if (!token || !appId || accounts.length === 0) return new Map();

    const version = process.env.META_GRAPH_VERSION ?? 'v27.0';
    const entries = await Promise.all(
      accounts.map(async (account: any): Promise<[string, boolean | undefined]> => {
        try {
          const response = await fetch(
            `https://graph.facebook.com/${version}/${encodeURIComponent(account.wabaId)}/subscribed_apps`,
            {
              headers: { Authorization: `Bearer ${token}` },
              signal: AbortSignal.timeout(8000),
            },
          );
          if (!response.ok) return [account.id, undefined];
          const body: any = await response.json();
          const subscribed = Array.isArray(body?.data)
            && body.data.some((row: any) =>
              row?.whatsapp_business_api_data?.id === appId && Boolean(row?.override_callback_uri));
          return [account.id, subscribed];
        } catch {
          return [account.id, undefined];
        }
      }),
    );

    const result = new Map(entries);
    const phoneIds = phones
      .filter((phone: any) => result.get(phone.accountId) === true && !phone.webhookSubscribed)
      .map((phone: any) => phone.id);
    if (phoneIds.length > 0) {
      await withTenant(tenantId, (tx) =>
        tx
          .update(whatsappPhoneNumbers)
          .set({ webhookSubscribed: true, updatedAt: new Date() })
          .where(inArray(whatsappPhoneNumbers.id, phoneIds)));
    }
    return result;
  }

  async whatsappStatus(tenantId: string) {
    const accounts = await withTenant(tenantId, (tx) => tx.select().from(whatsappAccounts).where(eq(whatsappAccounts.tenantId, tenantId)));
    const phones = await withTenant(tenantId, (tx) => tx.select().from(whatsappPhoneNumbers).where(eq(whatsappPhoneNumbers.tenantId, tenantId)));
    const webhookSubscriptions = await this.refreshWebhookSubscription(tenantId, accounts, phones);
    return {
      connected: accounts.some((a: any) => a.status === 'connected'),
      accounts: accounts.map((a: any) => ({
        id: a.id,
        wabaId: a.wabaId,
        name: a.name,
        status: a.status,
        qualityRating: a.qualityRating,
        messagingLimit: a.messagingLimit,
        throughput: a.throughput,
        createdAt: a.createdAt,
      })),
      phones: phones.map((p: any) => ({
        id: p.id,
        phoneNumberId: p.phoneNumberId,
        displayName: p.displayName,
        e164: p.e164,
        status: p.status,
        qualityRating: p.qualityRating,
        messagingLimit: p.messagingLimit,
        throughput: p.throughput,
        webhookSubscribed: webhookSubscriptions.get(p.accountId) ?? p.webhookSubscribed,
      })),
      config: {
        appId: process.env.META_APP_ID ?? null,
        configId: process.env.META_EMBEDDED_SIGNUP_CONFIG_ID ?? null,
        appIdConfigured: Boolean(process.env.META_APP_ID),
        appSecretConfigured: Boolean(process.env.META_APP_SECRET),
        verifyTokenConfigured: Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN),
      },
    };
  }

  async connectWhatsapp(tenantId: string, input: any) {
    if (!process.env.META_APP_ID || !process.env.META_SYSTEM_USER_TOKEN || !process.env.META_APP_SECRET) {
      throw new ServiceUnavailableException('La integración de Meta no está configurada en el servidor');
    }
    const version = process.env.META_GRAPH_VERSION ?? 'v27.0';
    // El SDK de Embedded Signup no hace redirect, pero las apps con Facebook
    // Login clásico registran internamente login_success.html. Probamos las
    // variantes hasta que Meta entregue el token; solo reintentamos cuando no
    // hubo token (un código nunca se gasta en un intercambio fallido).
    const redirectCandidates: Array<string | undefined> = [];
    if (input.redirectUri) redirectCandidates.push(input.redirectUri);
    redirectCandidates.push(undefined);
    redirectCandidates.push('https://www.facebook.com/connect/login_success.html');
    let tokenJson: any = {};
    for (const redirectUri of redirectCandidates) {
      const tokenResponse = await fetch(`https://graph.facebook.com/${version}/oauth/access_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: process.env.META_APP_ID,
          client_secret: process.env.META_APP_SECRET,
          code: input.code,
          grant_type: 'authorization_code',
          ...(redirectUri ? { redirect_uri: redirectUri } : {}),
        }),
      });
      tokenJson = await tokenResponse.json().catch(() => ({}));
      if (tokenJson.access_token) break;
    }
    if (!tokenJson.access_token) {
      throw new BadRequestException(tokenJson?.error?.message ?? 'No se pudo intercambiar el código de Embedded Signup');
    }

    // En coexistencia el postMessage no siempre trae phone_number_id y el
    // usuario suele pegar IDs de ejemplo. Descubrimos los reales desde el token:
    // es la única fuente de verdad y evita guardar datos inventados.
    let wabaId = input.wabaId as string | undefined;
    let phoneNumberId = input.phoneNumberId as string | undefined;
    let displayName = input.displayName as string | undefined;
    try {
      const businessToken = tokenJson.access_token as string;
      const discovered: Array<{ id: string; name?: string }> = [];
      const businesses: any = await fetch(
        `https://graph.facebook.com/${version}/me/businesses?fields=id,owned_whatsapp_business_accounts{id,name}&access_token=${encodeURIComponent(businessToken)}`,
        { signal: AbortSignal.timeout(10000) },
      ).then((response) => response.json());
      for (const business of businesses?.data ?? []) {
        for (const waba of business?.owned_whatsapp_business_accounts?.data ?? []) {
          if (waba?.id) discovered.push({ id: String(waba.id), name: waba.name });
        }
      }
      if (discovered.length === 0) {
        const appToken = `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`;
        const debug: any = await fetch(
          `https://graph.facebook.com/${version}/debug_token?input_token=${encodeURIComponent(businessToken)}`,
          { headers: { Authorization: `Bearer ${appToken}` }, signal: AbortSignal.timeout(10000) },
        ).then((response) => response.json());
        for (const scope of debug?.data?.granular_scopes ?? []) {
          if (!String(scope?.scope ?? '').startsWith('whatsapp_business_')) continue;
          for (const target of scope?.target_ids ?? []) discovered.push({ id: String(target) });
        }
      }
      const unique = Array.from(new Map(discovered.map((item) => [item.id, item])).values());
      const chosen = unique.find((item) => item.id === String(wabaId)) ?? unique[0];
      if (chosen) {
        wabaId = chosen.id;
        displayName = displayName || chosen.name;
        const phones: any = await fetch(
          `https://graph.facebook.com/${version}/${chosen.id}/phone_numbers?fields=id,verified_name&access_token=${encodeURIComponent(businessToken)}`,
          { signal: AbortSignal.timeout(10000) },
        ).then((response) => response.json());
        const ids = (phones?.data ?? []).map((phone: any) => String(phone.id));
        if (ids.length) {
          phoneNumberId = ids.includes(String(phoneNumberId)) ? String(phoneNumberId) : ids[0];
        }
      }
    } catch {
      // Si el descubrimiento falla, conservamos lo que vino del cliente.
    }
    if (!wabaId || !phoneNumberId) {
      throw new BadRequestException('Meta no devolvió WABA ID ni Phone Number ID; repite el Embedded Signup');
    }
    const encrypted = toStoredToken(secretBox().encrypt(tokenJson.access_token));
    return withTenant(tenantId, async (tx) => {
      const [existing] = await tx.select().from(whatsappAccounts).where(and(eq(whatsappAccounts.tenantId, tenantId), eq(whatsappAccounts.wabaId, wabaId))).limit(1);
      let accountId: string;
      if (existing) {
        await tx.update(whatsappAccounts).set({ ...encrypted, status: 'connected', name: displayName ?? existing.name, updatedAt: new Date() }).where(eq(whatsappAccounts.id, existing.id));
        accountId = existing.id;
      } else {
        const [created] = await tx
          .insert(whatsappAccounts)
          .values({ tenantId, wabaId, name: displayName, ...encrypted })
          .returning();
        accountId = created.id;
      }
      const [phone] = await tx
        .insert(whatsappPhoneNumbers)
        .values({ tenantId, accountId, phoneNumberId, displayName })
        .onConflictDoUpdate({ target: [whatsappPhoneNumbers.tenantId, whatsappPhoneNumbers.phoneNumberId], set: { displayName, updatedAt: new Date() } })
        .returning();
      return { ok: true, accountId, phoneNumberId: phone.phoneNumberId, note: 'Webhook debe suscribirse desde la app de Meta; el servidor no puede simularlo.' };
    });
  }

  /**
   * Importa el token configurado en el servidor (system user / token de largo
   * plazo) sin exponerlo al frontend. El flujo OAuth de Embedded Signup
   * sigue disponible para el alta interactiva.
   */
  async connectWhatsappFromEnv(tenantId: string, phoneNumberId?: string) {
    const {
      META_APP_ID,
      META_APP_SECRET,
      META_SYSTEM_USER_TOKEN,
      META_WEBHOOK_VERIFY_TOKEN,
      META_WABA_ID,
      META_GRAPH_VERSION,
    } = process.env;
    if (!META_APP_ID || !META_APP_SECRET || !META_SYSTEM_USER_TOKEN || !META_WEBHOOK_VERIFY_TOKEN || !META_WABA_ID) {
      throw new ServiceUnavailableException('Faltan variables de Meta en el servidor');
    }
    const version = META_GRAPH_VERSION ?? 'v27.0';
    const listResponse = await fetch(
      `https://graph.facebook.com/${version}/${META_WABA_ID}/phone_numbers?fields=id,verified_name,quality_rating,throughput`,
      { headers: { Authorization: `Bearer ${META_SYSTEM_USER_TOKEN}` } },
    );
    const listed: any = await listResponse.json().catch(() => ({}));
    if (!listResponse.ok || !Array.isArray(listed?.data) || !listed.data.length) {
      throw new BadRequestException(listed?.error?.message ?? 'No se pudieron listar los números del WABA');
    }
    const selected = phoneNumberId
      ? listed.data.find((phone: any) => String(phone.id) === String(phoneNumberId))
      : listed.data[0];
    if (!selected) throw new BadRequestException('El phoneNumberId no pertenece al WABA configurado');

    const provider = new MetaCloudProvider({
      accessToken: META_SYSTEM_USER_TOKEN,
      appSecret: META_APP_SECRET,
      verifyToken: META_WEBHOOK_VERIFY_TOKEN,
      apiVersion: version,
    });
    let info: any = {};
    try {
      info = await provider.getPhoneNumber(String(selected.id));
    } catch {
      info = { id: String(selected.id) };
    }
    const encrypted = toStoredToken(secretBox().encrypt(META_SYSTEM_USER_TOKEN));
    const throughput =
      (typeof info.throughput === 'object' ? info.throughput?.level : info.throughput) ??
      (typeof selected.throughput === 'object' ? selected.throughput?.level : selected.throughput) ??
      null;

    return withTenant(tenantId, async (tx) => {
      const [account] = await tx
        .insert(whatsappAccounts)
        .values({
          tenantId,
          wabaId: META_WABA_ID,
          name: String(info.verifiedName ?? selected.verified_name ?? 'WhatsApp Business'),
          ...encrypted,
          status: 'connected',
          qualityRating: info.qualityRating ?? selected.quality_rating ?? null,
          messagingLimit: info.messagingLimit ?? null,
          throughput: throughput ? String(throughput) : null,
        })
        .onConflictDoUpdate({
          target: [whatsappAccounts.tenantId, whatsappAccounts.wabaId],
          set: { ...encrypted, status: 'connected', updatedAt: new Date() },
        })
        .returning();
      const [phone] = await tx
        .insert(whatsappPhoneNumbers)
        .values({
          tenantId,
          accountId: account.id,
          phoneNumberId: String(selected.id),
          displayName: info.displayName ?? selected.verified_name ?? null,
          verifiedName: info.verifiedName ?? selected.verified_name ?? null,
          e164: info.e164 ?? null,
          countryCode: info.countryCode ?? null,
          status: info.status ?? 'active',
          qualityRating: info.qualityRating ?? selected.quality_rating ?? null,
          messagingLimit: info.messagingLimit ?? null,
          throughput: throughput ? String(throughput) : null,
        })
        .onConflictDoUpdate({
          target: [whatsappPhoneNumbers.tenantId, whatsappPhoneNumbers.phoneNumberId],
          set: { accountId: account.id, displayName: info.displayName ?? selected.verified_name ?? null, updatedAt: new Date() },
        })
        .returning();
      return {
        ok: true,
        wabaId: META_WABA_ID,
        phoneNumberId: phone.phoneNumberId,
        displayName: phone.displayName,
        e164: phone.e164,
        note: 'Token cifrado en base de datos. El webhook debe suscribirse desde la app de Meta; el servidor no simula la suscripción.',
      };
    });
  }

  async refreshPhoneStatus(tenantId: string, phoneNumberId: string) {
    const { provider } = await this.providerFor(tenantId);
    const info = await provider.getPhoneNumber(phoneNumberId);
    await withTenant(tenantId, async (tx) => {
      await tx
        .update(whatsappPhoneNumbers)
        .set({
          displayName: info.displayName,
          verifiedName: info.verifiedName,
          e164: info.e164,
          countryCode: info.countryCode,
          status: info.status,
          qualityRating: info.qualityRating,
          messagingLimit: info.messagingLimit,
          throughput: info.throughput,
          updatedAt: new Date(),
        })
        .where(and(eq(whatsappPhoneNumbers.tenantId, tenantId), eq(whatsappPhoneNumbers.phoneNumberId, phoneNumberId)));
      if (info.messagingLimit || info.qualityRating) {
        await tx.update(whatsappAccounts).set({ messagingLimit: info.messagingLimit, qualityRating: info.qualityRating, throughput: info.throughput }).where(eq(whatsappAccounts.tenantId, tenantId));
      }
    });
    return info;
  }

  async templates(tenantId: string) {
    const { provider, account } = await this.providerFor(tenantId);
    return provider.getTemplates(account.wabaId);
  }

  async testSend(tenantId: string, phoneNumberId: string, to: string, body: string) {
    const { provider, phone } = await this.providerFor(tenantId);
    const target = phone?.phoneNumberId ?? phoneNumberId;
    return provider.sendText({ phoneNumberId: target, to, body });
  }

  /**
   * Despachador real de campaña. Revalida consentimiento y ventana de 24 h
   * justo antes de cada envío; los cambios de estado del proveedor llegan
   * después por webhook y nunca se inventan localmente.
   */
  async dispatchCampaign(tenantId: string, campaignId: string, maxRecipients = 100) {
    const { provider, phone } = await this.providerFor(tenantId);
    if (!phone?.phoneNumberId) {
      throw new ServiceUnavailableException('El número de WhatsApp no está configurado');
    }

    const context = await withTenant(tenantId, async (tx) => {
      const [campaign] = await tx
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.id, campaignId), eq(campaigns.tenantId, tenantId)))
        .limit(1);
      if (!campaign) throw new NotFoundException('Campaña no encontrada');
      const limit = Math.min(Math.max(1, Number(maxRecipients) || 100), 500);
      const recipients = await tx
        .select()
        .from(campaignRecipients)
        .where(and(eq(campaignRecipients.campaignId, campaignId), eq(campaignRecipients.status, 'pending')))
        .orderBy(asc(campaignRecipients.createdAt))
        .limit(limit);
      return { campaign, recipients };
    });

    const { campaign, recipients } = context;
    const body = String((campaign.content as any)?.body ?? '').trim();
    const intervalMs = Math.ceil(60_000 / Math.max(1, Number(campaign.rateLimitPerMinute ?? 60)));
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const recipient of recipients) {
      const target = await withTenant(tenantId, async (tx) => {
        const [contact] = await tx
          .select()
          .from(contacts)
          .where(and(eq(contacts.id, recipient.contactId), eq(contacts.tenantId, tenantId)))
          .limit(1);
        const excluded = await tx
          .select({ id: exclusionLists.id })
          .from(exclusionLists)
          .where(and(eq(exclusionLists.tenantId, tenantId), eq(exclusionLists.contactId, recipient.contactId)))
          .limit(1);
        return { contact, excluded: excluded.length > 0 };
      });

      let reason: string | null = null;
      if (!target.contact || target.contact.consentStatus !== 'opted_in' || target.excluded || target.contact.archivedAt) {
        reason = 'Ya no es elegible (consentimiento, baja o archivo)';
      } else {
        const last = target.contact.lastInteractionAt ? new Date(target.contact.lastInteractionAt).getTime() : 0;
        const withinWindow = last > 0 && Date.now() - last <= 24 * 3600_000;
        if (!withinWindow && campaign.type !== 'template') {
          reason = 'Fuera de la ventana de 24 h y la campaña no usa plantilla aprobada';
        } else if (!withinWindow && !campaign.templateName) {
          reason = 'Fuera de la ventana de 24 h y no hay plantilla aprobada configurada';
        } else if (campaign.type === 'template' && !campaign.templateName) {
          reason = 'La campaña de plantilla no tiene una plantilla configurada';
        } else if (campaign.type !== 'template' && !body) {
          reason = 'La campaña de servicio no tiene mensaje configurado';
        }
      }

      if (reason) {
        await withTenant(tenantId, (tx) =>
          tx
            .update(campaignRecipients)
            .set({ status: 'skipped', lastError: reason, updatedAt: new Date() })
            .where(eq(campaignRecipients.id, recipient.id)),
        );
        skipped++;
        continue;
      }

      try {
        const to = target.contact!.phoneE164.replace(/^\+/, '');
        const mediaId = (campaign.content as any)?.mediaId;
        let result;
        if (mediaId) {
          const mediaRows = await withTenant(tenantId, (tx) =>
            tx.select().from(mediaFiles).where(and(eq(mediaFiles.id, mediaId), eq(mediaFiles.tenantId, tenantId))).limit(1),
          );
          const file = mediaRows[0];
          if (!file) throw new Error('Archivo multimedia no encontrado');
          let providerMediaId = file.providerMediaId;
          if (!providerMediaId) {
            const buffer = await readFile(path.join(this.storageRoot(), file.storageKey));
            const uploaded = await provider.uploadMedia({ phoneNumberId: phone.phoneNumberId, file: buffer, mimeType: file.mimeType, filename: file.filename });
            providerMediaId = uploaded.id;
            await withTenant(tenantId, (tx) => tx.update(mediaFiles).set({ providerMediaId }).where(eq(mediaFiles.id, file.id)));
          }
          const kind = file.kind === 'image' ? 'image' : file.kind === 'video' ? 'video' : file.kind === 'audio' ? 'audio' : 'document';
          result = await provider.sendMedia({ phoneNumberId: phone.phoneNumberId, to, kind, media: { mediaId: providerMediaId, caption: body || undefined, filename: file.filename } });
        } else if (campaign.type === 'template') {
          result = await provider.sendTemplate({ phoneNumberId: phone.phoneNumberId, to, templateName: campaign.templateName! });
        } else {
          result = await provider.sendText({ phoneNumberId: phone.phoneNumberId, to, body });
        }

        await withTenant(tenantId, async (tx) => {
          const sentAt = new Date(result.acceptedAt);
          await tx
            .update(campaignRecipients)
            .set({
              status: 'sent',
              messageWamid: result.providerMessageId,
              sentAt,
              attempts: sql`${campaignRecipients.attempts} + 1`,
              lastError: null,
              updatedAt: new Date(),
            })
            .where(eq(campaignRecipients.id, recipient.id));
          await tx.insert(messages).values({
            tenantId,
            contactId: recipient.contactId,
            campaignId,
            wamid: result.providerMessageId,
            direction: 'outbound',
            type: campaign.type === 'template' ? 'template' : 'text',
            body: campaign.type === 'template' ? campaign.templateName : body,
            status: 'accepted',
            sentAt,
          });
          await tx.insert(campaignEvents).values({
            tenantId,
            campaignId,
            recipientId: recipient.id,
            eventType: 'accepted',
            payload: { providerMessageId: result.providerMessageId, pacingStatus: result.pacingStatus ?? null },
          });
        });
        sent++;
      } catch (error) {
        const err = error as { message?: string; statusCode?: number; details?: unknown };
        const retryable = isRetryableProviderError(error);
        const code = Number((err.details as { code?: number | string } | undefined)?.code ?? err.statusCode ?? 0);
        const detail = retryable ? retryMarker(code, err.message ?? 'Error de Meta') : (err.message ?? 'Error desconocido');
        await withTenant(tenantId, (tx) =>
          tx
            .update(campaignRecipients)
            .set({
              status: 'failed',
              lastError: detail,
              attempts: sql`${campaignRecipients.attempts} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(campaignRecipients.id, recipient.id)),
        );
        failed++;
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    const [remainingRow] = await withTenant(tenantId, (tx) =>
      tx
        .select({ value: count() })
        .from(campaignRecipients)
        .where(and(eq(campaignRecipients.campaignId, campaignId), eq(campaignRecipients.status, 'pending'))),
    );
    return { sent, failed, skipped, remaining: Number(remainingRow?.value ?? 0) };
  }

  /** Observabilidad del worker: estado de los trabajos del tenant. */
  async listJobs(tenantId: string) {
    return withTenant(tenantId, (tx) =>
      tx
        .select({
          id: jobs.id,
          type: jobs.type,
          status: jobs.status,
          attempts: jobs.attempts,
          runAt: jobs.runAt,
          lockedAt: jobs.lockedAt,
          lastError: jobs.lastError,
          payload: jobs.payload,
          createdAt: jobs.createdAt,
        })
        .from(jobs)
        .where(eq(jobs.tenantId, tenantId))
        .orderBy(desc(jobs.createdAt))
        .limit(50),
    );
  }

  /* ----------------------------- Archivos --------------------------- */

  private storageRoot() {
    return process.env.STORAGE_LOCAL_DIR ?? './.data/uploads';
  }

  async uploadMedia(tenantId: string, file: UploadedFile, actorId?: string, kindOverride?: string) {
    if (!file) throw new BadRequestException('Archivo requerido');
    if (file.size > STORAGE_MAX_BYTES) throw new BadRequestException(`El archivo supera el límite de almacenamiento de ${STORAGE_MAX_LABEL}`);
    const declaredKind = kindOverride ?? this.inferKind(file.mimetype);
    const limits = WHATSAPP_MEDIA_LIMITS[declaredKind as keyof typeof WHATSAPP_MEDIA_LIMITS];
    if (!limits) throw new BadRequestException('Formato de archivo no soportado');
    if (!(limits.mime as readonly string[]).includes(file.mimetype)) {
      throw new BadRequestException(`MIME ${file.mimetype} no válido para ${declaredKind}`);
    }
    const dir = path.join(this.storageRoot(), tenantId);
    await mkdir(dir, { recursive: true });
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    await writeFile(path.join(dir, safeName), file.buffer);
    const storageKey = path.join(tenantId, safeName).replace(/\\/g, '/');
    return withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .insert(mediaFiles)
        .values({
          tenantId,
          filename: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          kind: declaredKind,
          storageKey,
          uploadedBy: actorId,
        })
        .returning();
      return {
        ...row,
        whatsappMaxBytes: limits.maxBytes,
        whatsappCompatible: file.size <= limits.maxBytes,
        note:
          file.size > limits.maxBytes
            ? `Almacenado, pero WhatsApp admite máximo ${Math.round(limits.maxBytes / 1024 / 1024)} MB para ${declaredKind}`
            : null,
      };
    });
  }

  private inferKind(mime: string): string {
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    return 'document';
  }

  async listMedia(tenantId: string) {
    return withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(eq(mediaFiles.tenantId, tenantId)).orderBy(desc(mediaFiles.createdAt)).limit(200));
  }

  async downloadMedia(tenantId: string, id: string) {
    const rows = await withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, id))).limit(1));
    const file = rows[0];
    if (!file) throw new NotFoundException('Archivo no encontrado');
    const buffer = await readFile(path.join(this.storageRoot(), file.storageKey));
    return { buffer, filename: file.filename, mimeType: file.mimeType };
  }

  async deleteMedia(tenantId: string, id: string) {
    const rows = await withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, id))).limit(1));
    const file = rows[0];
    if (!file) throw new NotFoundException('Archivo no encontrado');
    await unlink(path.join(this.storageRoot(), file.storageKey)).catch(() => undefined);
    await withTenant(tenantId, (tx) => tx.delete(mediaFiles).where(eq(mediaFiles.id, id)));
    return { ok: true };
  }

  /* --------------------------- Suscripción -------------------------- */

  async billing(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const [subscription] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId)).limit(1);
      const allPlans = await withPlatform((ptx) => ptx.select().from(plans).where(eq(plans.isActive, true)));
      const plan = allPlans.find((p: any) => p.key === subscription?.planKey) ?? allPlans[0];
      const [contactCount] = await tx.select({ value: count() }).from(contacts).where(eq(contacts.tenantId, tenantId));
      const [campaignCount] = await tx.select({ value: count() }).from(campaigns).where(eq(campaigns.tenantId, tenantId));
      const [mediaCount] = await tx.select({ value: sql<string>`coalesce(sum(${mediaFiles.sizeBytes}),0)` }).from(mediaFiles).where(eq(mediaFiles.tenantId, tenantId));
      const [userCount] = await tx.select({ value: count() }).from(tenantMemberships).where(eq(tenantMemberships.tenantId, tenantId));
      const limits = (plan?.limits ?? {}) as Record<string, number | null>;
      const usage = {
        users: Number(userCount?.value ?? 0),
        contacts: Number(contactCount?.value ?? 0),
        campaigns: Number(campaignCount?.value ?? 0),
        storageBytes: Number(mediaCount?.value ?? 0),
      };
      return {
        subscription: subscription ?? { planKey: 'starter', status: 'trialing' },
        plan: plan ? { key: plan.key, name: plan.name, limits: plan.limits, features: plan.features, currency: plan.currency, priceAmount: plan.priceAmount } : null,
        availablePlans: allPlans.map((p: any) => ({ key: p.key, name: p.name, features: p.features, currency: p.currency })),
        usage,
        limits,
      };
    });
  }

  async changePlan(tenantId: string, planKey: string) {
    const valid = await withPlatform((tx) => tx.select().from(plans).where(eq(plans.key, planKey)).limit(1));
    if (!valid.length) throw new NotFoundException('Plan no encontrado');
    return withTenant(tenantId, async (tx) => {
      const [updated] = await tx.update(subscriptions).set({ planKey, updatedAt: new Date() }).where(eq(subscriptions.tenantId, tenantId)).returning();
      if (!updated) {
        await tx.insert(subscriptions).values({ tenantId, planKey, status: 'active' });
      }
      return { ok: true, planKey };
    });
  }

  /* ------------------------ Administración SaaS --------------------- */

  async platformTenants() {
    return withPlatform(async (tx) => {
      const rows = await tx.select().from(tenants).orderBy(desc(tenants.createdAt)).limit(500);
      const result = [];
      for (const row of rows) {
        const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, row.id)).limit(1);
        const [contactsCount] = await tx.select({ value: count() }).from(contacts).where(eq(contacts.tenantId, row.id));
        const [payments] = await tx.select({ value: sql<string>`coalesce(sum(${paymentIntents.amount}),0)` }).from(paymentIntents).where(and(eq(paymentIntents.tenantId, row.id), eq(paymentIntents.status, 'paid')));
        result.push({ ...row, plan: sub?.planKey ?? 'starter', subscriptionStatus: sub?.status ?? 'none', contacts: Number(contactsCount?.value ?? 0), revenue: Number(payments?.value ?? 0) });
      }
      return result;
    });
  }

  async platformMetrics() {
    return withPlatform(async (tx) => {
      const allTenants = await tx.select().from(tenants);
      const allSubs = await tx.select().from(subscriptions);
      const allPayments = await tx.select().from(paymentIntents).where(eq(paymentIntents.status, 'paid'));
      const allPlans = await tx.select().from(plans);
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const active = allTenants.filter((t: any) => t.status === 'active').length;
      const suspended = allTenants.filter((t: any) => t.status === 'suspended').length;
      const newThisMonth = allTenants.filter((t: any) => new Date(t.createdAt) >= monthStart).length;

      const revenueTotal = allPayments.reduce((s: number, p: any) => s + Number(p.amount), 0);
      const revenueThisMonth = allPayments.filter((p: any) => new Date(p.paidAt ?? p.createdAt) >= monthStart).reduce((s: number, p: any) => s + Number(p.amount), 0);

      // Ingresos por mes (últimos 6 meses)
      const revenueByMonth: { month: string; amount: number }[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const amount = allPayments
          .filter((p: any) => {
            const paid = new Date(p.paidAt ?? p.createdAt);
            return paid >= d && paid < next;
          })
          .reduce((s: number, p: any) => s + Number(p.amount), 0);
        revenueByMonth.push({ month: d.toLocaleString('es', { month: 'short' }), amount });
      }

      const planDistribution: Record<string, number> = {};
      for (const sub of allSubs) {
        const key = sub.planKey ?? 'starter';
        planDistribution[key] = (planDistribution[key] ?? 0) + 1;
      }

      const mrr = allSubs
        .filter((s: any) => s.status === 'active' || s.status === 'trialing')
        .reduce((sum: number, s: any) => {
          const plan = allPlans.find((p: any) => p.key === s.planKey);
          return sum + Number(plan?.priceAmount ?? 0);
        }, 0);

      return {
        tenants: { total: allTenants.length, active, suspended, newThisMonth },
        revenue: { total: revenueTotal, thisMonth: revenueThisMonth, mrr, byMonth: revenueByMonth },
        planDistribution,
        subscriptions: { total: allSubs.length, active: allSubs.filter((s: any) => s.status === 'active').length, trialing: allSubs.filter((s: any) => s.status === 'trialing').length, expired: allSubs.filter((s: any) => s.status === 'expired').length },
      };
    });
  }

  async setTenantStatus(tenantId: string, status: string) {
    if (!['active', 'suspended'].includes(status)) throw new BadRequestException('Estado no válido');
    return withPlatform(async (tx) => {
      const [updated] = await tx.update(tenants).set({ status, updatedAt: new Date() }).where(eq(tenants.id, tenantId)).returning();
      if (!updated) throw new NotFoundException('Empresa no encontrada');
      await tx.insert(auditLogs).values({ tenantId, action: `tenant.${status}`, entity: 'tenants', entityId: tenantId });
      return updated;
    });
  }

  async setTenantPaymentProvider(tenantId: string, provider: string) {
    const allowed = ['manual', 'qr_simple', 'paypal', 'binance', 'card'];
    if (!allowed.includes(provider)) throw new BadRequestException('Proveedor no válido');
    return withPlatform(async (tx) => {
      const [existing] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!existing) throw new NotFoundException('Empresa no encontrada');
      const settings = { ...(existing.settings ?? {}), paymentProvider: provider };
      const [updated] = await tx.update(tenants).set({ settings, updatedAt: new Date() }).where(eq(tenants.id, tenantId)).returning();
      await tx.insert(auditLogs).values({ tenantId, action: 'tenant.payment_provider', entity: 'tenants', entityId: tenantId, metadata: { provider } });
      return updated;
    });
  }

  async usage(tenantId: string) {
    return withTenant(tenantId, (tx) => tx.select().from(usageRecords).where(eq(usageRecords.tenantId, tenantId)).orderBy(desc(usageRecords.periodStart)).limit(50));
  }
}
