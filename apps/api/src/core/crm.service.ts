import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import {
  withTenant,
  contacts,
  contactTags,
  tenantMemberships,
  tags,
  consentRecords,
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
  sales,
  messages,
  products,
  users,
  jobs,
} from '@sr/database';
import {
  evaluateEligibility,
  clampRateLimit,
  classifyContact,
  type SegmentConditions,
  type ContactForEligibility,
} from '@sr/shared';

const PAGE_SIZE = 25;

@Injectable()
export class CrmService {
  private async tagsForContacts(tx: any, tenantId: string, contactIds: string[]) {
    if (!contactIds.length) return new Map<string, string[]>();
    const rows = await tx
      .select({ contactId: contactTags.contactId, name: tags.name })
      .from(contactTags)
      .innerJoin(tags, eq(tags.id, contactTags.tagId))
      .where(and(eq(contactTags.tenantId, tenantId), inArray(contactTags.contactId, contactIds)));
    const map = new Map<string, string[]>();
    for (const row of rows) map.set(row.contactId, [...(map.get(row.contactId) ?? []), row.name]);
    return map;
  }

  async listContacts(
    tenantId: string,
    params: { search?: string; classification?: string; tag?: string; archived?: boolean; page?: number; pageSize?: number } = {},
  ) {
    return withTenant(tenantId, async (tx) => {
      const page = Math.max(1, Number(params.page ?? 1));
      const pageSize = Math.min(100_000, Math.max(1, Number(params.pageSize ?? PAGE_SIZE)));
      const filters: any[] = [eq(contacts.tenantId, tenantId)];
      if (params.archived) filters.push(sql`${contacts.archivedAt} is not null`);
      else filters.push(isNull(contacts.archivedAt));
      if (params.classification) filters.push(eq(contacts.classification, params.classification));
      if (params.search) filters.push(sql`(${contacts.name} ilike ${`%${params.search}%`} or ${contacts.phoneE164} ilike ${`%${params.search}%`})`);
      if (params.tag) {
        const tagged = tx.select({ id: contactTags.contactId }).from(contactTags).innerJoin(tags, eq(tags.id, contactTags.tagId)).where(and(eq(tags.name, params.tag), eq(tags.tenantId, tenantId)));
        filters.push(inArray(contacts.id, tagged));
      }

      const where = and(...filters);
      const [totalRow] = await tx.select({ value: count() }).from(contacts).where(where);
      const rows = await tx
        .select()
        .from(contacts)
        .where(where)
        .orderBy(desc(contacts.lastInteractionAt), desc(contacts.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize);
      const tagMap = await this.tagsForContacts(tx, tenantId, rows.map((r: any) => r.id));
      return {
        items: rows.map((row: any) => ({ ...row, tags: tagMap.get(row.id) ?? [] })),
        total: Number(totalRow?.value ?? 0),
        page,
        pageSize,
      };
    });
  }

  async getContact(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [contact] = await tx.select().from(contacts).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId))).limit(1);
      if (!contact) throw new NotFoundException('Contacto no encontrado');
      const tagMap = await this.tagsForContacts(tx, tenantId, [id]);
      const conversationRows = await tx.select().from(messages).where(and(eq(messages.contactId, id), eq(messages.tenantId, tenantId))).orderBy(desc(messages.createdAt)).limit(100);
      const noteRows = await tx.select().from(notes).where(and(eq(notes.contactId, id), eq(notes.tenantId, tenantId))).orderBy(desc(notes.createdAt)).limit(50);
      const consentRows = await tx.select().from(consentRecords).where(and(eq(consentRecords.contactId, id), eq(consentRecords.tenantId, tenantId))).orderBy(desc(consentRecords.recordedAt));
      const saleRows = await tx.select().from(sales).where(and(eq(sales.contactId, id), eq(sales.tenantId, tenantId))).orderBy(desc(sales.soldAt));
      return {
        ...contact,
        tags: tagMap.get(id) ?? [],
        messages: conversationRows,
        notes: noteRows,
        consent: consentRows,
        sales: saleRows,
      };
    });
  }

  async createContact(tenantId: string, input: any, actorId?: string) {
    return withTenant(tenantId, async (tx) => {
      const [existing] = await tx.select().from(contacts).where(and(eq(contacts.tenantId, tenantId), eq(contacts.phoneE164, input.phoneE164))).limit(1);
      if (existing) throw new BadRequestException('Ya existe un contacto con ese número');
      const [created] = await tx
        .insert(contacts)
        .values({
          tenantId,
          phoneE164: input.phoneE164,
          waId: input.waId,
          name: input.name,
          city: input.city,
          gender: input.gender,
          origin: input.origin ?? 'manual',
          campaignOrigin: input.campaignId,
          productInterest: input.productInterest,
          consentStatus: input.consentStatus ?? 'unknown',
          consentAt: input.consentStatus === 'opted_in' ? new Date() : null,
          consentSource: input.consentSource,
          commercialStage: input.commercialStage ?? 'new',
          classification: input.classification ?? 'new',
          ownerId: input.ownerId ?? actorId,
        })
        .returning();

      if (input.consentStatus) {
        await tx.insert(consentRecords).values({
          tenantId,
          contactId: created.id,
          status: input.consentStatus,
          source: input.consentSource ?? 'manual',
        });
      }
      if (input.tags?.length) await this.attachTags(tx, tenantId, created.id, input.tags);
      await this.audit(tx, tenantId, actorId, 'contact.create', 'contacts', created.id);
      return created;
    });
  }

  private async attachTags(tx: any, tenantId: string, contactId: string, names: string[]) {
    for (const name of names) {
      let [tag] = await tx.select().from(tags).where(and(eq(tags.tenantId, tenantId), eq(tags.name, name))).limit(1);
      if (!tag) {
        [tag] = await tx.insert(tags).values({ tenantId, name }).returning();
      }
      await tx.insert(contactTags).values({ tenantId, contactId, tagId: tag.id }).onConflictDoNothing();
    }
  }

  private async audit(tx: any, tenantId: string, actorId: string | undefined, action: string, entity: string, entityId: string) {
    if (!actorId) return;
    const { auditLogs } = await import('@sr/database');
    await tx.insert(auditLogs).values({ tenantId, actorId, action, entity, entityId });
  }

  async updateContact(tenantId: string, id: string, input: any, actorId?: string) {
    return withTenant(tenantId, async (tx) => {
      const [current] = await tx.select().from(contacts).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId))).limit(1);
      if (!current) throw new NotFoundException('Contacto no encontrado');
      const { tags: tagNames, archived, ...rest } = input;
      const updates: any = { ...rest, updatedAt: new Date() };
      if (typeof archived === 'boolean') updates.archivedAt = archived ? new Date() : null;
      const [updated] = await tx.update(contacts).set(updates).where(eq(contacts.id, id)).returning();
      if (tagNames) {
        await tx.delete(contactTags).where(and(eq(contactTags.contactId, id), eq(contactTags.tenantId, tenantId)));
        await this.attachTags(tx, tenantId, id, tagNames);
      }
      if (input.consentStatus && input.consentStatus !== current.consentStatus) {
        await tx.insert(consentRecords).values({
          tenantId,
          contactId: id,
          status: input.consentStatus,
          source: input.consentSource ?? 'manual',
        });
      }
      await this.audit(tx, tenantId, actorId, 'contact.update', 'contacts', id);
      return updated;
    });
  }

  async archiveContact(tenantId: string, id: string, actorId?: string) {
    return this.updateContact(tenantId, id, { archived: true }, actorId);
  }

  async deleteContact(tenantId: string, id: string, actorId?: string) {
    return withTenant(tenantId, async (tx) => {
      const [deleted] = await tx.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId))).returning();
      if (!deleted) throw new NotFoundException('Contacto no encontrado');
      await this.audit(tx, tenantId, actorId, 'contact.delete', 'contacts', id);
      return { ok: true };
    });
  }

  async bulkAction(tenantId: string, ids: string[], action: { type: string; value?: string }, actorId?: string) {
    if (!ids.length || ids.length > 1000) throw new BadRequestException('Selecciona entre 1 y 1000 contactos');
    return withTenant(tenantId, async (tx) => {
      if (action.type === 'tag') {
        for (const id of ids) await this.attachTags(tx, tenantId, id, [action.value ?? '']);
      } else if (action.type === 'classify') {
        for (const id of ids) await tx.update(contacts).set({ classification: action.value ?? 'interested', lastEvaluatedAt: new Date() }).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId)));
      } else if (action.type === 'consent_opt_out') {
        for (const id of ids) {
          await tx.update(contacts).set({ consentStatus: 'opted_out', consentAt: new Date(), consentSource: 'bulk_action' }).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId)));
          await tx.insert(consentRecords).values({ tenantId, contactId: id, status: 'opted_out', source: 'bulk_action' });
          await tx.insert(exclusionLists).values({ tenantId, contactId: id, reason: 'Baja solicitada' }).onConflictDoNothing();
        }
      } else if (action.type === 'archive') {
        for (const id of ids) await tx.update(contacts).set({ archivedAt: new Date() }).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId)));
      } else if (action.type === 'delete') {
        await tx.delete(contacts).where(and(inArray(contacts.id, ids), eq(contacts.tenantId, tenantId)));
      } else {
        throw new BadRequestException('Acción masiva no soportada');
      }
      await this.audit(tx, tenantId, actorId, `contact.bulk.${action.type}`, 'contacts', `${ids.length}`);
      return { affected: ids.length };
    });
  }

  async addNote(tenantId: string, contactId: string, body: string, actorId: string) {
    return withTenant(tenantId, async (tx) => {
      const [note] = await tx.insert(notes).values({ tenantId, contactId, body, authorId: actorId }).returning();
      return note;
    });
  }

  async addSale(tenantId: string, contactId: string, input: any, actorId: string) {
    return withTenant(tenantId, async (tx) => {
      const [contact] = await tx.select().from(contacts).where(and(eq(contacts.id, contactId), eq(contacts.tenantId, tenantId))).limit(1);
      if (!contact) throw new NotFoundException('Contacto no encontrado');
      const [sale] = await tx
        .insert(sales)
        .values({
          tenantId,
          contactId,
          amount: String(input.amount),
          currency: input.currency ?? 'BOB',
          attributedCampaignId: input.attributedCampaignId,
          verifiedSource: input.verifiedSource,
          soldAt: new Date(),
        })
        .returning();
      if (input.product) {
        await tx.insert(opportunities).values({
          tenantId,
          contactId,
          product: input.product,
          amount: String(input.amount),
          currency: input.currency ?? 'BOB',
          stage: 'won',
          ownerId: actorId,
        });
      }
      const allSales = await tx.select().from(sales).where(and(eq(sales.contactId, contactId), eq(sales.tenantId, tenantId)));
      const total = allSales.reduce((sum: number, row: any) => sum + Number(row.amount), 0);
      const evaluation = classifyContact({
        messages: [],
        lastInteractionAt: contact.lastInteractionAt,
        purchaseVerified: true,
        purchaseCount: allSales.length,
        totalSpent: total,
        previousClassification: contact.classification as any,
      });
      await tx
        .update(contacts)
        .set({
          classification: evaluation.classification,
          classificationReason: evaluation.reason,
          commercialStage: 'won',
          lastEvaluatedAt: new Date(),
        })
        .where(eq(contacts.id, contactId));
      return sale;
    });
  }

  async reclassify(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [contact] = await tx.select().from(contacts).where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId))).limit(1);
      if (!contact) throw new NotFoundException('Contacto no encontrado');
      const messageRows = await tx.select({ body: messages.body }).from(messages).where(and(eq(messages.contactId, id), eq(messages.direction, 'inbound'))).orderBy(desc(messages.createdAt)).limit(50);
      const saleRows = await tx.select().from(sales).where(and(eq(sales.contactId, id), eq(sales.tenantId, tenantId)));
      const total = saleRows.reduce((sum: number, row: any) => sum + Number(row.amount), 0);
      const result = classifyContact({
        messages: messageRows.map((m: any) => m.body ?? ''),
        lastInteractionAt: contact.lastInteractionAt,
        purchaseVerified: saleRows.length > 0,
        purchaseCount: saleRows.length,
        totalSpent: total,
        previousClassification: contact.classification as any,
      });
      await tx
        .update(contacts)
        .set({
          classification: result.classification,
          classificationReason: result.reason,
          interestLevel: result.interestLevel,
          score: result.score,
          lastEvaluatedAt: new Date(),
        })
        .where(eq(contacts.id, id));
      return result;
    });
  }

  /* ---------------------------- Segmentos ---------------------------- */

  async listSegments(tenantId: string) {
    return withTenant(tenantId, (tx) => tx.select().from(segments).where(eq(segments.tenantId, tenantId)).orderBy(asc(segments.name)));
  }

  async createSegment(tenantId: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [segment] = await tx.insert(segments).values({ tenantId, name: input.name, description: input.description, conditions: input.conditions }).returning();
      for (const [field, value] of Object.entries(input.conditions ?? {})) {
        await tx.insert(segmentConditions).values({ tenantId, segmentId: segment.id, field, operator: Array.isArray(value) ? 'in' : 'eq', value: value as any });
      }
      return segment;
    });
  }

  async updateSegment(tenantId: string, id: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [updated] = await tx.update(segments).set({ ...input, updatedAt: new Date() }).where(and(eq(segments.id, id), eq(segments.tenantId, tenantId))).returning();
      if (!updated) throw new NotFoundException('Segmento no encontrado');
      return updated;
    });
  }

  async deleteSegment(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      await tx.delete(segmentConditions).where(and(eq(segmentConditions.segmentId, id), eq(segmentConditions.tenantId, tenantId)));
      const [deleted] = await tx.delete(segments).where(and(eq(segments.id, id), eq(segments.tenantId, tenantId))).returning();
      if (!deleted) throw new NotFoundException('Segmento no encontrado');
      return { ok: true };
    });
  }

  async segmentPreview(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [segment] = await tx.select().from(segments).where(and(eq(segments.id, id), eq(segments.tenantId, tenantId))).limit(1);
      if (!segment) throw new NotFoundException('Segmento no encontrado');
      const candidates = await this.resolveContacts(tx, tenantId, segment.conditions as SegmentConditions);
      return { total: candidates.length, sample: candidates.slice(0, 10).map((c: any) => ({ id: c.id, name: c.name, phoneE164: c.phoneE164, classification: c.classification })) };
    });
  }

  private async resolveContacts(tx: any, tenantId: string, conditions: SegmentConditions) {
    const rows = await tx.select().from(contacts).where(and(eq(contacts.tenantId, tenantId), isNull(contacts.archivedAt))).limit(10000);
    const ids = rows.map((r: any) => r.id);
    const tagMap = await this.tagsForContacts(tx, tenantId, ids);
    const excluded = await tx.select({ contactId: exclusionLists.contactId }).from(exclusionLists).where(eq(exclusionLists.tenantId, tenantId));
    const excludedIds = new Set(excluded.map((e: any) => e.contactId));
    const salesRows = await tx.select({ contactId: sales.contactId }).from(sales).where(eq(sales.tenantId, tenantId));
    const buyers = new Set(salesRows.map((s: any) => s.contactId));

    return rows.filter((row: any) => {
      const candidate: ContactForEligibility = {
        id: row.id,
        consentStatus: row.consentStatus,
        archived: false,
        classification: row.classification,
        tagNames: tagMap.get(row.id) ?? [],
        productInterest: row.productInterest,
        campaignOrigin: row.campaignOrigin,
        lastInteractionAt: row.lastInteractionAt,
        hasPurchase: buyers.has(row.id),
        excluded: excludedIds.has(row.id),
      };
      return evaluateEligibility(candidate, conditions).eligible;
    });
  }

  /* ---------------------------- Campañas ----------------------------- */

  async listCampaigns(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const rows = await tx.select().from(campaigns).where(eq(campaigns.tenantId, tenantId)).orderBy(desc(campaigns.createdAt)).limit(200);
      const result = [];
      for (const row of rows) {
        const [stats] = await tx
          .select({
            total: count(),
            sent: sql<number>`count(*) filter (where ${campaignRecipients.status} in ('sent','delivered','read'))`,
            delivered: sql<number>`count(*) filter (where ${campaignRecipients.deliveredAt} is not null)`,
            read: sql<number>`count(*) filter (where ${campaignRecipients.readAt} is not null)`,
            failed: sql<number>`count(*) filter (where ${campaignRecipients.status} = 'failed')`,
          })
          .from(campaignRecipients)
          .where(eq(campaignRecipients.campaignId, row.id));
        result.push({ ...row, stats: stats ?? { total: 0, sent: 0, delivered: 0, read: 0, failed: 0 } });
      }
      return result;
    });
  }

  /** Encola el trabajo una sola vez: evita duplicados si se vuelve a lanzar. */
  private async enqueueInTx(
    tx: any,
    tenantId: string,
    type: 'campaign.scheduled' | 'campaign.dispatch',
    campaignId: string,
    runAt: Date,
  ) {
    const existing = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.tenantId, tenantId),
          eq(jobs.type, type),
          sql`${jobs.status} in ('pending', 'running')`,
          sql`${jobs.payload}->>'campaignId' = ${campaignId}`,
        ),
      )
      .limit(1);
    if (existing.length) return existing[0].id;

    const [job] = await tx
      .insert(jobs)
      .values({ tenantId, type, payload: { campaignId, maxRecipients: 100 }, runAt })
      .returning();
    return job.id;
  }

  async createCampaign(tenantId: string, input: any, actorId: string) {
    return withTenant(tenantId, async (tx) => {
      const [created] = await tx
        .insert(campaigns)
        .values({
          tenantId,
          name: input.name,
          type: input.type,
          segmentId: input.segmentId,
          templateName: input.templateName,
          content: input.content ?? {},
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          rateLimitPerMinute: clampRateLimit(input.rateLimitPerMinute),
          status: input.scheduledAt ? 'scheduled' : 'draft',
          createdBy: actorId,
        })
        .returning();
      if (created.scheduledAt && created.scheduledAt.getTime() > Date.now()) {
        await this.enqueueInTx(tx, tenantId, 'campaign.scheduled', created.id, created.scheduledAt);
      }
      return created;
    });
  }

  async updateCampaign(tenantId: string, id: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const updates: any = { ...input, updatedAt: new Date() };
      if (updates.rateLimitPerMinute !== undefined) updates.rateLimitPerMinute = clampRateLimit(updates.rateLimitPerMinute);
      if (updates.scheduledAt) updates.scheduledAt = new Date(updates.scheduledAt);
      const [updated] = await tx.update(campaigns).set(updates).where(and(eq(campaigns.id, id), eq(campaigns.tenantId, tenantId))).returning();
      if (!updated) throw new NotFoundException('Campaña no encontrada');
      if (updates.scheduledAt) {
        await tx
          .update(jobs)
          .set({ runAt: new Date(updates.scheduledAt), updatedAt: new Date() })
          .where(
            and(
              eq(jobs.tenantId, tenantId),
              eq(jobs.type, 'campaign.scheduled'),
              eq(jobs.status, 'pending'),
              sql`${jobs.payload}->>'campaignId' = ${id}`,
            ),
          );
      }
      return updated;
    });
  }

  async duplicateCampaign(tenantId: string, id: string, actorId: string) {
    return withTenant(tenantId, async (tx) => {
      const [original] = await tx.select().from(campaigns).where(and(eq(campaigns.id, id), eq(campaigns.tenantId, tenantId))).limit(1);
      if (!original) throw new NotFoundException('Campaña no encontrada');
      const [copy] = await tx
        .insert(campaigns)
        .values({
          tenantId,
          name: `${original.name} (copia)`,
          type: original.type,
          segmentId: original.segmentId,
          templateName: original.templateName,
          content: original.content,
          rateLimitPerMinute: original.rateLimitPerMinute,
          status: 'draft',
          createdBy: actorId,
        })
        .returning();
      return copy;
    });
  }

  async prepareRecipients(tenantId: string, campaignId: string) {
    return withTenant(tenantId, async (tx) => {
      const [campaign] = await tx.select().from(campaigns).where(and(eq(campaigns.id, campaignId), eq(campaigns.tenantId, tenantId))).limit(1);
      if (!campaign) throw new NotFoundException('Campaña no encontrada');
      const conditions: SegmentConditions = campaign.segmentId
        ? ((await tx.select().from(segments).where(eq(segments.id, campaign.segmentId)).limit(1))[0]?.conditions as SegmentConditions) ?? {}
        : {
            classifications: (campaign.content as any)?.classifications,
            consentRequired: true,
          };
      const candidates = await this.resolveContacts(tx, tenantId, conditions);
      for (let i = 0; i < candidates.length; i += 500) {
        await tx
          .insert(campaignRecipients)
          .values(
            candidates.slice(i, i + 500).map((contact: any) => ({
              tenantId,
              campaignId,
              contactId: contact.id,
              status: 'pending',
            })),
          )
          .onConflictDoNothing();
      }
      if (campaign.status !== 'running') {
        await tx.update(campaigns).set({ status: 'running', startedAt: new Date() }).where(eq(campaigns.id, campaignId));
      }
      const runAt = campaign.scheduledAt && campaign.scheduledAt.getTime() > Date.now() ? campaign.scheduledAt : new Date();
      await this.enqueueInTx(tx, tenantId, 'campaign.dispatch', campaignId, runAt);
      return { recipients: candidates.length };
    });
  }

  async campaignStats(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [stats] = await tx
        .select({
          total: count(),
          sent: sql<number>`count(*) filter (where ${campaignRecipients.sentAt} is not null)`,
          delivered: sql<number>`count(*) filter (where ${campaignRecipients.deliveredAt} is not null)`,
          read: sql<number>`count(*) filter (where ${campaignRecipients.readAt} is not null)`,
          failed: sql<number>`count(*) filter (where ${campaignRecipients.status} = 'failed')`,
          pending: sql<number>`count(*) filter (where ${campaignRecipients.status} = 'pending')`,
        })
        .from(campaignRecipients)
        .where(and(eq(campaignRecipients.campaignId, id), eq(campaignRecipients.tenantId, tenantId)));
      const events = await tx.select().from(campaignEvents).where(and(eq(campaignEvents.campaignId, id), eq(campaignEvents.tenantId, tenantId))).orderBy(desc(campaignEvents.createdAt)).limit(50);
      return { stats: stats ?? {}, events };
    });
  }

  /* ------------------------- Automatizaciones ------------------------ */

  async listAutomations(tenantId: string) {
    return withTenant(tenantId, (tx) => tx.select().from(automationWorkflows).where(eq(automationWorkflows.tenantId, tenantId)).orderBy(desc(automationWorkflows.createdAt)));
  }

  async createAutomation(tenantId: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [created] = await tx
        .insert(automationWorkflows)
        .values({ tenantId, name: input.name, trigger: input.trigger, conditions: input.conditions ?? {}, actions: input.actions, enabled: input.enabled ?? true })
        .returning();
      return created;
    });
  }

  async updateAutomation(tenantId: string, id: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [updated] = await tx.update(automationWorkflows).set({ ...input, updatedAt: new Date() }).where(and(eq(automationWorkflows.id, id), eq(automationWorkflows.tenantId, tenantId))).returning();
      if (!updated) throw new NotFoundException('Automatización no encontrada');
      return updated;
    });
  }

  async runAutomations(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const workflows = await tx.select().from(automationWorkflows).where(and(eq(automationWorkflows.tenantId, tenantId), eq(automationWorkflows.enabled, true)));
      let executed = 0;
      for (const workflow of workflows) {
        const trigger = workflow.trigger as any;
        if (trigger.type !== 'no_reply') continue;
        const days = Number(trigger.inactiveDays ?? 3);
        const cutoff = new Date(Date.now() - days * 86_400_000);
        const stale = await tx
          .select()
          .from(contacts)
          .where(and(eq(contacts.tenantId, tenantId), isNull(contacts.archivedAt), sql`${contacts.lastInteractionAt} < ${cutoff}`, ne(contacts.classification, 'cold')))
          .limit(500);
        for (const contact of stale) {
          const [execution] = await tx.insert(automationExecutions).values({ tenantId, workflowId: workflow.id, contactId: contact.id, status: 'running' }).returning();
          for (const action of workflow.actions as any[]) {
            if (action.type === 'update_classification') {
              await tx.update(contacts).set({ classification: action.value ?? 'cold', lastEvaluatedAt: new Date() }).where(eq(contacts.id, contact.id));
            } else if (action.type === 'create_task') {
              await tx.insert(tasks).values({ tenantId, contactId: contact.id, title: action.value ?? 'Seguimiento pendiente', dueAt: new Date(Date.now() + 86_400_000) });
            }
          }
          await tx.update(automationExecutions).set({ status: 'completed' }).where(eq(automationExecutions.id, execution.id));
          executed++;
        }
      }
      return { executed };
    });
  }

  async listTasks(tenantId: string) {
    return withTenant(tenantId, (tx) => tx.select().from(tasks).where(eq(tasks.tenantId, tenantId)).orderBy(desc(tasks.createdAt)).limit(200));
  }

  async listProducts(tenantId: string) {
    return withTenant(tenantId, (tx) => tx.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.name)));
  }

  async createProduct(tenantId: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [product] = await tx.insert(products).values({ tenantId, name: input.name, sku: input.sku, description: input.description, price: input.price != null ? String(input.price) : undefined, currency: input.currency ?? 'BOB' }).returning();
      return product;
    });
  }

  async listTeam(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const memberships = await tx.select({ userId: tenantMemberships.userId, roleKey: tenantMemberships.roleKey }).from(tenantMemberships).where(eq(tenantMemberships.tenantId, tenantId));
      const ids = memberships.map((m: any) => m.userId);
      if (!ids.length) return [];
      const rows = await tx.select({ id: users.id, email: users.email, fullName: users.fullName, status: users.status }).from(users).where(inArray(users.id, ids));
      return rows.map((row: any) => ({ ...row, role: memberships.find((m: any) => m.userId === row.id)?.roleKey }));
    });
  }

  async updateProduct(tenantId: string, id: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(products)
        .set({
          name: input.name,
          sku: input.sku,
          description: input.description,
          price: input.price != null ? String(input.price) : undefined,
          currency: input.currency,
          active: input.active,
          updatedAt: new Date(),
        })
        .where(and(eq(products.id, id), eq(products.tenantId, tenantId)))
        .returning();
      return updated;
    });
  }

  async deleteProduct(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      await tx.delete(products).where(and(eq(products.id, id), eq(products.tenantId, tenantId)));
      return { ok: true };
    });
  }
}
