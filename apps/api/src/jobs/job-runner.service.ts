import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { withPlatform, withTenant } from '@sr/database';
import { CrmService } from '../core/crm.service';
import { WorkspaceService } from '../core/workspace.service';
import { AiAgentService } from '../ai-agent/ai-agent.service';
import { computeBackoffMs, isRetryableProviderError, retryMarker } from './job-utils';

type ClaimedJob = {
  id: string;
  tenantId: string;
  type: string;
  payload: Record<string, any>;
  attempts: number;
};

/**
 * Worker basado en la tabla `jobs` (no requiere Redis).
 * Reclama trabajos de forma atÃ³mica, reutiliza el despachador real de
 * WorkspaceService y reprograma con backoff los errores de tasa de Meta.
 * Nunca reenvÃ­a un mensaje ya aceptado: los destinatarios y los WAMID
 * permanecen protegidos por unicidad en base de datos.
 */
@Injectable()
export class JobRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobRunnerService.name);
  private timer?: ReturnType<typeof setInterval>;
  private locked = false;
  private readonly enabled = (process.env.QUEUE_ENABLED ?? 'true').toLowerCase() === 'true';
  private readonly pollMs = Math.max(1000, Number(process.env.JOB_POLL_MS ?? 5000));
  private readonly maxAttempts = Math.max(1, Number(process.env.JOB_MAX_ATTEMPTS ?? 5));

  constructor(
    private readonly crm: CrmService,
    private readonly workspace: WorkspaceService,
    private readonly aiAgent: AiAgentService,
  ) {}

  onModuleInit() {
    if (!this.enabled) {
      this.logger.warn('QUEUE_ENABLED=false: worker de campaÃ±as desactivado');
      return;
    }
    this.logger.log(`Worker de campaÃ±as activo (cada ${this.pollMs} ms, mÃ¡x. ${this.maxAttempts} intentos)`);
    this.timer = setInterval(() => void this.tick(), this.pollMs);
    this.timer.unref?.();
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.locked) return;
    this.locked = true;
    try {
      const claimed = await this.claim(10);
      for (const job of claimed) await this.process(job);
    } catch (error) {
      this.logger.error(`Error en ciclo del worker: ${(error as Error).message}`);
    } finally {
      this.locked = false;
    }
  }

  /** Una sola sentencia evita que dos instancias reclamen el mismo trabajo. */
  private async claim(limit: number): Promise<ClaimedJob[]> {
    const result: any = await withPlatform((tx) =>
      tx.execute(sql`
        UPDATE jobs
        SET status = 'running', locked_at = now(), updated_at = now()
        WHERE id IN (
          SELECT id FROM jobs
          WHERE status = 'pending' AND run_at <= now()
          ORDER BY run_at ASC
          LIMIT ${limit}
        )
        RETURNING id, tenant_id, type, payload, attempts
      `),
    );
    const rows = Array.isArray(result) ? result : result?.rows ?? [];
    return rows.map((row: any) => ({
      id: String(row.id),
      tenantId: String(row.tenant_id ?? row.tenantId),
      type: String(row.type),
      payload: (row.payload ?? {}) as Record<string, any>,
      attempts: Number(row.attempts ?? 0),
    }));
  }

  private async process(job: ClaimedJob): Promise<void> {
    try {
      if (job.type === 'campaign.scheduled') {
        const campaignId = String(job.payload.campaignId ?? '');
        if (!campaignId) return void (await this.failTerminal(job, 'El trabajo no indica campaignId'));
        await this.crm.prepareRecipients(job.tenantId, campaignId);
        await this.finish(job.id);
        return;
      }

      if (job.type === 'campaign.dispatch') {
        const campaignId = String(job.payload.campaignId ?? '');
        if (!campaignId) return void (await this.failTerminal(job, 'El trabajo no indica campaignId'));
        const result = await this.workspace.dispatchCampaign(job.tenantId, campaignId, Number(job.payload.maxRecipients ?? 100));
        if (Number(result.remaining ?? 0) > 0) await this.reschedule(job, `Quedan ${result.remaining} destinatarios pendientes`);
        else await this.finish(job.id);
        return;
      }

      if (job.type === 'whatsapp.bulk.dispatch') {
        // Modo local: despacho de WhatsApp desactivado hasta tener internet/credenciales de Meta
        this.logger.log(`Trabajo whatsapp.bulk.dispatch omitido en modo local (job ${job.id})`);
        await this.finish(job.id);
        return;
      }

      if (job.type === 'ai.agent.reply') {
        const contactId = String(job.payload.contactId ?? '');
        const conversationId = String(job.payload.conversationId ?? '');
        const phoneNumberId = String(job.payload.phoneNumberId ?? '');
        const incomingText = String(job.payload.incomingText ?? '');
        if (!contactId || !conversationId) return void (await this.failTerminal(job, 'Trabajo ai.agent.reply incompleto'));

        const rowRes: any = await withTenant(job.tenantId, (tx) => tx.execute(sql`
          SELECT id, phone_e164, name, classification, consent_status FROM contacts WHERE id = ${contactId}::uuid AND tenant_id = ${job.tenantId}::uuid LIMIT 1
        `));
        const contactRow = (Array.isArray(rowRes) ? rowRes : rowRes?.rows ?? [])[0];
        if (!contactRow) return void (await this.failTerminal(job, 'Contacto no encontrado para ai.agent.reply'));

        const contact = {
          id: String(contactRow.id),
          phoneE164: String(contactRow.phone_e164),
          name: contactRow.name,
          classification: contactRow.classification,
          consentStatus: contactRow.consent_status,
        };
        const decision = await this.aiAgent.buildDecision({ tenantId: job.tenantId, contact, conversationId, incomingText, phoneNumberId });
        if (!decision) { await this.finish(job.id); return; }

        if (decision.markOptOut) {
          await withTenant(job.tenantId, (tx) => tx.execute(sql`UPDATE contacts SET consent_status='opted_out', updated_at=now() WHERE id=${contactId}::uuid AND tenant_id=${job.tenantId}::uuid`));
        }
        if (decision.handoff) {
          await withTenant(job.tenantId, (tx) => tx.execute(sql`
            INSERT INTO tasks (tenant_id, contact_id, title, status) VALUES (${job.tenantId}::uuid, ${contactId}::uuid, 'Cliente solicitó atención humana (Agente IA)', 'pending')
          `));
        }

        if (decision.reply || (decision.actions?.length ?? 0) > 0) {
          const { provider, phone } = await this.workspace.providerFor(job.tenantId);
          const targetPhone = phone?.phoneNumberId ?? phoneNumberId;
          const to = contact.phoneE164.replace(/^\+/, '');
          const sendAndStore = async (kind: 'text' | 'image' | 'video' | 'audio' | 'document', bodyText?: string, mediaId?: string, caption?: string, filename?: string) => {
            let result: any;
            if (kind === 'text') {
              result = await provider.sendText({ phoneNumberId: targetPhone, to, body: bodyText ?? '' });
            } else {
              const { media, buffer } = await this.aiAgent.getMediaForSend(job.tenantId, mediaId!);
              const uploaded = await provider.uploadMedia({ phoneNumberId: targetPhone, file: buffer, mimeType: media.mimeType, filename: media.filename });
              result = await provider.sendMedia({ phoneNumberId: targetPhone, to, kind, media: { mediaId: uploaded.id, caption: caption ?? bodyText, filename: filename ?? media.filename } });
            }
            await withTenant(job.tenantId, (tx) => tx.execute(sql`
              INSERT INTO messages (tenant_id, conversation_id, contact_id, wamid, direction, type, body, status, sent_at)
              VALUES (${job.tenantId}::uuid, ${conversationId}::uuid, ${contactId}::uuid, ${result.providerMessageId}, 'outbound', ${kind}, ${bodyText ?? caption ?? null}, 'accepted', ${new Date(result.acceptedAt).toISOString()}::timestamptz)
            `));
          };
          if (decision.reply) await sendAndStore('text', decision.reply);
          for (const action of decision.actions ?? []) {
            if (action.type === 'text') { if (action.text) await sendAndStore('text', action.text); }
            else if (action.mediaId) await sendAndStore(action.type, action.caption, action.mediaId, action.caption, action.filename);
          }
        }

        await this.finish(job.id);
        return;
      }

      await this.failTerminal(job, `Tipo de trabajo desconocido: ${job.type}`);
    } catch (error) {
      const message = (error as Error).message;
      if (isRetryableProviderError(error)) {
        const campaignId = String(job.payload.campaignId ?? '');
        if (campaignId) await this.resetRetryableRecipients(job.tenantId, campaignId);
        await this.reschedule(job, retryMarker(Number((error as any).statusCode ?? 0), message));
      } else {
        await this.failTerminal(job, message);
      }
    }
  }

  /** Devuelve a 'pending' solo los destinatarios marcados como reintentables. */
  private async resetRetryableRecipients(tenantId: string, campaignId: string): Promise<void> {
    await withTenant(tenantId, (tx) =>
      tx.execute(sql`
        UPDATE campaign_recipients
        SET status = 'pending', last_error = NULL, updated_at = now()
        WHERE campaign_id = ${campaignId}::uuid
          AND status = 'failed'
          AND last_error LIKE 'RETRYABLE:%'
      `),
    );
  }

  private async reschedule(job: ClaimedJob, reason: string): Promise<void> {
    const attempts = job.attempts + 1;
    if (attempts >= this.maxAttempts) {
      await this.failTerminal(job, `Reintentos agotados: ${reason}`);
      return;
    }
    const delay = computeBackoffMs(job.attempts);
    await withPlatform((tx) =>
      tx.execute(sql`
        UPDATE jobs
        SET status = 'pending', locked_at = NULL, attempts = ${attempts},
            run_at = now() + (${delay} * interval '1 millisecond'),
            last_error = ${reason}, updated_at = now()
        WHERE id = ${job.id}::uuid
      `),
    );
    this.logger.warn(`Trabajo ${job.id.slice(0, 8)} reprogramado en ${Math.round(delay / 1000)}s (intento ${attempts})`);
  }

  private async finish(id: string): Promise<void> {
    await withPlatform((tx) =>
      tx.execute(sql`
        UPDATE jobs
        SET status = 'done', locked_at = NULL, last_error = NULL, updated_at = now()
        WHERE id = ${id}::uuid
      `),
    );
  }

  private async failTerminal(job: ClaimedJob, reason: string): Promise<void> {
    await withPlatform((tx) =>
      tx.execute(sql`
        UPDATE jobs
        SET status = 'failed', locked_at = NULL, last_error = ${reason}, updated_at = now()
        WHERE id = ${job.id}::uuid
      `),
    );
    this.logger.error(`Trabajo ${job.id.slice(0, 8)} fallÃ³: ${reason}`);
  }
}

