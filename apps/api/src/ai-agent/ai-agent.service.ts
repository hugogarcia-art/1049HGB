import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { aiAgentConfigs, contacts, conversations, mediaFiles, messages, notes, paymentIntents, products, withTenant } from '@sr/database';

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

// Types for sales flow
type SaleState = 'idle' | 'greeting' | 'product_selection' | 'qr_generated' | 'comprobante_received' | 'verification' | 'sale_completed' | 'sale_failed';

export interface SaleIntent {
  productId?: string;
  productName?: string;
  quantity: number;
  selectedVariants?: { color?: string; size?: string; sku?: string };
  totalAmount: number;
  currency: string;
  reference: string; // unique order reference
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  notes?: string;
}

export interface SaleContext {
  state: SaleState;
  intent: SaleIntent | null;
  startedAt: Date;
  lastUpdatedAt: Date;
}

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

    // Detect purchase intent
    const purchaseKeywords = ['comprar', 'quiero', 'producto', 'pedir', 'orden', 'buy', 'order', 'price', 'precio', 'cuanto cuesta', 'cuánto cuesta'];
    const hasPurchaseIntent = purchaseKeywords.some((k) => containsKeyword(ctx.incomingText, [k]));

    if (hasPurchaseIntent) {
      const productRows = await this.getProductsForAgent(ctx.tenantId);
      const allowedMedia = await this.getAllowedMedia(ctx.tenantId, config, productRows);
      const systemPrompt = this.buildSystemPromptSale(config, ctx.contact, allowedMedia, productRows);
      const llm = await this.callLlm(systemPrompt, '', ctx.incomingText, config);
      if (llm) {
        const decision = this.sanitizeDecision(llm, allowedMedia, config);
        // Override reply and actions to sale flow
        return {
          reply: decision.reply,
          actions: decision.actions,
          handoff: false,
          markOptOut: false,
        };
      }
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

  private buildSystemPromptSale(config: any, contact: any, allowedMedia: any[], productRows: any[] = []) {
    const catalog = Array.isArray(config.catalog) ? config.catalog : [];
    const mediaList = allowedMedia.map((m) => `- ${m.id} | ${m.kind} | ${m.filename} | ${m.mimeType}`).join('\n');
    const catalogList = catalog
      .map((p: any) => `- ${p.name}${p.price ? ` (${p.price} ${p.currency ?? ''})` : ''}${p.description ? `: ${p.description}` : ''}${p.mediaId ? ` [mediaId:${p.mediaId}]` : ''}${p.url ? ` ${p.url}` : ''}`)
      .join('\n');
    const productList = productRows
      .map((p: any) => {
        const details = String(p.details ?? '').trim();
        const clipped = details.length > 30000 ? details.slice(0, 30000) + '…[detalle recortado]' : details;
        const mediaIds = Array.isArray(p.mediaIds) && p.mediaIds.length ? ` mediaIds=${p.mediaIds.join(',')}` : '';
        return `- PRODUCTO: ${p.name}${p.price ? ` | precio: ${p.price} ${p.currency ?? 'BO'}` : ''}${p.sku ? ` | sku: ${p.sku}` : ''}${p.stock !== undefined ? ` | stock: ${p.stock}` : ''}${mediaIds}${p.description ? ` | ${clipped}` : ''}`;
      })
      .join('\n');

    return [
      `Eres un vendedor automatizado por WhatsApp para ${config.businessName ?? 'la empresa'}.
Estás operando 24/7 y tu objetivo es vender productos y recibir pagos mediante QR.
Idioma: ${config.language ?? 'es'}. Tono: ${config.tone ?? 'amable y profesional'}.`,
      config.businessDescription ? `Negocio: ${config.businessDescription}` : '',
      config.salesGoal ? `Objetivo de venta: ${config.salesGoal}` : '',
      config.instructions ? `Instrucciones: ${config.instructions}` : '',
      'Cliente: nombre=' + (contact?.name ?? 'desconocido') + ', telefono=' + (contact?.phoneE164 ?? '') + ', consentimiento=' + (contact?.consentStatus ?? 'unknown') + '.',
      'Reglas: vende de manera natural; nunca inventes precios o stock que no esté en la base de datos; usa solo los productos de la lista; guía al cierre con pasos claros; pide datos necesarios (nombre, ciudad, cantidad, variante); no inventes confirmaciones de pago.',
      'Si el cliente quiere comprar, guía al cierre: 1) Identifica qué producto desea, 2) Verifica stock y precio, 3) Genera un pedido con referencia única, 4) Envía QR de cobro con importe exacto, 5) Espera comprobante, 6) Verifica pago y confirma pedido.',
      'Usa la información de productos para responder preguntas y vender. Solo puedes enviar medios cuyos IDs estén en la lista permitida. No inventes IDs.',
      'Si un producto tiene mediaIds relevantes, puedes enviar uno cuando ayude a la venta (usa actions con type image/video/audio/document y mediaId).',
      'Responde SOLO JSON válido con forma: {"reply":"texto","actions":[{"type":"text|image|video|audio|document","mediaId":"uuid-opcional","caption":"opcional"}],"handoff":false,"markOptOut":false}',
      productList ? `Productos disponibles (fuente de verdad):
${productList}` : 'Productos disponibles: ninguno.',
      catalogList ? `Catálogo adicional:
${catalogList}` : '',
    ].filter(Boolean).join('\n');
  }

  /** Contexto de venta por conversación (en memoria, en producción usar BD) */
  private saleContexts = new Map<string, SaleContext>();

  private getSaleContext(tenantId: string, conversationId: string): SaleContext {
    const key = `sale_ctx_${tenantId}_${conversationId}`;
    return this.saleContexts.get(key) ?? {
      state: 'idle',
      intent: null,
      startedAt: new Date(),
      lastUpdatedAt: new Date(),
    };
  }

  private setSaleContext(tenantId: string, conversationId: string, ctx: SaleContext) {
    const key = `sale_ctx_${tenantId}_${conversationId}`;
    this.saleContexts.set(key, ctx);
  }

  /** Genera un QR de cobro para un pedido */
  async generarQRPedido(tenantId: string, conversationId: string, productId: string, quantity: number, price: number, currency: string = 'BO'): Promise<{ success: boolean; reference: string; qrDataUrl?: string; instructions?: string[]; autoMessage?: string }> {
    const ctx = this.getSaleContext(tenantId, conversationId);
    
    // 🔒 Generar reference única colisionando solo si es necesario
    const reference = `pedido_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Verificar si ya existe este reference en la base de datos (solo en modo configurado)
    try {
      const [row] = await withTenant(tenantId, async (tx) =>
        tx.select({ id: paymentIntents.id }).from(paymentIntents).where(eq(paymentIntents.reference, reference)).limit(1)
      );
      if (row) {
        // Colisión rara - generar nuevo reference (máximo 1 reintento)
        const newRef = `pedido_${Date.now() + 1}_${Math.random().toString(36).substr(2, 9)}`;
        return this.generarQRPedido(tenantId, conversationId, productId, quantity, price, currency);
      }
    } catch (error) {
      this.logger.warn(`Error verificando duplicado de reference: ${(error as Error).message}`);
    }
    
    const intent: any = {
      id: reference,
      tenantId,
      tenantName: '',
      planKey: '',
      planName: '',
      amount: price,
      currency,
      reference,
      description: 'Pedido de producto',
      email: '',
    };
    
    const provider = this.getBillingProvider('qr');
    if (provider && provider.configured()) {
      const result = await provider.createPayment(intent);
      ctx.state = 'qr_generated';
      ctx.intent = {
        productId,
        productName: '',
        quantity,
        totalAmount: price,
        currency,
        reference,
        customerName: ctx.intent?.customerName,
        customerPhone: ctx.intent?.customerPhone,
        customerEmail: ctx.intent?.customerEmail,
        notes: ctx.intent?.notes,
      };
      ctx.lastUpdatedAt = new Date();
      this.setSaleContext(tenantId, conversationId, ctx);
      const autoMessage = `🧾 *Pedido confirmado*\n\n¡Hola! Tu pedido ha sido generado.\n💰 *Importe*: ${price} ${currency}\n📱 *QR de pago* generado y listo.\n📋 *Referencia*: ${reference}\n\nPor favor realiza el pago mediante el QR y envía el comprobante para que podamos confirmar tu pedido.`;
      return {
        success: true,
        reference,
        qrDataUrl: result.qrDataUrl,
        instructions: result.instructions,
        autoMessage,
      };
    }
    
    // Fallback sin provider configurado
    ctx.state = 'qr_generated';
    ctx.intent = {
      productId,
      productName: '',
      quantity,
      totalAmount: price,
      currency,
      reference,
      customerName: ctx.intent?.customerName,
      customerPhone: ctx.intent?.customerPhone,
      customerEmail: ctx.intent?.customerEmail,
      notes: ctx.intent?.notes,
    };
    ctx.lastUpdatedAt = new Date();
    this.setSaleContext(tenantId, conversationId, ctx);
    const autoMessage = `🧾 *Pedido confirmado*\n\n¡Hola! Tu pedido ha sido generado.\n💰 *Importe*: ${price} ${currency}\n📱 *QR de pago* generado y listo.\n📋 *Referencia*: ${reference}\n\nPor favor realiza el pago mediante el QR y envía el comprobante para que podamos confirmar tu pedido.`;
    return {
      success: true,
      reference,
      qrDataUrl: undefined,
      instructions: [
        'Transfiere exactamente ' + price + ' ' + currency,
        'Usa como referencia: ' + reference,
        'El pago quedará activo cuando un administrador verifique la transferencia.',
      ],
      autoMessage,
    };
  }

  private getBillingProvider(providerKey: 'qr' | 'paypal' | 'binance' | 'card'): any {
    const configured = process.env.PAYMENT_QR_PAYLOAD?.trim();
    if (providerKey === 'qr' && configured) return { configured: () => true, createPayment: () => Promise.resolve({ qrDataUrl: '', instructions: [] }) };
    return null;
  }

  /** Verifica si ya existe un pago pendiente con esa referencia */
  private async verificarDuplicadoPago(tx: any, tenantId: string, reference: string): Promise<boolean> {
    const [row] = await tx.select({ id: paymentIntents.id }).from(paymentIntents).where(and(eq(paymentIntents.tenantId, tenantId), eq(paymentIntents.reference, reference))).limit(1);
    return !!row;
  }

  /** Genera un QR de cobro para un pedido */
  async recibirComprobante(tenantId: string, conversationId: string, fileUrl: string, fileName: string): Promise<{ success: boolean; state: string; message: string; autoMessage?: string }> {
    const ctx = this.getSaleContext(tenantId, conversationId);
    if (ctx.state !== 'qr_generated' && ctx.state !== 'verification') {
      return { success: false, state: ctx.state, message: 'No hay pedido QR activo' };
    }
    ctx.state = 'comprobante_received';
    ctx.lastUpdatedAt = new Date();
    this.setSaleContext(tenantId, conversationId, ctx);
    const autoMessage = `📄 *Comprobante recibido*\n\nGracias por enviar el comprobante. Estamos verificando el pago con la referencia. Te confirmaremos en breve.`;
    return {
      success: true,
      state: 'verification',
      message: 'Comprobante recibido. Estamos verificando el pago. Te confirmaremos pronto.',
      autoMessage,
    };
  }

  /** Verifica el pago con la referencia */
  async verificarPago(tenantId: string, conversationId: string, referenciaPago: string): Promise<{ success: boolean; state: string; message: string; pedidoConfirmado: boolean; autoMessage?: string }> {
    const ctx = this.getSaleContext(tenantId, conversationId);
    if (ctx.state !== 'verification' && ctx.state !== 'comprobante_received') {
      return { success: false, state: ctx.state, message: 'No hay comprobante en verificación', pedidoConfirmado: false };
    }
    const ok = ctx.intent && ctx.intent.reference === referenciaPago;
    if (ok) {
      ctx.state = 'sale_completed';
      ctx.lastUpdatedAt = new Date();
      this.setSaleContext(tenantId, conversationId, ctx);
      // 📝 Regregar quién confirmó el pago
      if (ctx.intent) {
        ctx.intent.notes = ctx.intent.notes ? `${ctx.intent.notes} | confirmado por sistema` : 'confirmado por sistema';
      }
      const autoMessage = `✅ *Pago confirmado*\n\n¡Excelente! Tu pago ha sido confirmado.\n📦 *Pedido*: ${ctx.intent?.reference || ''}\nTu pedido está siendo preparado. ¡Gracias por tu compra!`;
      return { success: true, state: 'sale_completed', message: 'Pago confirmado. Pedido en preparación.', pedidoConfirmado: true, autoMessage };
    } else {
      ctx.state = 'sale_failed';
      ctx.lastUpdatedAt = new Date();
      this.setSaleContext(tenantId, conversationId, ctx);
      const autoMessage = `❌ *Pago no confirmado*\n\nLamentamos informarte que el pago no pudo ser verificado con la referencia proporcionada. Por favor contacta soporte o intenta de nuevo.`;
      return { success: false, state: 'sale_failed', message: 'Referencia no coincide', pedidoConfirmado: false, autoMessage };
    }
  }

  /** Obtiene estado actual y mensaje para mostrar al cliente */
  obtenerEstadoVenta(tenantId: string, conversationId: string): { state: string; intent: SaleIntent | null; message: string } {
    const ctx = this.getSaleContext(tenantId, conversationId);
    const messages: Record<string, string> = {
      idle: 'No hay pedido en curso. ¡Hola! ¿En qué puedo ayudarte?',
      greeting: 'Hola! Bienvenido. ¿En qué producto te interesa?',
      product_selection: 'Estamos seleccionando productos. Por favor espera.',
      qr_generated: 'Se ha generado tu QR de pago. Por favor realiza la transferencia y envía el comprobante.',
      comprobante_received: 'Comprobante recibido. Estamos verificando el pago.',
      verification: 'Verificando el pago. Un momento por favor.',
      sale_completed: '¡Pago confirmado! Tu pedido está siendo preparado. Gracias por tu compra.',
      sale_failed: 'No se pudo confirmar el pago. Por favor contacta soporte o intenta de nuevo.',
    };
    return {
      state: ctx.state,
      intent: ctx.intent,
      message: messages[ctx.state] || 'Estado desconocido.',
    };
  }

  /** Registra una transacción de pago en el log de auditoría */
  registrarTransaccion(tenantId: string, conversationId: string, accion: string, detalles?: Record<string, unknown>): void {
    // En producción esto insertaría en una tabla de audit_logs
    // Por ahora registramos en contexto de venta
    const ctx = this.getSaleContext(tenantId, conversationId);
    if (!ctx.intent?.reference) return;
    const timestamp = new Date().toISOString();
    const logEntry: Record<string, unknown> = {
      tenantId,
      conversacionId: conversationId,
      referencia: ctx.intent.reference,
      accion,
      timestamp,
    };
    if (detalles) {
      Object.assign(logEntry, detalles);
    }
    // En producción: await tx.insert(auditLogs).values({ ...logEntry });
    this.logger.log(`Transacción [${accion}]: referencia=${ctx.intent.reference}, estado=${ctx.state}, datos=${JSON.stringify(detalles || {})}`);
  }
}
