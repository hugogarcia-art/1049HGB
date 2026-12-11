import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { aiAgentConfigs, contacts, conversations, mediaFiles, messages, notes, products, withTenant } from '@sr/database';

type AgentAction = {
  type: 'text' | 'image' | 'video' | 'audio' | 'document';
  text?: string;
  mediaId?: string;
  caption?: string;
  filename?: string;
  reason?: string;
};

type AgentDecision = {
  reply?: string;
  actions: AgentAction[];
  handoff?: boolean;
  markOptOut?: boolean;
};

type IncomingContext = {
  tenantId: string;
  contact: any;
  conversationId: string;
  incomingText: string;
  phoneNumberId: string;
};

function normalize(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function containsKeyword(text: string, keywords: string[]) {
  const t = normalize(text);
  return keywords.some((k) => t.includes(normalize(k)));
}

@Injectable()
export class AiAgentService {
  private readonly logger = new Logger(AiAgentService.name);

  private storageRoot() {
    return process.env.STORAGE_LOCAL_DIR ?? './.data/uploads';
  }

  async getConfig(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const [row] = await tx.select().from(aiAgentConfigs).where(eq(aiAgentConfigs.tenantId, tenantId)).limit(1);
      return (
        row ?? {
          tenantId,
          enabled: false,
          name: 'Agente de ventas IA',
          tone: 'amable y profesional',
          language: 'es',
          autoReplyEnabled: true,
          replyToFirstMessageOnly: false,
          requireOptIn: false,
          stopKeywords: ['stop', 'baja', 'salir', 'cancelar', 'no gracias'],
          handoffKeywords: ['humano', 'asesor', 'persona', 'agente'],
          allowedMediaIds: [],
          catalog: [],
          temperature: 30,
          maxRepliesPerConversation: 50,
        }
      );
    });
  }

  async upsertConfig(tenantId: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [existing] = await tx.select().from(aiAgentConfigs).where(eq(aiAgentConfigs.tenantId, tenantId)).limit(1);
      const values: any = {
        tenantId,
        enabled: input.enabled ?? existing?.enabled ?? false,
        name: input.name ?? existing?.name ?? 'Agente de ventas IA',
        businessName: input.businessName ?? existing?.businessName ?? null,
        businessDescription: input.businessDescription ?? existing?.businessDescription ?? null,
        salesGoal: input.salesGoal ?? existing?.salesGoal ?? null,
        tone: input.tone ?? existing?.tone ?? 'amable y profesional',
        language: input.language ?? existing?.language ?? 'es',
        instructions: input.instructions ?? existing?.instructions ?? null,
        welcomeMessage: input.welcomeMessage ?? existing?.welcomeMessage ?? null,
        fallbackMessage: input.fallbackMessage ?? existing?.fallbackMessage ?? null,
        handoffMessage: input.handoffMessage ?? existing?.handoffMessage ?? null,
        offHoursMessage: input.offHoursMessage ?? existing?.offHoursMessage ?? null,
        autoReplyEnabled: input.autoReplyEnabled ?? existing?.autoReplyEnabled ?? true,
        replyToFirstMessageOnly: input.replyToFirstMessageOnly ?? existing?.replyToFirstMessageOnly ?? false,
        requireOptIn: input.requireOptIn ?? existing?.requireOptIn ?? false,
        stopKeywords: input.stopKeywords ?? existing?.stopKeywords ?? ['stop', 'baja', 'salir', 'cancelar', 'no gracias'],
        handoffKeywords: input.handoffKeywords ?? existing?.handoffKeywords ?? ['humano', 'asesor', 'persona', 'agente'],
        allowedMediaIds: input.allowedMediaIds ?? existing?.allowedMediaIds ?? [],
        catalog: input.catalog ?? existing?.catalog ?? [],
        model: input.model ?? existing?.model ?? null,
        temperature: input.temperature ?? existing?.temperature ?? 30,
        maxRepliesPerConversation: input.maxRepliesPerConversation ?? existing?.maxRepliesPerConversation ?? 50,
        metadata: input.metadata ?? existing?.metadata ?? null,
        updatedAt: new Date(),
      };
      if (existing) {
        const [row] = await tx.update(aiAgentConfigs).set(values).where(eq(aiAgentConfigs.id, existing.id)).returning();
        return row;
      }
      const [row] = await tx.insert(aiAgentConfigs).values(values).returning();
      return row;
    });
  }

  async enqueueInboundReply(input: { tenantId: string; contactId: string; conversationId: string; phoneNumberId: string; incomingText: string; inboundMessageId?: string }) {
    const config = await this.getConfig(input.tenantId);
    if (!config.enabled || !config.autoReplyEnabled) return { enqueued: false, reason: 'disabled' };
    const payload = {
      contactId: input.contactId,
      conversationId: input.conversationId,
      phoneNumberId: input.phoneNumberId,
      incomingText: input.incomingText,
      inboundMessageId: input.inboundMessageId ?? null,
    };
    return withTenant(input.tenantId, async (tx) => {
      const { sql } = await import('drizzle-orm');
      await tx.execute(sql`
        INSERT INTO jobs (tenant_id, type, payload, status, run_at)
        VALUES (${input.tenantId}::uuid, 'ai.agent.reply', ${JSON.stringify(payload)}::jsonb, 'pending', now())
      `);
      return { enqueued: true };
    });
  }

  async buildDecision(ctx: IncomingContext): Promise<AgentDecision | null> {
    const config = await this.getConfig(ctx.tenantId);
    if (!config.enabled || !config.autoReplyEnabled) return null;

    const stopKeywords = Array.isArray(config.stopKeywords) ? config.stopKeywords : [];
    if (containsKeyword(ctx.incomingText, stopKeywords)) {
      return {
        reply: config.handoffMessage?.includes('baja')
          ? config.handoffMessage
          : 'Listo, te damos de baja. No recibirás más mensajes promocionales. Si deseas volver, responde ACTIVAR.',
        actions: [],
        markOptOut: true,
      };
    }

    const handoffKeywords = Array.isArray(config.handoffKeywords) ? config.handoffKeywords : [];
    if (containsKeyword(ctx.incomingText, handoffKeywords)) {
      return {
        reply: config.handoffMessage ?? 'Claro, te conecto con un asesor humano en breve.',
        actions: [],
        handoff: true,
      };
    }

    if (config.requireOptIn && ctx.contact?.consentStatus !== 'opted_in') {
      return {
        reply:
          config.welcomeMessage ??
          'Hola. Para continuar por WhatsApp necesito tu confirmación. Responde SI para recibir información y ofertas, o STOP para no recibir mensajes.',
        actions: [],
      };
    }

    const history = await withTenant(ctx.tenantId, (tx) =>
      tx
        .select({ direction: messages.direction, body: messages.body, type: messages.type, createdAt: messages.createdAt })
        .from(messages)
        .where(eq(messages.conversationId, ctx.conversationId))
        .orderBy(desc(messages.createdAt))
        .limit(12),
    );
    const outboundCount = history.filter((m: any) => m.direction === 'outbound').length;
    if (config.replyToFirstMessageOnly && outboundCount > 0) return null;
    if (outboundCount >= Number(config.maxRepliesPerConversation ?? 50)) {
      return { reply: config.handoffMessage ?? 'Te conectaré con un asesor para seguir ayudándote.', actions: [], handoff: true };
    }

    const productRows = await this.getProductsForAgent(ctx.tenantId);
    const allowedMedia = await this.getAllowedMedia(ctx.tenantId, config, productRows);
    const systemPrompt = this.buildSystemPrompt(config, ctx.contact, allowedMedia, productRows);
    const transcript = history
      .reverse()
      .map((m: any) => `${m.direction === 'inbound' ? 'Cliente' : 'Agente'}: ${m.body ?? `[${m.type}]`}`)
      .join('\n');

    const llm = await this.callLlm(systemPrompt, transcript, ctx.incomingText, config);
    if (llm) return this.sanitizeDecision(llm, allowedMedia, config);
    return { reply: config.fallbackMessage ?? 'Gracias por escribirnos. ¿Podrías contarme qué producto te interesa?', actions: [] };
  }

  private async getProductsForAgent(tenantId: string) {
    return withTenant(tenantId, (tx) =>
      tx.select().from(products).where(and(eq(products.tenantId, tenantId), eq(products.active, true), eq(products.aiEnabled, true))).orderBy(desc(products.updatedAt)).limit(100),
    );
  }

  private async getAllowedMedia(tenantId: string, config: any, productRows: any[] = []) {
    const ids = new Set<string>(Array.isArray(config.allowedMediaIds) ? config.allowedMediaIds : []);
    for (const p of productRows) for (const id of Array.isArray(p.mediaIds) ? p.mediaIds : []) ids.add(String(id));
    for (const p of Array.isArray(config.catalog) ? config.catalog : []) if (p?.mediaId) ids.add(String(p.mediaId));
    if (!ids.size) return [];
    const rows = await withTenant(tenantId, (tx) =>
      tx
        .select({ id: mediaFiles.id, filename: mediaFiles.filename, mimeType: mediaFiles.mimeType, kind: mediaFiles.kind, storageKey: mediaFiles.storageKey, sizeBytes: mediaFiles.sizeBytes })
        .from(mediaFiles)
        .where(and(eq(mediaFiles.tenantId, tenantId))),
    );
    return (rows as any[]).filter((r) => ids.has(r.id));
  }

  private buildSystemPrompt(config: any, contact: any, allowedMedia: any[], productRows: any[] = []) {
    const catalog = Array.isArray(config.catalog) ? config.catalog : [];
    const mediaList = allowedMedia.map((m) => `- ${m.id} | ${m.kind} | ${m.filename} | ${m.mimeType}`).join('\n');
    const catalogList = catalog
      .map((p: any) => `- ${p.name}${p.price ? ` (${p.price} ${p.currency ?? ''})` : ''}${p.description ? `: ${p.description}` : ''}${p.mediaId ? ` [mediaId:${p.mediaId}]` : ''}${p.url ? ` ${p.url}` : ''}`)
      .join('\n');
    const productList = productRows
      .map((p: any) => {
        const details = String(p.details ?? '').trim();
        const clipped = details.length > 60000 ? details.slice(0, 60000) + '…[detalle recortado]' : details;
        const mediaIds = Array.isArray(p.mediaIds) && p.mediaIds.length ? ` mediaIds=${p.mediaIds.join(',')}` : '';
        return `- PRODUCTO: ${p.name}${p.price ? ` | precio: ${p.price} ${p.currency ?? ''}` : ''}${p.sku ? ` | sku: ${p.sku}` : ''}\n  descripcion: ${p.description ?? ''}\n  detalles: ${clipped || '(sin detalles)'}${mediaIds}`;
      })
      .join('\n');

    return [
      `Eres ${config.name ?? 'un agente de ventas por WhatsApp'} de ${config.businessName ?? 'la empresa'}.`,
      `Idioma: ${config.language ?? 'es'}. Tono: ${config.tone ?? 'amable y profesional'}.`,
      config.businessDescription ? `Negocio: ${config.businessDescription}` : '',
      config.salesGoal ? `Objetivo de venta: ${config.salesGoal}` : '',
      config.instructions ? `Instrucciones: ${config.instructions}` : '',
      `Cliente: nombre=${contact?.name ?? 'desconocido'}, telefono=${contact?.phoneE164 ?? ''}, clasificacion=${contact?.classification ?? 'new'}, consentimiento=${contact?.consentStatus ?? 'unknown'}.`,
      'Reglas: responde corto y útil; ayuda a vender; no inventes precios/stock/promesas; pide datos necesarios para cerrar venta (nombre, ciudad, cantidad, variante).',
      'Si el cliente quiere comprar, guía al cierre con pasos claros. Si falta información, haz una pregunta a la vez.',
      'Usa la información de productos para responder preguntas y vender. Solo puedes enviar medios cuyos IDs estén en la lista permitida. No inventes IDs.',
      'Si un producto tiene mediaIds relevantes, puedes enviar uno cuando ayude a la venta (usa actions con type image/video/audio/document y mediaId).',
      'Responde SOLO JSON válido con forma: {"reply":"texto","actions":[{"type":"text|image|video|audio|document","mediaId":"uuid-opcional","caption":"opcional"}],"handoff":false,"markOptOut":false}.',
      productList ? `Productos disponibles (fuente de verdad):\n${productList}` : 'Productos disponibles: ninguno.',
      catalogList ? `Catálogo adicional:\n${catalogList}` : '',
      mediaList ? `Medios permitidos:\n${mediaList}` : 'Medios permitidos: ninguno.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private async callLlm(systemPrompt: string, transcript: string, incoming: string, config: any): Promise<AgentDecision | null> {
    const apiKey = (process.env.AI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim();
    if (!apiKey) return null;
    const model = config.model || process.env.AI_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const temperature = Math.max(0, Math.min(1, Number(config.temperature ?? 30) / 100));
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `Historial reciente:\n${transcript || '(sin historial)'}\n\nMensaje nuevo del cliente:\n${incoming}` },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`OpenAI ${res.status}`);
      const json: any = await res.json();
      const content = String(json?.choices?.[0]?.message?.content ?? '{}');
      return JSON.parse(content);
    } catch (error) {
      this.logger.warn(`AI agent fallback: ${(error as Error).message}`);
      return null;
    }
  }

  private sanitizeDecision(raw: AgentDecision, allowedMedia: any[], config: any): AgentDecision {
    const allowedIds = new Set(allowedMedia.map((m) => m.id));
    const actions: AgentAction[] = [];
    for (const action of Array.isArray(raw.actions) ? raw.actions : []) {
      if (!action || typeof action !== 'object') continue;
      if (action.type === 'text') {
        const text = typeof action.text === 'string' ? action.text.trim() : '';
        if (text) actions.push({ type: 'text', text: text.slice(0, 4000) });
        continue;
      }
      if (['image', 'video', 'audio', 'document'].includes(action.type)) {
        const mediaId = typeof action.mediaId === 'string' ? action.mediaId : '';
        if (!mediaId || !allowedIds.has(mediaId)) continue;
        actions.push({
          type: action.type,
          mediaId,
          caption: typeof action.caption === 'string' ? action.caption.slice(0, 1000) : undefined,
          filename: typeof action.filename === 'string' ? action.filename.slice(0, 255) : undefined,
        });
      }
    }
    const reply = typeof raw.reply === 'string' ? raw.reply.trim().slice(0, 4000) : '';
    return {
      reply: reply || (config.fallbackMessage ?? undefined),
      actions: actions.slice(0, 3),
      handoff: Boolean(raw.handoff),
      markOptOut: Boolean(raw.markOptOut),
    };
  }

  async preview(tenantId: string, input: { message: string; contactName?: string }) {
    const config = await this.getConfig(tenantId);
    const fakeContact = {
      id: 'preview',
      name: input.contactName || 'Cliente de prueba',
      phoneE164: '+00000000000',
      classification: 'new',
      consentStatus: config.requireOptIn ? 'unknown' : 'opted_in',
    };
    // Reutiliza la lógica real pero sin conversación persistida: se arma historial vacío.
    // Para preview forzamos evaluación directa.
    const productRows = await this.getProductsForAgent(tenantId);
    const allowedMedia = await this.getAllowedMedia(tenantId, config, productRows);
    const systemPrompt = this.buildSystemPrompt(config, fakeContact, allowedMedia, productRows);
    const llm = await this.callLlm(systemPrompt, '', input.message, config);
    const decision = llm
      ? this.sanitizeDecision(llm, allowedMedia, config)
      : { reply: config.fallbackMessage ?? 'Gracias por escribirnos. ¿Podrías contarme qué producto te interesa?', actions: [] as AgentAction[] };
    return {
      ok: true,
      configured: Boolean((process.env.AI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim()),
      decision,
      used: {
        products: productRows.length,
        allowedMedia: allowedMedia.length,
      },
      note: (process.env.AI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim()
        ? 'Respuesta generada por IA (o fallback si el modelo falló). No se envió a WhatsApp.'
        : 'No hay AI_API_KEY/OPENAI_API_KEY configurada: se devolvió fallback. No se envió a WhatsApp.',
    };
  }


  async getMediaForSend(tenantId: string, mediaId: string) {
    const [media] = await withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, mediaId))).limit(1));
    if (!media) throw new ServiceUnavailableException('Archivo multimedia no encontrado para el agente');
    const buffer = await readFile(path.join(this.storageRoot(), media.storageKey));
    return { media, buffer };
  }
}
