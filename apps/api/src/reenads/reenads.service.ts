import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
  adCampaignVariants,
  adCampaigns,
  adPixelConfigs,
  adPublications,
  adStrategyAdsets,
  adVariantCopies,
  mediaFiles,
  tenants,
  withPlatform,
  withTenant,
} from '@sr/database';
import { MetaSocialService } from '../social/meta-social.service';

type SavePixelInput = { provider?: string; pixelId?: string; pixelCode?: string; isActive?: boolean };
type GenerateCampaignInput = { prompt: string; imageMediaId?: string; imageUrl?: string; name?: string; objective?: string; targetUrl?: string; cta?: string; audience?: Record<string, unknown>; budget?: Record<string, unknown> };
type PublishInput = { adAccountId?: string; pageId?: string; publishToMeta?: boolean; strategyId?: string; variantId?: string };

function cleanText(value: unknown, max = 4000) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}

function extractPixelId(pixelCode?: string | null) {
  if (!pixelCode) return undefined;
  const patterns = [/fbq\('init',\s*'(\d+)'/i, /pixel_id[=:]\s*['"]?(\d+)/i, /"pixelId"\s*:\s*"(\d+)"/i, /\b(\d{10,20})\b/];
  for (const p of patterns) { const m = pixelCode.match(p); if (m?.[1]) return m[1]; }
  return undefined;
}

const STRATEGY_PRESETS = [
  { key: 'broad', label: 'Amplio / Descubrimiento', optimizationGoal: 'LINK_CLICKS', billingEvent: 'IMPRESSIONS', audience: { geo_locations: { countries: ['BO'] } } },
  { key: 'interest', label: 'Intereses / Intención', optimizationGoal: 'LINK_CLICKS', billingEvent: 'IMPRESSIONS', audience: { geo_locations: { countries: ['BO'] }, age_min: 18, age_max: 45 } },
  { key: 'lookalike', label: 'Similar / Retargeting suave', optimizationGoal: 'LANDING_PAGE_VIEWS', billingEvent: 'IMPRESSIONS', audience: { geo_locations: { countries: ['BO'] } } },
];

@Injectable()
export class ReenAdsService {
  private readonly logger = new Logger(ReenAdsService.name);
  constructor(private readonly meta: MetaSocialService) {}

  private signMediaToken(tenantId: string, mediaId: string) {
    const secret = process.env.TOKEN_ENCRYPTION_KEY ?? process.env.JWT_SECRET ?? 'reenads-dev-secret';
    return createHash('sha256').update(`${tenantId}:${mediaId}:${secret}`).digest('hex');
  }

  private publicMediaUrl(tenantId: string, mediaId: string) {
    const base = (process.env.API_PUBLIC_URL ?? process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
    return `${base}/api/reenads/public/media/${tenantId}/${mediaId}?token=${this.signMediaToken(tenantId, mediaId)}`;
  }

  private storageRoot() { return process.env.STORAGE_LOCAL_DIR ?? './.data/uploads'; }

  async getPublicMedia(tenantId: string, mediaId: string, token: string) {
    const expected = this.signMediaToken(tenantId, mediaId);
    if (!token || token !== expected) throw new BadRequestException('Token de media inválido');
    return withTenant(tenantId, async (tx) => {
      const [media] = await tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, mediaId))).limit(1);
      if (!media) throw new NotFoundException('Media no encontrada');
      const buffer = await readFile(path.join(this.storageRoot(), media.storageKey));
      return { buffer, mimeType: media.mimeType, filename: media.filename };
    });
  }

  async getPixelConfig(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const [config] = await tx.select().from(adPixelConfigs).where(eq(adPixelConfigs.tenantId, tenantId)).limit(1);
      return config ?? { tenantId, provider: 'meta', pixelId: null, pixelCode: null, isActive: false };
    });
  }

  async savePixelConfig(tenantId: string, input: SavePixelInput) {
    const provider = cleanText(input.provider, 30) ?? 'meta';
    const pixelCode = cleanText(input.pixelCode, 20_000);
    const pixelId = cleanText(input.pixelId, 64) ?? extractPixelId(pixelCode);
    if (!pixelCode && !pixelId) throw new BadRequestException('Debes enviar pixelId o pixelCode');
    return withTenant(tenantId, async (tx) => {
      const [existing] = await tx.select().from(adPixelConfigs).where(and(eq(adPixelConfigs.tenantId, tenantId), eq(adPixelConfigs.provider, provider))).limit(1);
      const values = { tenantId, provider, pixelId: pixelId ?? null, pixelCode: pixelCode ?? null, isActive: input.isActive ?? true, updatedAt: new Date(), metadata: { ...(existing?.metadata ?? {}), updatedVia: 'reenads' } };
      if (existing) { const [u] = await tx.update(adPixelConfigs).set(values).where(eq(adPixelConfigs.id, existing.id)).returning(); return u; }
      const [c] = await tx.insert(adPixelConfigs).values(values).returning(); return c;
    });
  }

  private async resolveImage(tenantId: string, imageMediaId?: string, imageUrl?: string) {
    if (imageMediaId) {
      const [media] = await withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, imageMediaId))).limit(1));
      if (!media) throw new NotFoundException('Imagen no encontrada');
      return { imageMediaId: media.id, imageUrl: this.publicMediaUrl(tenantId, media.id), media };
    }
    if (imageUrl) return { imageMediaId: null, imageUrl: cleanText(imageUrl, 2000) ?? null, media: null };
    return { imageMediaId: null, imageUrl: null, media: null };
  }

  private fallbackGeneration(prompt: string) {
    const base = cleanText(prompt, 120) ?? 'Campaña ReenAds';
    const ctas = ['SHOP_NOW', 'LEARN_MORE', 'SIGN_UP', 'CONTACT_US', 'WHATSAPP_MESSAGE'];
    const variants = Array.from({ length: 5 }, (_, i) => {
      const angle = ['Beneficio principal', 'Prueba social', 'Urgencia ética', 'Solución al problema', 'Oferta/valor'][i];
      const headline = `${base.slice(0, 28)} ${i + 1}`.slice(0, 40);
      const primary = `${angle}: ${base}. Descubre más y da el siguiente paso hoy.`.slice(0, 125);
      const desc = angle.slice(0, 30);
      const cta = ctas[i] ?? 'LEARN_MORE';
      const copies = Array.from({ length: 5 }, (_, j) => ({
        headline: `${headline.slice(0, 32)} C${j + 1}`.slice(0, 40),
        primaryText: `${primary.slice(0, 90)} Opción ${j + 1}.`.slice(0, 125),
        description: `${desc.slice(0, 20)} ${j + 1}`.slice(0, 30),
        cta,
        isSelected: j === 0,
      }));
      return { name: `Variante ${i + 1}`, angle, headline, primaryText: primary, description: desc, cta, copies };
    });
    return { name: base.slice(0, 80), variants };
  }

  private async generateWithAi(prompt: string) {
    const apiKey = (process.env.AI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim();
    const fallback = this.fallbackGeneration(prompt);
    if (!apiKey) return { ...fallback, generatedByAi: false };
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: process.env.AI_MODEL ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Eres experto en Meta Ads. Responde SOLO JSON válido con forma: {"name":"...","variants":[{"name":"...","angle":"...","headline":"max40","primaryText":"max125","description":"max30","cta":"LEARN_MORE|SHOP_NOW|SIGN_UP|CONTACT_US|WHATSAPP_MESSAGE","copies":[{"headline":"max40","primaryText":"max125","description":"max30","cta":"...","isSelected":true/false}]}]}. Deben ser exactamente 5 variantes y cada variante exactamente 5 copies. No inventes precios, descuentos ni promesas falsas.' },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`OpenAI ${res.status}`);
      const json: any = await res.json();
      const parsed = JSON.parse(String(json?.choices?.[0]?.message?.content ?? '{}'));
      const variantsRaw = Array.isArray(parsed.variants) ? parsed.variants : [];
      const variants = Array.from({ length: 5 }, (_, i) => {
        const v = variantsRaw[i] ?? {};
        const fb = fallback.variants[i];
        const copiesRaw = Array.isArray(v.copies) ? v.copies : [];
        const copies = Array.from({ length: 5 }, (_, j) => {
          const c = copiesRaw[j] ?? {};
          const fbc = fb.copies[j];
          return {
            headline: cleanText(c.headline, 40) ?? fbc.headline,
            primaryText: cleanText(c.primaryText, 125) ?? fbc.primaryText,
            description: cleanText(c.description, 30) ?? fbc.description,
            cta: cleanText(c.cta, 40) ?? fbc.cta,
            isSelected: j === 0,
          };
        });
        return {
          name: cleanText(v.name, 80) ?? fb.name,
          angle: cleanText(v.angle, 120) ?? fb.angle,
          headline: cleanText(v.headline, 40) ?? fb.headline,
          primaryText: cleanText(v.primaryText, 125) ?? fb.primaryText,
          description: cleanText(v.description, 30) ?? fb.description,
          cta: cleanText(v.cta, 40) ?? fb.cta,
          copies,
        };
      });
      return { name: cleanText(parsed.name, 120) ?? fallback.name, variants, generatedByAi: true };
    } catch (error) {
      this.logger.warn(`AI ReenAds fallback: ${(error as Error).message}`);
      return { ...fallback, generatedByAi: false };
    }
  }

  async generateCampaign(tenantId: string, actorId: string, input: GenerateCampaignInput) {
    const prompt = cleanText(input.prompt, 4000);
    if (!prompt) throw new BadRequestException('prompt es requerido');
    const image = await this.resolveImage(tenantId, input.imageMediaId, input.imageUrl);
    if (!image.imageUrl) throw new BadRequestException('Debes enviar imageMediaId o imageUrl');
    const ai = await this.generateWithAi(prompt);
    const targetUrl = cleanText(input.targetUrl, 2000) ?? null;

    return withTenant(tenantId, async (tx) => {
      const [campaign] = await tx.insert(adCampaigns).values({
        tenantId, name: cleanText(input.name, 120) ?? ai.name, status: 'draft', platform: 'meta',
        objective: cleanText(input.objective, 60) ?? 'OUTCOME_TRAFFIC', prompt, imageMediaId: image.imageMediaId, imageUrl: image.imageUrl,
        headline: ai.variants[0]?.headline, primaryText: ai.variants[0]?.primaryText, description: ai.variants[0]?.description,
        cta: cleanText(input.cta, 40) ?? ai.variants[0]?.cta ?? 'LEARN_MORE', targetUrl, audience: input.audience ?? null, budget: input.budget ?? { dailyBudget: 50, currency: 'BOB' },
        generatedByAi: ai.generatedByAi, createdBy: actorId, metadata: { generatedAt: new Date().toISOString(), source: 'reenads_v2' },
      }).returning();

      for (let i = 0; i < ai.variants.length; i++) {
        const v = ai.variants[i];
        const [variant] = await tx.insert(adCampaignVariants).values({
          tenantId, campaignId: campaign.id, sortOrder: i, name: v.name ?? `Variante ${i + 1}`, angle: v.angle ?? null,
          headline: v.headline ?? null, primaryText: v.primaryText ?? null, description: v.description ?? null, cta: v.cta ?? 'LEARN_MORE',
          imageMediaId: image.imageMediaId, imageUrl: image.imageUrl, targetUrl, status: 'draft',
        }).returning();
        for (let j = 0; j < (v.copies ?? []).length; j++) {
          const c = v.copies![j];
          await tx.insert(adVariantCopies).values({
            tenantId, campaignId: campaign.id, variantId: variant.id, sortOrder: j,
            headline: c.headline ?? null, primaryText: c.primaryText ?? null, description: c.description ?? null, cta: c.cta ?? 'LEARN_MORE', isSelected: Boolean(c.isSelected),
          });
        }
      }
      return this.getCampaign(tenantId, campaign.id);
    });
  }

  async listCampaigns(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const rows = await tx.select().from(adCampaigns).where(eq(adCampaigns.tenantId, tenantId)).orderBy(desc(adCampaigns.createdAt)).limit(100);
      return Promise.all(rows.map((r: any) => this.getCampaign(tenantId, r.id)));
    });
  }

  async getCampaign(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [campaign] = await tx.select().from(adCampaigns).where(and(eq(adCampaigns.tenantId, tenantId), eq(adCampaigns.id, id))).limit(1);
      if (!campaign) throw new NotFoundException('Campaña no encontrada');
      const variants = await tx.select().from(adCampaignVariants).where(and(eq(adCampaignVariants.tenantId, tenantId), eq(adCampaignVariants.campaignId, id))).orderBy(asc(adCampaignVariants.sortOrder));
      const copies = await tx.select().from(adVariantCopies).where(and(eq(adVariantCopies.tenantId, tenantId), eq(adVariantCopies.campaignId, id))).orderBy(asc(adVariantCopies.sortOrder));
      const strategies = await tx.select().from(adStrategyAdsets).where(and(eq(adStrategyAdsets.tenantId, tenantId), eq(adStrategyAdsets.campaignId, id))).orderBy(desc(adStrategyAdsets.createdAt));
      const publications = await tx.select().from(adPublications).where(and(eq(adPublications.tenantId, tenantId), eq(adPublications.campaignId, id))).orderBy(desc(adPublications.createdAt)).limit(50);
      const variantsWithCopies = variants.map((v: any) => ({ ...v, copies: copies.filter((c: any) => c.variantId === v.id) }));
      return { ...campaign, variants: variantsWithCopies, strategies, publications };
    });
  }

  async updateCampaign(tenantId: string, id: string, input: any) {
    const current = await this.getCampaign(tenantId, id);
    return withTenant(tenantId, async (tx) => {
      await tx.update(adCampaigns).set({
        name: cleanText(input.name, 120) ?? current.name,
        status: cleanText(input.status, 40) ?? current.status,
        objective: cleanText(input.objective, 60) ?? current.objective,
        prompt: cleanText(input.prompt, 4000) ?? current.prompt,
        headline: cleanText(input.headline, 255) ?? current.headline,
        primaryText: cleanText(input.primaryText, 2000) ?? current.primaryText,
        description: cleanText(input.description, 500) ?? current.description,
        cta: cleanText(input.cta, 40) ?? current.cta,
        targetUrl: input.targetUrl === null ? null : (cleanText(input.targetUrl, 2000) ?? current.targetUrl),
        audience: input.audience ?? current.audience,
        budget: input.budget ?? current.budget,
        updatedAt: new Date(),
      }).where(and(eq(adCampaigns.id, id), eq(adCampaigns.tenantId, tenantId)));

      for (const v of input.variants ?? []) {
        if (!v.id) continue;
        await tx.update(adCampaignVariants).set({
          name: cleanText(v.name, 120), angle: cleanText(v.angle, 120), headline: cleanText(v.headline, 255), primaryText: cleanText(v.primaryText, 2000),
          description: cleanText(v.description, 500), cta: cleanText(v.cta, 40), targetUrl: v.targetUrl === null ? null : cleanText(v.targetUrl, 2000),
          status: cleanText(v.status, 40), updatedAt: new Date(),
        }).where(and(eq(adCampaignVariants.id, v.id), eq(adCampaignVariants.campaignId, id), eq(adCampaignVariants.tenantId, tenantId)));
        for (const c of v.copies ?? []) {
          if (!c.id) continue;
          await tx.update(adVariantCopies).set({
            headline: cleanText(c.headline, 255), primaryText: cleanText(c.primaryText, 2000), description: cleanText(c.description, 500),
            cta: cleanText(c.cta, 40), isSelected: typeof c.isSelected === 'boolean' ? c.isSelected : undefined, updatedAt: new Date(),
          }).where(and(eq(adVariantCopies.id, c.id), eq(adVariantCopies.variantId, v.id), eq(adVariantCopies.tenantId, tenantId)));
        }
      }
      for (const s of input.strategies ?? []) {
        if (!s.id) continue;
        await tx.update(adStrategyAdsets).set({
          name: cleanText(s.name, 120), status: cleanText(s.status, 40), audience: s.audience, budget: s.budget, placements: s.placements,
          optimizationGoal: cleanText(s.optimizationGoal, 80), billingEvent: cleanText(s.billingEvent, 80), updatedAt: new Date(),
        }).where(and(eq(adStrategyAdsets.id, s.id), eq(adStrategyAdsets.campaignId, id), eq(adStrategyAdsets.tenantId, tenantId)));
      }
      return this.getCampaign(tenantId, id);
    });
  }

  async createStrategyDrafts(tenantId: string, campaignId: string, variantId?: string) {
    const campaign = await this.getCampaign(tenantId, campaignId);
    const variants = campaign.variants ?? [];
    const targets = variantId ? variants.filter((v: any) => v.id === variantId) : variants;
    if (!targets.length) throw new NotFoundException('No hay variantes para crear estrategias');
    return withTenant(tenantId, async (tx) => {
      const created: any[] = [];
      for (const variant of targets) {
        for (const preset of STRATEGY_PRESETS) {
          const name = `${variant.name} - ${preset.label}`;
          const [existing] = await tx.select().from(adStrategyAdsets).where(and(eq(adStrategyAdsets.tenantId, tenantId), eq(adStrategyAdsets.campaignId, campaignId), eq(adStrategyAdsets.variantId, variant.id), eq(adStrategyAdsets.strategyKey, preset.key))).limit(1);
          const values = {
            tenantId, campaignId, variantId: variant.id, name, strategyKey: preset.key, strategyLabel: preset.label,
            status: 'draft_ready', audience: preset.audience, budget: campaign.budget ?? { dailyBudget: 50, currency: 'BOB' },
            placements: { publisher_platforms: ['facebook'], facebook_positions: ['feed', 'story', 'reels'] },
            optimizationGoal: preset.optimizationGoal, billingEvent: preset.billingEvent, publishError: null, updatedAt: new Date(),
            metadata: { createdFrom: 'reenads_strategy_builder' },
          };
          if (existing) { const [u] = await tx.update(adStrategyAdsets).set(values).where(eq(adStrategyAdsets.id, existing.id)).returning(); created.push(u); }
          else { const [c] = await tx.insert(adStrategyAdsets).values(values).returning(); created.push(c); }
        }
      }
      return { campaign: await this.getCampaign(tenantId, campaignId), created };
    });
  }

  private async uploadAdImage(tenantId: string, accountPath: string, token: string, mediaId: string) {
    const [media] = await withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, mediaId))).limit(1));
    if (!media) throw new NotFoundException('Media no encontrada');
    const buffer = await readFile(path.join(this.storageRoot(), media.storageKey));
    const form = new FormData();
    form.append('access_token', token);
    form.append('bytes', buffer.toString('base64'));
    const res = await fetch(`https://graph.facebook.com/${this.meta.config().graphVersion}/${accountPath}/adimages`, { method: 'POST', body: form });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new ServiceUnavailableException(json?.error?.message ?? 'No se pudo subir imagen a Meta Ads');
    const images = json?.images ?? {};
    const key = Object.keys(images)[0];
    return images[key]?.hash ?? null;
  }

  async publishCampaign(tenantId: string, id: string, input: PublishInput = {}) {
    const campaign = await this.getCampaign(tenantId, id);
    if (!campaign.targetUrl) throw new BadRequestException('La campaña necesita targetUrl antes de publicar');
    if (input.publishToMeta === false) {
      return withTenant(tenantId, async (tx) => {
        const [updated] = await tx.update(adCampaigns).set({ status: 'ready', publishError: null, updatedAt: new Date() }).where(eq(adCampaigns.id, id)).returning();
        return { ...updated, note: 'Campaña marcada como lista. No se publicó en Meta porque publishToMeta=false.' };
      });
    }

    const connection = await this.meta.getConnection(tenantId);
    const missing = this.meta.missingPublishConfig(connection);
    if (missing.length) {
      await withTenant(tenantId, (tx) => tx.update(adCampaigns).set({ status: 'ready', publishError: `Faltan credenciales Meta: ${missing.join(', ')}`, updatedAt: new Date() }).where(eq(adCampaigns.id, id)));
      throw new ServiceUnavailableException(`Campaña preparada, pero faltan credenciales Meta: ${missing.join(', ')}`);
    }

    const { token, adAccountId, pageId } = await this.meta.getActiveToken(tenantId);
    const account = (input.adAccountId ?? adAccountId).replace(/^act_/, '');
    const targetPageId = input.pageId ?? pageId;
    if (!account || !targetPageId) throw new ServiceUnavailableException('Faltan META_AD_ACCOUNT_ID o META_PAGE_ID/page seleccionada');

    const strategies = (campaign.strategies ?? []).filter((s: any) => !input.strategyId || s.id === input.strategyId);
    const variants = (campaign.variants ?? []).filter((v: any) => !input.variantId || v.id === input.variantId);
    const work = strategies.length ? strategies : [null];
    const accountPath = `act_${account}`;
    const results: any[] = [];

    try {
      const campaignRes = await this.meta.graphPost(`${accountPath}/campaigns`, token, {
        name: campaign.name, objective: campaign.objective || 'OUTCOME_TRAFFIC', status: 'PAUSED', special_ad_categories: [], is_adset_budget_sharing_enabled: false,
      });
      await withTenant(tenantId, (tx) => tx.update(adCampaigns).set({ metaCampaignId: String(campaignRes.id), status: 'publishing', publishError: null, updatedAt: new Date() }).where(eq(adCampaigns.id, id)));

      for (const strategy of work) {
        const adSetRes = await this.meta.graphPost(`${accountPath}/adsets`, token, {
          name: strategy?.name ?? `${campaign.name} - AdSet`,
          campaign_id: campaignRes.id,
          daily_budget: Math.max(100, Math.round(Number(strategy?.budget?.dailyBudget ?? campaign.budget?.dailyBudget ?? 50) * 100)),
          billing_event: strategy?.billingEvent ?? 'IMPRESSIONS',
          optimization_goal: strategy?.optimizationGoal ?? 'LINK_CLICKS',
          bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
          targeting: strategy?.audience ?? campaign.audience ?? { geo_locations: { countries: ['BO'] } },
          status: 'PAUSED',
        });
        if (strategy?.id) {
          await withTenant(tenantId, (tx) => tx.update(adStrategyAdsets).set({ metaAdSetId: String(adSetRes.id), status: 'paused_in_meta', publishError: null, publishedAt: new Date(), updatedAt: new Date() }).where(eq(adStrategyAdsets.id, strategy.id)));
        }

        for (const variant of variants) {
          const selectedCopy = (variant.copies ?? []).find((c: any) => c.isSelected) ?? variant.copies?.[0] ?? variant;
          const imageHash = variant.imageMediaId ? await this.uploadAdImage(tenantId, accountPath, token, variant.imageMediaId) : null;
          const creativeRes = await this.meta.graphPost(`${accountPath}/adcreatives`, token, {
            name: `${campaign.name} - ${variant.name} Creative`,
            object_story_spec: {
              page_id: targetPageId,
              link_data: {
                ...(imageHash ? { image_hash: imageHash } : { picture: variant.imageUrl ?? campaign.imageUrl }),
                link: variant.targetUrl ?? campaign.targetUrl,
                message: selectedCopy.primaryText ?? variant.primaryText ?? campaign.primaryText,
                name: selectedCopy.headline ?? variant.headline ?? campaign.headline,
                description: selectedCopy.description ?? variant.description ?? campaign.description,
                call_to_action: { type: selectedCopy.cta ?? variant.cta ?? campaign.cta ?? 'LEARN_MORE', value: { link: variant.targetUrl ?? campaign.targetUrl } },
              },
            },
          });
          const adRes = await this.meta.graphPost(`${accountPath}/ads`, token, { name: `${campaign.name} - ${variant.name} Ad`, adset_id: adSetRes.id, creative: { creative_id: creativeRes.id }, status: 'PAUSED' });

          await withTenant(tenantId, async (tx) => {
            await tx.update(adCampaignVariants).set({ metaCreativeId: String(creativeRes.id), metaAdId: String(adRes.id), status: 'paused_in_meta', updatedAt: new Date() }).where(eq(adCampaignVariants.id, variant.id));
            await tx.insert(adPublications).values({
              tenantId, campaignId: id, variantId: variant.id, adsetId: strategy?.id ?? null, kind: 'meta_ad', status: 'published_paused',
              idempotencyKey: `${id}:${variant.id}:${strategy?.id ?? 'default'}:${adRes.id}`,
              metaCampaignId: String(campaignRes.id), metaAdSetId: String(adSetRes.id), metaCreativeId: String(creativeRes.id), metaAdId: String(adRes.id),
              request: { strategyId: strategy?.id ?? null, variantId: variant.id }, response: { campaignRes, adSetRes, creativeRes, adRes }, publishedAt: new Date(),
            }).onConflictDoNothing();
          });
          results.push({ variantId: variant.id, strategyId: strategy?.id ?? null, metaAdId: adRes.id, status: 'PAUSED' });
        }
      }

      await withTenant(tenantId, (tx) => tx.update(adCampaigns).set({ status: 'published_paused', metaCampaignId: String(campaignRes.id), publishError: null, publishedAt: new Date(), updatedAt: new Date() }).where(eq(adCampaigns.id, id)));
      return { campaign: await this.getCampaign(tenantId, id), results, note: 'Entidades creadas en Meta en PAUSED. Revisa en Ads Manager antes de activar gasto.' };
    } catch (error) {
      const message = (error as Error).message;
      await withTenant(tenantId, (tx) => tx.update(adCampaigns).set({ status: 'error', publishError: message, updatedAt: new Date() }).where(eq(adCampaigns.id, id)));
      throw error;
    }
  }

  async getPublicPixel(tenantSlug: string, provider = 'meta') {
    return withPlatform(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.slug, tenantSlug)).limit(1);
      if (!tenant) throw new NotFoundException('Tenant no encontrado');
      const [config] = await tx.select().from(adPixelConfigs).where(and(eq(adPixelConfigs.tenantId, tenant.id), eq(adPixelConfigs.provider, provider), eq(adPixelConfigs.isActive, true))).limit(1);
      if (!config) return { provider, active: false, pixelId: null, pixelCode: null };
      return { provider, active: true, pixelId: config.pixelId, pixelCode: config.pixelCode };
    });
  }
}