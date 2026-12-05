import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  campaignEvents,
  campaignRecipients,
  campaigns,
  contacts,
  exclusionLists,
  jobs,
  mediaFiles,
  messages,
  segments,
  whatsappBulkRecipients,
  whatsappBulkSends,
  withTenant,
} from '@sr/database';
import { clampRateLimit, evaluateEligibility, type ContactForEligibility, type SegmentConditions } from '@sr/shared';
import { isRetryableProviderError, retryMarker } from '../jobs/job-utils';
import { WorkspaceService } from '../core/workspace.service';
import { IntegrationsService } from '../integrations/integrations.service';

type GenerateInput = { prompt: string; name?: string; segmentId?: string; templateName?: string };
type CreateInput = {
  name: string; prompt?: string; segmentId?: string; templateName?: string; messageBody?: string; mediaId?: string;
  contactIds?: string[]; audienceFilter?: Record<string, unknown>; rateLimitPerMinute?: number; scheduledAt?: string; confirm?: boolean;
};

function cleanText(v: unknown, max = 2000) {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().replace(/\s+/g, ' ');
  return t ? t.slice(0, max) : undefined;
}

@Injectable()
export class WhatsappBulkService {
  private readonly logger = new Logger(WhatsappBulkService.name);
  constructor(private readonly workspace: WorkspaceService, private readonly integrations: IntegrationsService) {}

  private async generateCopy(tenantId: string, input: GenerateInput) {
    const prompt = cleanText(input.prompt, 2000) ?? '';
    const fallback = {
      name: cleanText(input.name, 120) ?? `Envío masivo ${new Date().toLocaleDateString('es-BO')}`,
      messageBody: prompt.slice(0, 300),
      templateName: cleanText(input.templateName, 120),
      generatedByAi: false,
    };
    try {
      const { apiKey, model } = await this.integrations.getOpenAiCredentials(tenantId);
      if (!apiKey) return fallback;
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Genera borrador para envío masivo WhatsApp Business. Responde SOLO JSON: {"name":"...","messageBody":"...","templateName":"opcional"}. No inventes promociones falsas ni uses urgencia engañosa. Respeta opt-in y claridad.' },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`OpenAI ${res.status}`);
      const json: any = await res.json();
      const parsed = JSON.parse(String(json?.choices?.[0]?.message?.content ?? '{}'));
      return {
        name: cleanText(parsed.name, 120) ?? fallback.name,
        messageBody: cleanText(parsed.messageBody, 1000) ?? fallback.messageBody,
        templateName: cleanText(parsed.templateName, 120) ?? fallback.templateName,
        generatedByAi: true,
      };
    } catch (error) {
      this.logger.warn(`Bulk AI fallback: ${(error as Error).message}`);
      return fallback;
    }
  }

  async generate(tenantId: string, input: GenerateInput) {
    if (!cleanText(input.prompt, 4000)) throw new BadRequestException('prompt es requerido');
    return this.generateCopy(tenantId, input);
  }

  private async resolveAudience(tx: any, tenantId: string, input: CreateInput) {
    if (input.contactIds?.length) {
      const rows = await tx.select().from(contacts).where(and(eq(contacts.tenantId, tenantId), inArray(contacts.id, input.contactIds), isNull(contacts.archivedAt)));
      return rows;
    }
    const filter = input.audienceFilter ?? {};
    const conditions: SegmentConditions = input.segmentId
      ? ((await tx.select().from(segments).where(and(eq(segments.id, input.segmentId), eq(segments.tenantId, tenantId))).limit(1))[0]?.conditions as SegmentConditions) ?? {}
      : {
          classifications: Array.isArray((filter as any).classifications) ? (filter as any).classifications : undefined,
          tags: Array.isArray((filter as any).tags) ? (filter as any).tags : undefined,
          consentRequired: true,
        };
    // reuse simplified eligibility: opted_in, not archived, not excluded
    const [all, excludedRows] = await Promise.all([
      tx.select().from(contacts).where(and(eq(contacts.tenantId, tenantId), isNull(contacts.archivedAt))).limit(10000),
      tx.select({ contactId: exclusionLists.contactId }).from(exclusionLists).where(eq(exclusionLists.tenantId, tenantId)),
    ]);
    const excludedIds = new Set(excludedRows.map((r: any) => r.contactId));
    return all.filter((row: any) => {
      const candidate: ContactForEligibility = {
        id: row.id, consentStatus: row.consentStatus, archived: false, classification: row.classification,
        tagNames: [], productInterest: row.productInterest, campaignOrigin: row.campaignOrigin,
        lastInteractionAt: row.lastInteractionAt, hasPurchase: false, excluded: excludedIds.has(row.id),
      };
      return evaluateEligibility(candidate, conditions).eligible;
    });
  }

  async create(tenantId: string, actorId: string, input: CreateInput) {
    const name = cleanText(input.name, 120);
    if (!name) throw new BadRequestException('name es requerido');
    const templateName = cleanText(input.templateName, 120);
    const messageBody = cleanText(input.messageBody, 4096);
    if (!templateName && !messageBody) throw new BadRequestException('Debes indicar templateName aprobado o messageBody para ventana de 24h');
    if (!input.confirm) throw new BadRequestException('Debes confirmar el envío masivo explícitamente (confirm=true).');

    return withTenant(tenantId, async (tx) => {
      const audience = await this.resolveAudience(tx, tenantId, input);
      if (!audience.length) throw new BadRequestException('No hay destinatarios elegibles con consentimiento/segmentación válida');

      const [bulk] = await tx.insert(whatsappBulkSends).values({
        tenantId, name, status: input.scheduledAt ? 'scheduled' : 'queued', prompt: cleanText(input.prompt, 4000),
        generatedByAi: Boolean(input.prompt), segmentId: input.segmentId ?? null, templateName: templateName ?? null,
        messageBody: messageBody ?? null, mediaId: input.mediaId ?? null, audienceFilter: input.audienceFilter ?? null,
        rateLimitPerMinute: clampRateLimit(input.rateLimitPerMinute), totalRecipients: audience.length,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null, startedAt: input.scheduledAt ? null : new Date(), createdBy: actorId,
        metadata: { safety: { requiresOptIn: true, respects24hWindow: true, templateRequiredOutsideWindow: true } },
      }).returning();

      for (let i = 0; i < audience.length; i += 500) {
        await tx.insert(whatsappBulkRecipients).values(audience.slice(i, i + 500).map((c: any) => ({ tenantId, bulkSendId: bulk.id, contactId: c.id, status: 'pending' }))).onConflictDoNothing();
      }

      await tx.insert(jobs).values({
        tenantId, type: 'whatsapp.bulk.dispatch', status: 'pending', attempts: 0,
        payload: { bulkSendId: bulk.id, maxRecipients: 100 },
        runAt: bulk.scheduledAt ?? new Date(),
      });
      return this.get(tenantId, bulk.id);
    });
  }

  async list(tenantId: string) {
    return withTenant(tenantId, (tx) => tx.select().from(whatsappBulkSends).where(eq(whatsappBulkSends.tenantId, tenantId)).orderBy(desc(whatsappBulkSends.createdAt)).limit(100));
  }

  async get(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [row] = await tx.select().from(whatsappBulkSends).where(and(eq(whatsappBulkSends.tenantId, tenantId), eq(whatsappBulkSends.id, id))).limit(1);
      if (!row) throw new NotFoundException('Envío masivo no encontrado');
      const [stats] = await tx.select({
        total: count(), sent: sql<number>`count(*) filter (where ${whatsappBulkRecipients.status} = 'sent')`,
        failed: sql<number>`count(*) filter (where ${whatsappBulkRecipients.status} = 'failed')`,
        skipped: sql<number>`count(*) filter (where ${whatsappBulkRecipients.status} = 'skipped')`,
        pending: sql<number>`count(*) filter (where ${whatsappBulkRecipients.status} = 'pending')`,
      }).from(whatsappBulkRecipients).where(eq(whatsappBulkRecipients.bulkSendId, id));
      return { ...row, stats: stats ?? {} };
    });
  }

  async dispatch(tenantId: string, bulkSendId: string, maxRecipients = 100) {
    const bulk = await this.get(tenantId, bulkSendId);
    if (bulk.status === 'completed' || bulk.status === 'cancelled') return { sent: 0, failed: 0, skipped: 0, remaining: 0 };
    const { provider, phone } = await this.workspace.providerFor(tenantId);
    if (!phone?.phoneNumberId) throw new ServiceUnavailableException('No hay una cuenta de WhatsApp conectada');

    const recipients = await withTenant(tenantId, (tx) => tx.select().from(whatsappBulkRecipients)
      .where(and(eq(whatsappBulkRecipients.bulkSendId, bulkSendId), eq(whatsappBulkRecipients.status, 'pending')))
      .orderBy(asc(whatsappBulkRecipients.createdAt)).limit(Math.min(500, Math.max(1, maxRecipients))));

    const intervalMs = Math.ceil(60_000 / Math.max(1, Number(bulk.rateLimitPerMinute ?? 60)));
    let sent = 0, failed = 0, skipped = 0;

    for (const recipient of recipients) {
      const target = await withTenant(tenantId, async (tx) => {
        const [contact] = await tx.select().from(contacts).where(and(eq(contacts.id, recipient.contactId), eq(contacts.tenantId, tenantId))).limit(1);
        const excluded = await tx.select({ id: exclusionLists.id }).from(exclusionLists).where(and(eq(exclusionLists.tenantId, tenantId), eq(exclusionLists.contactId, recipient.contactId))).limit(1);
        return { contact, excluded: excluded.length > 0 };
      });

      let reason: string | null = null;
      if (!target.contact || target.contact.consentStatus !== 'opted_in' || target.excluded || target.contact.archivedAt) reason = 'No elegible: consentimiento/baja/archivo';
      else {
        const last = target.contact.lastInteractionAt ? new Date(target.contact.lastInteractionAt).getTime() : 0;
        const withinWindow = last > 0 && Date.now() - last <= 24 * 3600_000;
        if (!withinWindow && !bulk.templateName) reason = 'Fuera de ventana 24h y no hay plantilla aprobada';
        if (withinWindow && !bulk.templateName && !bulk.messageBody) reason = 'No hay contenido para enviar';
      }
      if (reason) {
        await withTenant(tenantId, (tx) => tx.update(whatsappBulkRecipients).set({ status: 'skipped', lastError: reason, updatedAt: new Date() }).where(eq(whatsappBulkRecipients.id, recipient.id)));
        skipped++; continue;
      }

      try {
        const to = target.contact!.phoneE164.replace(/^\+/, '');
        const result = bulk.templateName
          ? await provider.sendTemplate({ phoneNumberId: phone.phoneNumberId, to, templateName: bulk.templateName })
          : await provider.sendText({ phoneNumberId: phone.phoneNumberId, to, body: String(bulk.messageBody ?? '') });
        await withTenant(tenantId, async (tx) => {
          const sentAt = new Date(result.acceptedAt);
          await tx.update(whatsappBulkRecipients).set({ status: 'sent', messageWamid: result.providerMessageId, sentAt, attempts: sql`${whatsappBulkRecipients.attempts}+1`, lastError: null, updatedAt: new Date() }).where(eq(whatsappBulkRecipients.id, recipient.id));
          await tx.insert(messages).values({ tenantId, contactId: recipient.contactId, wamid: result.providerMessageId, direction: 'outbound', type: bulk.templateName ? 'template' : 'text', body: bulk.templateName ?? bulk.messageBody, status: 'accepted', sentAt });
        });
        sent++;
      } catch (error) {
        const err = error as any;
        const retryable = isRetryableProviderError(error);
        const detail = retryable ? retryMarker(Number(err.statusCode ?? 0), err.message ?? 'Error Meta') : (err.message ?? 'Error desconocido');
        await withTenant(tenantId, (tx) => tx.update(whatsappBulkRecipients).set({ status: 'failed', lastError: detail, attempts: sql`${whatsappBulkRecipients.attempts}+1`, updatedAt: new Date() }).where(eq(whatsappBulkRecipients.id, recipient.id)));
        failed++;
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }

    const remaining = await withTenant(tenantId, async (tx) => {
      const [row] = await tx.select({ value: count() }).from(whatsappBulkRecipients).where(and(eq(whatsappBulkRecipients.bulkSendId, bulkSendId), eq(whatsappBulkRecipients.status, 'pending')));
      const rem = Number(row?.value ?? 0);
      await tx.update(whatsappBulkSends).set({
        sentCount: sql`${whatsappBulkSends.sentCount} + ${sent}`,
        failedCount: sql`${whatsappBulkSends.failedCount} + ${failed}`,
        skippedCount: sql`${whatsappBulkSends.skippedCount} + ${skipped}`,
        status: rem > 0 ? 'running' : 'completed',
        completedAt: rem > 0 ? null : new Date(),
        updatedAt: new Date(),
      }).where(eq(whatsappBulkSends.id, bulkSendId));
      return rem;
    });
    return { sent, failed, skipped, remaining };
  }
}