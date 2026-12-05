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
import { IntegrationsService } from '../integrations/integrations.service';

type SavePixelInput = { provider?: string; pixelId?: string; pixelCode?: string; isActive?: boolean };
type GenerateCampaignInput = {
  prompt: string;
  imageMediaId?: string;
  assetMediaIds?: string[];
  imageUrl?: string;
  name?: string;
  objective?: string;
  adAccountId?: string;
  pageId?: string;
  creativeType?: 'single_image' | 'carousel' | 'video';
  budgetMode?: 'daily' | 'lifetime';
  publishToPage?: boolean;
  placements?: string[];
  targetUrl?: string;
  cta?: string;
  audience?: Record<string, unknown>;
  budget?: Record<string, unknown>;
};
type PublishInput = { adAccountId?: string; pageId?: string; publishToMeta?: boolean; publishToPage?: boolean; strategyId?: string; variantId?: string };

const MAX_REENADS_LOCATIONS = 25;

export function validateReenAdsAudience(audience: unknown) {
  if (!audience || typeof audience !== 'object') return;
  const geoLocations = (audience as Record<string, unknown>).geo_locations;
  if (!geoLocations || typeof geoLocations !== 'object') return;
  const geo = geoLocations as Record<string, unknown>;
  const countries = Array.isArray(geo.countries) ? geo.countries : [];
  const regions = Array.isArray(geo.regions) ? geo.regions : [];
  const cities = Array.isArray(geo.cities) ? geo.cities : [];
  const customLocations = Array.isArray(geo.custom_locations) ? geo.custom_locations : [];
  if (countries.length + regions.length + cities.length + customLocations.length > MAX_REENADS_LOCATIONS) {
    throw new BadRequestException(`Puedes agregar hasta ${MAX_REENADS_LOCATIONS} ubicaciones por campaña`);
  }
  for (const location of [...cities, ...customLocations]) {
    if (!location || typeof location !== 'object') continue;
    const radius = Number((location as Record<string, unknown>).radius);
    if (!Number.isFinite(radius) || radius < 1 || radius > 100) {
      throw new BadRequestException('El radio de cada ciudad o punto debe estar entre 1 y 100 km');
    }
  }
}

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

function finiteNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function metaActionTotal(value: unknown, matches: (actionType: string) => boolean) {
  if (!Array.isArray(value)) return 0;
  return value.reduce((total, action: any) => {
    const actionType = String(action?.action_type ?? '').toLowerCase();
    return matches(actionType) ? total + finiteNumber(action.value) : total;
  }, 0);
}

const STRATEGY_PRESETS = [
  { key: 'broad', label: 'Amplio / Descubrimiento', optimizationGoal: 'LINK_CLICKS', billingEvent: 'IMPRESSIONS', audience: { geo_locations: { countries: ['BO'] } } },
  { key: 'interest', label: 'Intereses / Intención', optimizationGoal: 'LINK_CLICKS', billingEvent: 'IMPRESSIONS', audience: { geo_locations: { countries: ['BO'] }, age_min: 18, age_max: 45 } },
  { key: 'lookalike', label: 'Similar / Retargeting suave', optimizationGoal: 'LANDING_PAGE_VIEWS', billingEvent: 'IMPRESSIONS', audience: { geo_locations: { countries: ['BO'] } } },
];

const OBJECTIVE_SETTINGS: Record<string, { optimizationGoal: string; billingEvent: string }> = {
  OUTCOME_AWARENESS: { optimizationGoal: 'REACH', billingEvent: 'IMPRESSIONS' },
  OUTCOME_TRAFFIC: { optimizationGoal: 'LINK_CLICKS', billingEvent: 'IMPRESSIONS' },
  OUTCOME_SALES: { optimizationGoal: 'OFFSITE_CONVERSIONS', billingEvent: 'IMPRESSIONS' },
  OUTCOME_LEADS: { optimizationGoal: 'LEAD_GENERATION', billingEvent: 'IMPRESSIONS' },
  OUTCOME_ENGAGEMENT: { optimizationGoal: 'POST_ENGAGEMENT', billingEvent: 'IMPRESSIONS' },
};

@Injectable()
export class ReenAdsService {
  private readonly logger = new Logger(ReenAdsService.name);
  constructor(private readonly meta: MetaSocialService, private readonly integrations: IntegrationsService) {}

  private signMediaToken(tenantId: string, mediaId: string) {
    const secret = process.env.TOKEN_ENCRYPTION_KEY ?? process.env.JWT_SECRET;
    if (!secret) throw new ServiceUnavailableException('TOKEN_ENCRYPTION_KEY no configurado');
    return createHash('sha256').update(`${tenantId}:${mediaId}:${secret}`).digest('hex');
  }

  private publicMediaUrl(tenantId: string, mediaId: string) {
    const base = (process.env.API_PUBLIC_URL ?? process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
    return `${base}/api/reenads/public/media/${tenantId}/${mediaId}?token=${this.signMediaToken(tenantId, mediaId)}`;
  }

  private storageRoot() { return process.env.STORAGE_LOCAL_DIR ?? './.data/uploads'; }

  async searchLocations(tenantId: string, query: string) {
    const { token } = await this.meta.getActiveToken(tenantId);
    const result = await this.meta.graphGet('search', token, {
      type: 'adgeolocation',
      q: query.slice(0, 100),
      location_types: JSON.stringify(['country', 'region', 'city']),
      limit: '30',
    });
    return (Array.isArray(result?.data) ? result.data : []).map((location: any) => ({
      key: String(location.key ?? ''),
      name: String(location.name ?? ''),
      type: String(location.type ?? ''),
      countryCode: location.country_code ? String(location.country_code) : null,
      countryName: location.country_name ? String(location.country_name) : null,
      region: location.region ? String(location.region) : null,
      latitude: Number.isFinite(Number(location.latitude)) ? Number(location.latitude) : null,
      longitude: Number.isFinite(Number(location.longitude)) ? Number(location.longitude) : null,
      supportsLocation: Boolean(location.supports_location),
    })).filter((location: any) => location.key && location.name && location.supportsLocation);
  }

  async insights(tenantId: string, requestedDays = 30) {
    const days = Math.min(90, Math.max(1, Math.floor(requestedDays)));
    const active = await this.meta.getActiveToken(tenantId);
    if (!active.adAccountId) throw new ServiceUnavailableException('Conecta una cuenta publicitaria de Meta para consultar inversión y alcance.');

    const until = new Date();
    const since = new Date(until.getTime() - (days - 1) * 86_400_000);
    const date = (value: Date) => value.toISOString().slice(0, 10);
    const timeRange = JSON.stringify({ since: date(since), until: date(until) });
    const accountResult = await this.meta.graphGet(`act_${active.adAccountId}/insights`, active.token, {
      fields: 'spend,reach,impressions,clicks',
      level: 'account',
      time_range: timeRange,
      limit: '1',
    });
    const campaignResult = await this.meta.graphGet(`act_${active.adAccountId}/insights`, active.token, {
      fields: 'campaign_id,campaign_name,spend,reach,impressions,clicks',
      level: 'campaign',
      time_range: timeRange,
      limit: '100',
    });
    const adResult = await this.meta.graphGet(`act_${active.adAccountId}/insights`, active.token, {
      fields: 'campaign_id,campaign_name,ad_id,ad_name,spend,reach,impressions,clicks,actions,action_values',
      level: 'ad',
      time_range: timeRange,
      limit: '100',
    });
    const account = Array.isArray(accountResult?.data) ? accountResult.data[0] : null;
    type InternalCampaign = {
      id: string;
      name: string;
      metaCampaignId: string | null;
      metadata: Record<string, unknown> | null;
    };
    type InternalVariant = { id: string; campaignId: string; name: string; metaAdId: string | null };
    const [internalCampaigns, internalVariants]: [InternalCampaign[], InternalVariant[]] = await Promise.all([
      withTenant(tenantId, (tx) => tx
        .select({ id: adCampaigns.id, name: adCampaigns.name, metaCampaignId: adCampaigns.metaCampaignId, metadata: adCampaigns.metadata })
        .from(adCampaigns)
        .where(eq(adCampaigns.tenantId, tenantId))),
      withTenant(tenantId, (tx) => tx
        .select({ id: adCampaignVariants.id, campaignId: adCampaignVariants.campaignId, name: adCampaignVariants.name, metaAdId: adCampaignVariants.metaAdId })
        .from(adCampaignVariants)
        .where(eq(adCampaignVariants.tenantId, tenantId))),
    ]);
    const internalCampaignsByMetaId = new Map<string, { id: string; name: string }>();
    const internalCampaignsById = new Map<string, InternalCampaign>();
    const internalVariantsByMetaId = new Map<string, InternalVariant>();
    for (const campaign of internalCampaigns) {
      internalCampaignsById.set(campaign.id, campaign);
      if (campaign.metaCampaignId) {
        internalCampaignsByMetaId.set(campaign.metaCampaignId, { id: campaign.id, name: campaign.name });
      }
    }
    for (const variant of internalVariants) {
      if (variant.metaAdId) internalVariantsByMetaId.set(variant.metaAdId, variant);
    }
    const launchedAds = internalVariants.flatMap((variant) => {
      if (!variant.metaAdId) return [];
      const campaign = internalCampaignsById.get(variant.campaignId);
      if (!campaign) return [];
      const campaignAccountId = String((campaign.metadata as Record<string, unknown> | null)?.adAccountId ?? '').replace(/^act_/, '');
      if (campaignAccountId && campaignAccountId !== active.adAccountId) return [];
      return [{
        adId: variant.metaAdId,
        adName: variant.name,
        campaignId: campaign.metaCampaignId ?? '',
        campaignName: campaign.name,
        reenAdsCampaignId: campaign.id,
        reenAdsCampaignName: campaign.name,
      }];
    });
    const campaigns = (Array.isArray(campaignResult?.data) ? campaignResult.data : []).map((row: any) => {
      const internalCampaign = internalCampaignsByMetaId.get(String(row.campaign_id ?? ''));
      return {
      campaignId: String(row.campaign_id ?? ''),
      name: String(row.campaign_name ?? row.campaign_id ?? 'Campaña'),
      reenAdsCampaignId: internalCampaign?.id ?? null,
      reenAdsCampaignName: internalCampaign?.name ?? null,
      spend: finiteNumber(row.spend),
      reach: finiteNumber(row.reach),
      impressions: finiteNumber(row.impressions),
      clicks: finiteNumber(row.clicks),
      };
    });
    const ads = (Array.isArray(adResult?.data) ? adResult.data : []).map((row: any) => {
      const campaignId = String(row.campaign_id ?? '');
      const internalCampaign = internalCampaignsByMetaId.get(campaignId);
      const internalVariant = internalVariantsByMetaId.get(String(row.ad_id ?? ''));
      return {
        adId: String(row.ad_id ?? ''),
        adName: String(row.ad_name ?? row.ad_id ?? 'Anuncio'),
        campaignId,
        campaignName: String(row.campaign_name ?? campaignId),
        reenAdsCampaignId: internalVariant?.campaignId ?? internalCampaign?.id ?? null,
        reenAdsCampaignName: internalVariant?.name ?? internalCampaign?.name ?? null,
        spend: finiteNumber(row.spend),
        reach: finiteNumber(row.reach),
        impressions: finiteNumber(row.impressions),
        clicks: finiteNumber(row.clicks),
        pixelPurchases: metaActionTotal(row.actions, (type) => type.includes('fb_pixel') && type.includes('purchase')),
        pixelLeads: metaActionTotal(row.actions, (type) => type.includes('fb_pixel') && type.includes('lead')),
        pixelPurchaseValue: metaActionTotal(row.action_values, (type) => type.includes('fb_pixel') && type.includes('purchase')),
      };
    });
    const accountDetails = Array.isArray(active.connection?.adAccounts)
      ? active.connection.adAccounts.find((item: any) => String(item.accountId ?? item.id ?? '').replace(/^act_/, '') === active.adAccountId)
      : null;

    return {
      periodDays: days,
      since: date(since),
      until: date(until),
      currency: String(accountDetails?.currency ?? 'BOB'),
      adAccountId: active.adAccountId,
      adAccountName: accountDetails?.name ?? null,
      totals: {
        spend: finiteNumber(account?.spend),
        reach: finiteNumber(account?.reach),
        impressions: finiteNumber(account?.impressions),
        clicks: finiteNumber(account?.clicks),
      },
      campaigns,
      ads,
      launchedAds,
    };
  }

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
      const [config] = await tx.select().from(adPixelConfigs).where(and(eq(adPixelConfigs.tenantId, tenantId), eq(adPixelConfigs.provider, 'meta'))).limit(1);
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

  private async generateWithAi(tenantId: string, prompt: string) {
    const fallback = this.fallbackGeneration(prompt);
    try {
      const { apiKey, model } = await this.integrations.getOpenAiCredentials(tenantId);
      if (!apiKey) return { ...fallback, generatedByAi: false };
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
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
    const creativeType = input.creativeType ?? 'single_image';
    const assetMediaIds = [...new Set(input.assetMediaIds?.length ? input.assetMediaIds : input.imageMediaId ? [input.imageMediaId] : [])];
    if (!assetMediaIds.length && !input.imageUrl) throw new BadRequestException('Debes subir el material creativo');
    if (creativeType === 'single_image' && assetMediaIds.length && assetMediaIds.length !== 1) throw new BadRequestException('El anuncio de imagen única requiere exactamente una imagen');
    if (creativeType === 'carousel' && (assetMediaIds.length < 2 || assetMediaIds.length > 10)) throw new BadRequestException('La secuencia requiere entre 2 y 10 imágenes');
    if (creativeType === 'video' && assetMediaIds.length !== 1) throw new BadRequestException('El vídeo de vista previa requiere un archivo de vídeo');
    if (creativeType !== 'video' && assetMediaIds.length) {
      const assets = await withTenant(tenantId, (tx) =>
        tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), inArray(mediaFiles.id, assetMediaIds))),
      );
      if (assets.length !== assetMediaIds.length || assets.some((asset: any) => asset.kind !== 'image')) {
        throw new BadRequestException('Los anuncios de imagen y secuencia solo aceptan imágenes subidas a este espacio de trabajo');
      }
    } else if (creativeType === 'video') {
      const [asset] = await withTenant(tenantId, (tx) =>
        tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, assetMediaIds[0]))).limit(1),
      );
      if (!asset || asset.kind !== 'video') throw new BadRequestException('Selecciona un archivo de vídeo subido a este espacio de trabajo');
    }

    const connection = await this.meta.getConnection(tenantId);
    const active = await this.meta.getActiveToken(tenantId);
    const adAccountId = (input.adAccountId ?? active.adAccountId).replace(/^act_/, '');
    const pageId = input.pageId ?? active.pageId;
    const availableAccounts = Array.isArray(connection?.adAccounts) ? connection.adAccounts as Array<{ id?: string; accountId?: string; currency?: string }> : [];
    const availablePages = Array.isArray(connection?.pages) ? connection.pages as Array<{ id?: string }> : [];
    const selectedAccount = availableAccounts.find((account) => (account.accountId ?? account.id ?? '').replace(/^act_/, '') === adAccountId);
    if (input.adAccountId && availableAccounts.length && !selectedAccount) {
      throw new BadRequestException('La cuenta publicitaria seleccionada no pertenece a la conexión de Meta');
    }
    if (selectedAccount && selectedAccount.currency?.toUpperCase() !== 'BOB') {
      throw new BadRequestException('Selecciona una cuenta publicitaria configurada en bolivianos (BOB)');
    }
    if (input.pageId && availablePages.length && !availablePages.some((page) => page.id === pageId)) {
      throw new BadRequestException('La página seleccionada no pertenece a la conexión de Meta');
    }

    const budget = { dailyBudget: 50, ...(input.budget ?? {}), currency: 'BOB' } as Record<string, unknown>;
    const budgetMode = input.budgetMode ?? (budget.mode === 'lifetime' ? 'lifetime' : 'daily');
    const budgetAmount = Number(budgetMode === 'lifetime' ? budget.lifetimeBudget : budget.dailyBudget);
    if (!Number.isFinite(budgetAmount) || budgetAmount <= 0) throw new BadRequestException('El presupuesto debe ser mayor que cero');
    const durationDays = Number(budget.durationDays ?? 7);
    if (budgetMode === 'lifetime' && (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 90)) {
      throw new BadRequestException('La duración del presupuesto total debe estar entre 1 y 90 días');
    }
    validateReenAdsAudience(input.audience);

    const image = await this.resolveImage(tenantId, assetMediaIds[0] ?? input.imageMediaId, input.imageUrl);
    if (!image.imageUrl) throw new BadRequestException('Debes enviar imageMediaId o imageUrl');
    const ai = await this.generateWithAi(tenantId, `${prompt}\nObjetivo de campaña: ${input.objective ?? 'OUTCOME_TRAFFIC'}. Formato: ${creativeType}.`);
    const targetUrl = cleanText(input.targetUrl, 2000) ?? null;

    const campaignId = await withTenant(tenantId, async (tx) => {
      const [campaign] = await tx.insert(adCampaigns).values({
        tenantId, name: cleanText(input.name, 120) ?? ai.name, status: 'draft', platform: 'meta',
        objective: cleanText(input.objective, 60) ?? 'OUTCOME_TRAFFIC', prompt, imageMediaId: image.imageMediaId, imageUrl: image.imageUrl,
        headline: ai.variants[0]?.headline, primaryText: ai.variants[0]?.primaryText, description: ai.variants[0]?.description,
        cta: cleanText(input.cta, 40) ?? ai.variants[0]?.cta ?? 'LEARN_MORE', targetUrl, audience: input.audience ?? null,
        budget: { ...budget, mode: budgetMode },
        generatedByAi: ai.generatedByAi, createdBy: actorId,
        metadata: {
          generatedAt: new Date().toISOString(),
          source: 'reenads_v2',
          adAccountId: adAccountId || null,
          pageId: pageId || null,
          creativeType,
          assetMediaIds,
          budgetMode,
          placements: input.placements ?? ['facebook_feed'],
          publishToPage: Boolean(input.publishToPage),
        },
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
      return campaign.id;
    });
    return this.getCampaign(tenantId, campaignId);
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
    await withTenant(tenantId, async (tx) => {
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
    });
    return this.getCampaign(tenantId, id);
  }

  async createStrategyDrafts(tenantId: string, campaignId: string, variantId?: string) {
    const campaign = await this.getCampaign(tenantId, campaignId);
    const variants = campaign.variants ?? [];
    const targets = variantId ? variants.filter((v: any) => v.id === variantId) : variants;
    if (!targets.length) throw new NotFoundException('No hay variantes para crear estrategias');
    const campaignAudience = (campaign.audience ?? {}) as Record<string, any>;
    const objectiveSettings = OBJECTIVE_SETTINGS[campaign.objective] ?? OBJECTIVE_SETTINGS.OUTCOME_TRAFFIC;
    const created = await withTenant(tenantId, async (tx) => {
      const created: any[] = [];
      for (const variant of targets) {
        for (const preset of STRATEGY_PRESETS) {
          const name = `${variant.name} - ${preset.label}`;
          const [existing] = await tx.select().from(adStrategyAdsets).where(and(eq(adStrategyAdsets.tenantId, tenantId), eq(adStrategyAdsets.campaignId, campaignId), eq(adStrategyAdsets.variantId, variant.id), eq(adStrategyAdsets.strategyKey, preset.key))).limit(1);
          const values = {
            tenantId, campaignId, variantId: variant.id, name, strategyKey: preset.key, strategyLabel: preset.label,
            status: 'draft_ready',
            audience: { ...preset.audience, ...campaignAudience, geo_locations: campaignAudience.geo_locations ?? preset.audience.geo_locations },
            budget: campaign.budget ?? { mode: 'daily', dailyBudget: 50, currency: 'BOB' },
            placements: { placements: (campaign.metadata as any)?.placements ?? ['facebook_feed'] },
            optimizationGoal: objectiveSettings.optimizationGoal,
            billingEvent: objectiveSettings.billingEvent,
            publishError: null,
            updatedAt: new Date(),
            metadata: { createdFrom: 'reenads_strategy_builder' },
          };
          if (existing) { const [u] = await tx.update(adStrategyAdsets).set(values).where(eq(adStrategyAdsets.id, existing.id)).returning(); created.push(u); }
          else { const [c] = await tx.insert(adStrategyAdsets).values(values).returning(); created.push(c); }
        }
      }
      return created;
    });
    return { campaign: await this.getCampaign(tenantId, campaignId), created };
  }

  private async uploadAdImage(tenantId: string, accountPath: string, token: string, mediaId: string) {
    const [media] = await withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, mediaId))).limit(1));
    if (!media) throw new NotFoundException('Media no encontrada');
    if (media.kind !== 'image') throw new BadRequestException('El formato de este anuncio requiere archivos de imagen');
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

  private getMetaPlacementSettings(value: unknown) {
    const selected = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : ['facebook_feed'];
    const facebookPositions: string[] = [];
    const instagramPositions: string[] = [];
    if (selected.includes('facebook_feed')) facebookPositions.push('feed');
    if (selected.includes('facebook_stories')) facebookPositions.push('story');
    if (selected.includes('facebook_reels')) facebookPositions.push('reels');
    if (selected.includes('instagram_feed')) instagramPositions.push('stream');
    if (selected.includes('instagram_stories')) instagramPositions.push('story');
    if (selected.includes('instagram_reels')) instagramPositions.push('reels');
    const publisherPlatforms = [
      ...(facebookPositions.length ? ['facebook'] : []),
      ...(instagramPositions.length ? ['instagram'] : []),
    ];
    if (!publisherPlatforms.length) throw new BadRequestException('Selecciona al menos una ubicación para el anuncio');
    return {
      publisher_platforms: publisherPlatforms,
      ...(facebookPositions.length ? { facebook_positions: facebookPositions } : {}),
      ...(instagramPositions.length ? { instagram_positions: instagramPositions } : {}),
    };
  }

  private async publishOrganicPagePost(
    tenantId: string,
    pageId: string,
    token: string,
    campaign: any,
    variant: any,
    creativeType: string,
    assetMediaIds: string[],
  ) {
    const selectedCopy = (variant.copies ?? []).find((copy: any) => copy.isSelected) ?? variant.copies?.[0] ?? variant;
    const message = [selectedCopy.primaryText, selectedCopy.headline, selectedCopy.description].filter(Boolean).join('\n\n');
    if (creativeType === 'single_image') {
      const imageUrl = assetMediaIds[0] ? this.publicMediaUrl(tenantId, assetMediaIds[0]) : campaign.imageUrl;
      return this.meta.graphPost(`${pageId}/photos`, token, { url: imageUrl, caption: message, published: true });
    }
    if (creativeType === 'carousel') {
      const photoIds: string[] = [];
      for (const mediaId of assetMediaIds) {
        const photo = await this.meta.graphPost(`${pageId}/photos`, token, {
          url: this.publicMediaUrl(tenantId, mediaId),
          published: false,
        });
        if (!photo?.id) throw new ServiceUnavailableException('Meta no devolvió una foto para el álbum de la página');
        photoIds.push(String(photo.id));
      }
      return this.meta.graphPost(`${pageId}/feed`, token, {
        message,
        attached_media: photoIds.map((mediaFbid) => ({ media_fbid: mediaFbid })),
      });
    }
    throw new BadRequestException('El vídeo está disponible solo en vista previa por ahora');
  }

  async publishCampaign(tenantId: string, id: string, input: PublishInput = {}) {
    const campaign = await this.getCampaign(tenantId, id);
    const metadata = (campaign.metadata ?? {}) as Record<string, any>;
    const creativeType = String(metadata.creativeType ?? 'single_image');
    const publishToPage = input.publishToPage ?? Boolean(metadata.publishToPage);
    if (creativeType === 'video') {
      throw new ServiceUnavailableException('El formato de vídeo está disponible solo en vista previa por ahora; los demás formatos sí se pueden publicar como anuncios.');
    }
    if (!campaign.targetUrl) throw new BadRequestException('La campaña necesita targetUrl antes de publicar');
    if (input.publishToMeta === false) {
      return withTenant(tenantId, async (tx) => {
        const [updated] = await tx.update(adCampaigns).set({ status: 'ready', publishError: null, updatedAt: new Date() }).where(eq(adCampaigns.id, id)).returning();
        return { ...updated, note: 'Campaña marcada como lista. No se publicó en Meta porque publishToMeta=false.' };
      });
    }

    const connection = await this.meta.getConnection(tenantId);
    const active = await this.meta.getActiveToken(tenantId);
    const { token } = active;
    const account = String(input.adAccountId ?? metadata.adAccountId ?? active.adAccountId ?? '').replace(/^act_/, '');
    const targetPageId = String(input.pageId ?? metadata.pageId ?? active.pageId ?? '');
    if (!account || !targetPageId) throw new ServiceUnavailableException('Faltan META_AD_ACCOUNT_ID o META_PAGE_ID/page seleccionada');
    const availableAccounts = Array.isArray(connection?.adAccounts) ? connection.adAccounts as Array<{ id?: string; accountId?: string; currency?: string }> : [];
    const availablePages = Array.isArray(connection?.pages) ? connection.pages as Array<{ id?: string }> : [];
    const selectedAccount = availableAccounts.find((item) => (item.accountId ?? item.id ?? '').replace(/^act_/, '') === account);
    if (availableAccounts.length && !selectedAccount) {
      throw new BadRequestException('La cuenta publicitaria de esta campaña ya no está disponible en la conexión de Meta');
    }
    if (selectedAccount && selectedAccount.currency?.toUpperCase() !== 'BOB') {
      throw new BadRequestException('Esta campaña requiere una cuenta publicitaria configurada en bolivianos (BOB)');
    }
    if (availablePages.length && !availablePages.some((item) => item.id === targetPageId)) {
      throw new BadRequestException('La página de esta campaña ya no está disponible en la conexión de Meta');
    }
    const instagramAccount = Array.isArray(connection?.instagramAccounts)
      ? (connection.instagramAccounts as Array<{ id?: string; pageId?: string }>).find((item) => item.pageId === targetPageId)
      : undefined;

    const strategies = (campaign.strategies ?? []).filter((s: any) => !input.strategyId || s.id === input.strategyId);
    const variants = (campaign.variants ?? []).filter((v: any) => !input.variantId || v.id === input.variantId);
    validateReenAdsAudience(campaign.audience);
    const work = strategies.length ? strategies : [null];
    const accountPath = `act_${account}`;
    const assetMediaIds = Array.isArray(metadata.assetMediaIds) ? metadata.assetMediaIds.filter((assetId: unknown): assetId is string => typeof assetId === 'string') : [];
    const imageMediaIds = assetMediaIds.length ? assetMediaIds : campaign.imageMediaId ? [campaign.imageMediaId] : [];
    if (creativeType === 'carousel' && imageMediaIds.length < 2) throw new BadRequestException('La secuencia requiere al menos dos imágenes');
    const metaPlacements = this.getMetaPlacementSettings(metadata.placements);
    if (metaPlacements.publisher_platforms.includes('instagram') && !instagramAccount?.id) {
      throw new BadRequestException('Conecta una cuenta profesional de Instagram a la página seleccionada antes de usar ubicaciones de Instagram');
    }
    const budget = (campaign.budget ?? {}) as Record<string, any>;
    const budgetMode = String(metadata.budgetMode ?? budget.mode ?? 'daily');
    const amount = Number(budgetMode === 'lifetime' ? budget.lifetimeBudget : budget.dailyBudget ?? budget.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Configura un presupuesto mayor que cero');
    const objectiveSettings = OBJECTIVE_SETTINGS[campaign.objective] ?? OBJECTIVE_SETTINGS.OUTCOME_TRAFFIC;
    let promotedObject: { pixel_id: string; custom_event_type: 'PURCHASE' | 'LEAD' } | undefined;
    if (campaign.objective === 'OUTCOME_SALES' || campaign.objective === 'OUTCOME_LEADS') {
      const pixel = await this.getPixelConfig(tenantId);
      if (!pixel.isActive || !pixel.pixelId) {
        throw new BadRequestException('Configura y activa el Meta Pixel antes de publicar campañas de ventas o clientes potenciales');
      }
      promotedObject = {
        pixel_id: pixel.pixelId,
        custom_event_type: campaign.objective === 'OUTCOME_SALES' ? 'PURCHASE' : 'LEAD',
      };
    }
    const results: any[] = [];

    try {
      const campaignRes = await this.meta.graphPost(`${accountPath}/campaigns`, token, {
        name: campaign.name, objective: campaign.objective || 'OUTCOME_TRAFFIC', status: 'PAUSED', special_ad_categories: [], is_adset_budget_sharing_enabled: false,
      });
      await withTenant(tenantId, (tx) => tx.update(adCampaigns).set({ metaCampaignId: String(campaignRes.id), status: 'publishing', publishError: null, updatedAt: new Date() }).where(eq(adCampaigns.id, id)));

      for (const strategy of work) {
        const strategyBudget = (strategy?.budget ?? {}) as Record<string, any>;
        const strategyAmount = Number(budgetMode === 'lifetime' ? strategyBudget.lifetimeBudget ?? amount : strategyBudget.dailyBudget ?? amount);
        const budgetFields = budgetMode === 'lifetime'
          ? {
              lifetime_budget: Math.max(100, Math.round(strategyAmount * 100)),
              start_time: new Date().toISOString(),
              end_time: new Date(Date.now() + Math.max(1, Number(budget.durationDays ?? 7)) * 86_400_000).toISOString(),
            }
          : { daily_budget: Math.max(100, Math.round(strategyAmount * 100)) };
        const adSetRes = await this.meta.graphPost(`${accountPath}/adsets`, token, {
          name: strategy?.name ?? `${campaign.name} - AdSet`,
          campaign_id: campaignRes.id,
          ...budgetFields,
          billing_event: strategy?.billingEvent ?? objectiveSettings.billingEvent,
          optimization_goal: strategy?.optimizationGoal ?? objectiveSettings.optimizationGoal,
          bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
          targeting: strategy?.audience ?? campaign.audience ?? { geo_locations: { countries: ['BO'] } },
          ...(promotedObject ? { promoted_object: promotedObject } : {}),
          ...metaPlacements,
          status: 'PAUSED',
        });
        if (strategy?.id) {
          await withTenant(tenantId, (tx) => tx.update(adStrategyAdsets).set({ metaAdSetId: String(adSetRes.id), status: 'paused_in_meta', publishError: null, publishedAt: new Date(), updatedAt: new Date() }).where(eq(adStrategyAdsets.id, strategy.id)));
        }

        for (const variant of variants) {
          const selectedCopy = (variant.copies ?? []).find((c: any) => c.isSelected) ?? variant.copies?.[0] ?? variant;
          const sourceMediaId = variant.imageMediaId ?? imageMediaIds[0];
          const imageHashes = creativeType === 'carousel'
            ? await Promise.all(imageMediaIds.map((mediaId) => this.uploadAdImage(tenantId, accountPath, token, mediaId)))
            : sourceMediaId
              ? [await this.uploadAdImage(tenantId, accountPath, token, sourceMediaId)]
              : [null];
          const validImageHashes = imageHashes.filter((hash): hash is string => typeof hash === 'string' && Boolean(hash));
          if ((creativeType === 'carousel' && validImageHashes.length !== imageMediaIds.length) || (sourceMediaId && !validImageHashes.length)) {
            throw new ServiceUnavailableException('Meta no devolvió el hash de una imagen publicitaria');
          }
          const targetUrl = variant.targetUrl ?? campaign.targetUrl;
          const imageHash = validImageHashes[0] ?? null;
          const linkData = creativeType === 'carousel'
            ? {
                link: targetUrl,
                message: selectedCopy.primaryText ?? variant.primaryText ?? campaign.primaryText,
                child_attachments: validImageHashes.map((hash) => ({
                  link: targetUrl,
                  image_hash: hash,
                  name: selectedCopy.headline ?? variant.headline ?? campaign.headline,
                  description: selectedCopy.description ?? variant.description ?? campaign.description,
                  call_to_action: { type: selectedCopy.cta ?? variant.cta ?? campaign.cta ?? 'LEARN_MORE', value: { link: targetUrl } },
                })),
              }
            : {
                ...(imageHash ? { image_hash: imageHash } : { picture: variant.imageUrl ?? campaign.imageUrl }),
                link: targetUrl,
                message: selectedCopy.primaryText ?? variant.primaryText ?? campaign.primaryText,
                name: selectedCopy.headline ?? variant.headline ?? campaign.headline,
                description: selectedCopy.description ?? variant.description ?? campaign.description,
                call_to_action: { type: selectedCopy.cta ?? variant.cta ?? campaign.cta ?? 'LEARN_MORE', value: { link: targetUrl } },
              };
          const creativeRes = await this.meta.graphPost(`${accountPath}/adcreatives`, token, {
            name: `${campaign.name} - ${variant.name} Creative`,
            object_story_spec: {
              page_id: targetPageId,
              ...(instagramAccount?.id ? { instagram_actor_id: instagramAccount.id } : {}),
              link_data: linkData,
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

      let pagePublication: any = null;
      let pagePublishError: string | null = null;
      if (publishToPage) {
        try {
          const firstVariant = variants[0];
          if (!firstVariant) throw new BadRequestException('No hay una variante de contenido para publicar en la página');
          const pageToken = await this.meta.getPageAccessToken(tenantId, targetPageId);
          pagePublication = await this.publishOrganicPagePost(tenantId, targetPageId, pageToken, campaign, firstVariant, creativeType, imageMediaIds);
          await withTenant(tenantId, (tx) => tx.insert(adPublications).values({
            tenantId,
            campaignId: id,
            variantId: firstVariant.id,
            kind: 'page_post',
            status: 'published',
            idempotencyKey: `${id}:page-post:${pagePublication.id ?? Date.now()}`,
            response: pagePublication,
            publishedAt: new Date(),
          }).onConflictDoNothing());
        } catch (error) {
          pagePublishError = (error as Error).message;
          this.logger.error(`Organic page publication failed for campaign ${id}: ${pagePublishError}`);
        }
      }

      const note = pagePublishError
        ? `Anuncios creados pausados en Meta, pero no se publicó en la página: ${pagePublishError}`
        : publishToPage
          ? 'Anuncios creados pausados y contenido publicado en la página. Revisa los anuncios en Ads Manager antes de activar gasto.'
          : 'Anuncios creados en Meta en PAUSED. Revisa en Ads Manager antes de activar gasto.';
      await withTenant(tenantId, (tx) => tx.update(adCampaigns).set({
        status: 'published_paused',
        metaCampaignId: String(campaignRes.id),
        publishError: pagePublishError,
        metadata: { ...metadata, publishToPage, adAccountId: account },
        publishedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(adCampaigns.id, id)));
      return { campaign: await this.getCampaign(tenantId, id), results, pagePublication, pagePublishError, note };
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