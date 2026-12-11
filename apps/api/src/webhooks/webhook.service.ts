import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  withPlatform,
  withTenant,
  whatsappPhoneNumbers,
  webhookEvents,
  contacts,
  conversations,
  messages,
  messageStatusEvents,
  campaignRecipients,
  sales,
  automationWorkflows,
  automationExecutions,
  tasks,
  consentRecords,
} from '@sr/database';
import { MetaCloudProvider, type ParsedWebhook, type WebhookChange } from '@sr/whatsapp-provider';
import { AiClassificationService } from '../core/ai-classification.service';
import { IntegrationsService } from '../integrations/integrations.service';
import { AiAgentService } from '../ai-agent/ai-agent.service';
import { WorkspaceService } from '../core/workspace.service';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  constructor(
    private readonly ai: AiClassificationService,
    private readonly integrations: IntegrationsService,
    private readonly aiAgent: AiAgentService,
    private readonly workspace: WorkspaceService,
  ) {}

  async verification(query: { 'hub.mode'?: string; 'hub.verify_token'?: string; 'hub.challenge'?: string }): Promise<string | null> {
    if (await this.integrations.isWebhookTokenValid(query['hub.verify_token'])) {
      return query['hub.mode'] === 'subscribe' && query['hub.challenge'] ? query['hub.challenge'] : null;
    }

    const provider = new MetaCloudProvider({
      accessToken: process.env.META_SYSTEM_USER_TOKEN ?? 'verification-only',
      appSecret: process.env.META_APP_SECRET ?? '',
      verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN ?? '',
    });
    const challenge = provider.verifyWebhook(query['hub.mode'], query['hub.verify_token'], query['hub.challenge']);
    if (challenge) return challenge;

    // Meta permite configurar el webhook de WhatsApp con el App Secret como
    // verify token. Se acepta como fallback para no depender de quÃ© valor haya
    // quedado guardado en el panel.
    if (process.env.META_APP_SECRET) {
      const fallback = new MetaCloudProvider({
        accessToken: process.env.META_SYSTEM_USER_TOKEN ?? 'verification-only',
        appSecret: process.env.META_APP_SECRET,
        verifyToken: process.env.META_APP_SECRET,
      });
      return fallback.verifyWebhook(query['hub.mode'], query['hub.verify_token'], query['hub.challenge']);
    }
    return null;
  }

  async verifySignature(rawBody: Buffer, signature: string | undefined): Promise<boolean> {
    if (!signature) return false;
    const parser = new MetaCloudProvider({
      accessToken: 'verification-only',
      appSecret: '',
      verifyToken: '',
    });
    let payload: ParsedWebhook;
    try {
      payload = parser.parseWebhook(JSON.parse(rawBody.toString('utf8')));
    } catch {
      return false;
    }

    const phoneNumberIds = [...new Set([
      payload.phoneNumberId,
      ...payload.changes.map((change) => change.phoneNumberId),
    ].filter((id): id is string => Boolean(id)))];
    if (!phoneNumberIds.length) return this.verifyWithSecret(rawBody, signature, process.env.META_APP_SECRET ?? '');

    const phones = await withPlatform((tx) =>
      tx.select({ phoneNumberId: whatsappPhoneNumbers.phoneNumberId, tenantId: whatsappPhoneNumbers.tenantId })
        .from(whatsappPhoneNumbers)
        .where(inArray(whatsappPhoneNumbers.phoneNumberId, phoneNumberIds)),
    );
    if (phones.length !== phoneNumberIds.length) return false;
    const tenantIds = [...new Set<string>(phones.map((phone: { tenantId: string }) => phone.tenantId))];
    const appSecrets: string[] = await Promise.all(tenantIds.map((tenantId) => this.integrations.getMetaAppSecret(tenantId)));
    const uniqueAppSecrets = [...new Set(appSecrets)];
    return uniqueAppSecrets.length === 1 && this.verifyWithSecret(rawBody, signature, uniqueAppSecrets[0]);
  }

  private verifyWithSecret(rawBody: Buffer, signature: string, appSecret: string) {
    if (!appSecret) return false;
    return new MetaCloudProvider({
      accessToken: 'verification-only',
      appSecret,
      verifyToken: '',
    }).verifySignature(rawBody, signature);
  }

  async process(rawBody: Buffer): Promise<void> {
    const provider = new MetaCloudProvider({
      accessToken: process.env.META_SYSTEM_USER_TOKEN ?? 'verification-only',
      appSecret: process.env.META_APP_SECRET ?? '',
      verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN ?? '',
    });
    const payload: ParsedWebhook = provider.parseWebhook(JSON.parse(rawBody.toString('utf8')));
    const eventKey = createHash('sha256').update(rawBody).digest('hex');

    const already = await withPlatform((tx) => tx.select().from(webhookEvents).where(eq(webhookEvents.eventKey, eventKey)).limit(1));
    if (already.length) return;

    const [event] = await withPlatform((tx) =>
      tx
        .insert(webhookEvents)
        .values({
          eventKey,
          eventType: payload.messages.length ? 'messages' : payload.statuses.length ? 'statuses' : 'unknown',
          payload: JSON.parse(rawBody.toString('utf8')),
        })
        .returning(),
    );

    try {
      // Un mismo payload puede traer varios `changes`, incluso de nÃºmeros
      // distintos. Cada cambio se resuelve a su propio tenant.
      const changes: WebhookChange[] = payload.changes.length
        ? payload.changes
        : [{ messages: payload.messages, statuses: payload.statuses, phoneNumberId: payload.phoneNumberId, wabaId: payload.wabaId }];

      if (!changes.length) {
        await withPlatform((tx) => tx.update(webhookEvents).set({ processedAt: new Date() }).where(eq(webhookEvents.id, event.id)));
        return;
      }

      for (const change of changes) {
        // Eventos de coexistencia (history, smb_app_state_sync, account_update)
        // no siempre traen mensajes ni un telÃ©fono asociado. Se registran como
        // recibidos, pero no deben provocar reintentos ni fallar el webhook.
        if (change.messages.length === 0 && change.statuses.length === 0) continue;

        const numberId = change.phoneNumberId ?? payload.phoneNumberId;
        let tenantId: string | null = null;
        if (numberId) {
          const phone = await withPlatform((tx) =>
            tx.select().from(whatsappPhoneNumbers).where(eq(whatsappPhoneNumbers.phoneNumberId, numberId)).limit(1),
          );
          tenantId = phone[0]?.tenantId ?? null;
        }
        if (!tenantId) throw new Error('NÃºmero de telÃ©fono no asociado a ningÃºn tenant');

        await withTenant(tenantId, async (tx) => {
          const [phoneRow] = await tx.select().from(whatsappPhoneNumbers).where(eq(whatsappPhoneNumbers.phoneNumberId, numberId!)).limit(1);
          if (phoneRow && !phoneRow.webhookSubscribed) {
            await tx.update(whatsappPhoneNumbers).set({ webhookSubscribed: true }).where(eq(whatsappPhoneNumbers.id, phoneRow.id));
          }
  
          for (const incoming of change.messages) {
            if (!incoming.wamid) continue;
            const existingMessage = await tx.select().from(messages).where(eq(messages.wamid, incoming.wamid)).limit(1);
            if (existingMessage.length) continue;
  
            let [contact] = await tx.select().from(contacts).where(and(eq(contacts.tenantId, tenantId!), eq(contacts.phoneE164, incoming.phoneE164))).limit(1);
            if (!contact) {
              [contact] = await tx
                .insert(contacts)
                .values({
                  tenantId: tenantId!,
                  waId: incoming.contactWaId,
                  phoneE164: incoming.phoneE164,
                  name: incoming.name,
                  origin: 'whatsapp_inbound',
                  lastInteractionAt: new Date(incoming.timestamp * 1000),
                  classification: 'new',
                  consentStatus: 'unknown',
                })
                .returning();
            } else {
              await tx
                .update(contacts)
                .set({
                  name: incoming.name ?? contact.name,
                  waId: incoming.contactWaId,
                  lastInteractionAt: new Date(incoming.timestamp * 1000),
                  updatedAt: new Date(),
                })
                .where(eq(contacts.id, contact.id));
            }
  
            let [conversation] = await tx
              .select()
              .from(conversations)
              .where(and(eq(conversations.tenantId, tenantId!), eq(conversations.contactId, contact.id)))
              .orderBy(desc(conversations.createdAt))
              .limit(1);
            if (!conversation) {
              [conversation] = await tx
                .insert(conversations)
                .values({ tenantId: tenantId!, contactId: contact.id, phoneNumberId: phoneRow?.id, lastMessageAt: new Date(incoming.timestamp * 1000) })
                .returning();
            } else {
              await tx.update(conversations).set({ lastMessageAt: new Date(incoming.timestamp * 1000) }).where(eq(conversations.id, conversation.id));
            }
  
            await tx.insert(messages).values({
              tenantId: tenantId!,
              conversationId: conversation.id,
              contactId: contact.id,
              wamid: incoming.wamid,
              direction: 'inbound',
              type: incoming.type,
              body: incoming.text,
              status: 'delivered',
              sentAt: new Date(incoming.timestamp * 1000),
              deliveredAt: new Date(incoming.timestamp * 1000),
            });
  
            const previousMessages = await tx
              .select({ body: messages.body })
              .from(messages)
              .where(and(eq(messages.contactId, contact.id), eq(messages.direction, 'inbound')))
              .orderBy(desc(messages.createdAt))
              .limit(50);
            const salesRows = await tx.select({ amount: sales.amount }).from(sales).where(eq(sales.contactId, contact.id));
            const total = salesRows.reduce((sum: number, row: any) => sum + Number(row.amount), 0);
            const evaluation = await this.ai.classify({
              messages: previousMessages.map((m: any) => m.body ?? ''),
              lastInteractionAt: new Date(incoming.timestamp * 1000),
              purchaseVerified: salesRows.length > 0,
              purchaseCount: salesRows.length,
              totalSpent: total,
              previousClassification: contact.classification as any,
            }, tenantId!);
            await tx
              .update(contacts)
              .set({
                classification: evaluation.classification,
                classificationReason: evaluation.reason,
                interestLevel: evaluation.interestLevel,
                score: evaluation.score,
                lastEvaluatedAt: new Date(),
              })
              .where(eq(contacts.id, contact.id));
  
            const workflows = await tx.select().from(automationWorkflows).where(and(eq(automationWorkflows.tenantId, tenantId!), eq(automationWorkflows.enabled, true)));
            for (const workflow of workflows) {
              const trigger = workflow.trigger as any;
              if (trigger.type !== 'product_interest') continue;
              const [execution] = await tx.insert(automationExecutions).values({ tenantId: tenantId!, workflowId: workflow.id, contactId: contact.id, status: 'running' }).returning();
              for (const action of workflow.actions as any[]) {
                if (action.type === 'create_task') {
                  await tx.insert(tasks).values({ tenantId: tenantId!, contactId: contact.id, title: action.value ?? 'Contactar interesado' });
                }
              }
              await tx.update(automationExecutions).set({ status: 'completed' }).where(eq(automationExecutions.id, execution.id));
            }

            // Respuesta automatica del agente IA (24/7). Inmediata; si falla se encola para reintento.
            try {
              const decision = await this.aiAgent.buildDecision({
                tenantId: tenantId!,
                contact,
                conversationId: conversation.id,
                incomingText: incoming.text ?? '',
                phoneNumberId: numberId!,
              });

              if (decision?.markOptOut) {
                await tx.update(contacts).set({ consentStatus: 'opted_out', updatedAt: new Date() }).where(eq(contacts.id, contact.id));
                await tx.insert(consentRecords).values({ tenantId: tenantId!, contactId: contact.id, status: 'opted_out', source: 'whatsapp_ai_agent', evidenceText: (incoming.text ?? '').slice(0, 500) } as any).catch(() => null);
              }
              if (decision?.handoff) {
                await tx.insert(tasks).values({ tenantId: tenantId!, contactId: contact.id, title: 'Cliente solicito atencion humana (Agente IA)', status: 'pending' } as any).catch(() => null);
              }

              if (decision && (decision.reply || decision.actions?.length)) {
                const { provider, phone } = await this.workspace.providerFor(tenantId!);
                const targetPhone = phone?.phoneNumberId ?? numberId!;
                const to = contact.phoneE164.replace(/^\+/, '');

                const sendAndStore = async (kind: 'text' | 'image' | 'video' | 'audio' | 'document', bodyText?: string, mediaId?: string, caption?: string, filename?: string) => {
                  let result: any;
                  if (kind === 'text') {
                    result = await provider.sendText({ phoneNumberId: targetPhone, to, body: bodyText ?? '' });
                  } else {
                    const { media, buffer } = await this.aiAgent.getMediaForSend(tenantId!, mediaId!);
                    const uploaded = await provider.uploadMedia({ phoneNumberId: targetPhone, file: buffer, mimeType: media.mimeType, filename: media.filename });
                    result = await provider.sendMedia({ phoneNumberId: targetPhone, to, kind, media: { mediaId: uploaded.id, caption: caption ?? bodyText, filename: filename ?? media.filename } });
                  }
                  await tx.insert(messages).values({ tenantId: tenantId!, conversationId: conversation.id, contactId: contact.id, wamid: result.providerMessageId, direction: 'outbound', type: kind, body: bodyText ?? caption ?? null, status: 'accepted', sentAt: new Date(result.acceptedAt) } as any);
                };

                if (decision.reply) await sendAndStore('text', decision.reply);
                for (const action of decision.actions ?? []) {
                  if (action.type === 'text') { if (action.text) await sendAndStore('text', action.text); }
                  else if (action.mediaId) await sendAndStore(action.type, action.caption, action.mediaId, action.caption, action.filename);
                }
              }
            } catch (error) {
              this.logger.warn(`Agente IA no pudo responder en linea a ${contact.phoneE164}: ${(error as Error).message}. Se encola reintento.`);
              try {
                await this.aiAgent.enqueueInboundReply({ tenantId: tenantId!, contactId: contact.id, conversationId: conversation.id, incomingText: incoming.text ?? '', phoneNumberId: numberId!, inboundMessageId: incoming.wamid ?? undefined });
              } catch (queueError) {
                this.logger.warn(`No se pudo encolar respuesta IA: ${(queueError as Error).message}`);
              }
            }
          }

          for (const update of change.statuses) {
            if (!update.wamid) continue;
            const rows = await tx.select().from(messages).where(eq(messages.wamid, update.wamid)).limit(1);
            const at = new Date(update.timestamp * 1000);
            const patch: any = { status: update.status, updatedAt: new Date() };
            if (update.status === 'delivered') patch.deliveredAt = at;
            if (update.status === 'read') patch.readAt = at;
            if (update.errorCode) patch.errorCode = update.errorCode;
            if (update.errorTitle) patch.errorTitle = update.errorTitle;
            if (update.pricingCategory) patch.pricingCategory = update.pricingCategory;
            if (typeof update.billable === 'boolean') patch.billable = update.billable;
            if (rows[0]) await tx.update(messages).set(patch).where(eq(messages.id, rows[0].id));
            await tx.insert(messageStatusEvents).values({
              tenantId: tenantId!,
              messageId: rows[0]?.id,
              wamid: update.wamid,
              status: update.status,
              providerTimestamp: update.timestamp,
              payload: update as unknown as Record<string, unknown>,
            });
  
            const recipients = await tx.select().from(campaignRecipients).where(eq(campaignRecipients.messageWamid, update.wamid)).limit(1);
            if (recipients[0]) {
              const recipientPatch: any = { status: update.status, updatedAt: new Date() };
              if (update.status === 'delivered') recipientPatch.deliveredAt = at;
              if (update.status === 'read') recipientPatch.readAt = at;
              if (update.status === 'failed') recipientPatch.lastError = update.errorTitle ?? 'Error de entrega';
              await tx.update(campaignRecipients).set(recipientPatch).where(eq(campaignRecipients.id, recipients[0].id));
            }
          }
  
          await tx.update(webhookEvents).set({ tenantId: tenantId!, processedAt: new Date() }).where(eq(webhookEvents.id, event.id));
        });
      }
    } catch (error) {
      this.logger.error(`Error procesando webhook ${eventKey.slice(0, 12)}: ${(error as Error).message}`);
      await withPlatform((tx) => tx.update(webhookEvents).set({ error: (error as Error).message }).where(eq(webhookEvents.id, event.id)));
      throw error;
    }
  }
}

