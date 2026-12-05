import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { mediaFiles, socialContentItems, socialContentVariants, withTenant } from '@sr/database';
import { MetaSocialService } from '../social/meta-social.service';
import { IntegrationsService } from '../integrations/integrations.service';

const PLACEMENTS = ['feed', 'post', 'instagram_feed', 'story', 'reel'] as const;
type Placement = typeof PLACEMENTS[number];

type GenerateInput = { prompt: string; imageMediaId?: string; imageUrl?: string; title?: string; placements?: Array<Placement | 'all'> };
type PublishInput = { placements?: Array<Placement | 'all'> };

function cleanText(value: unknown, max = 500) {
  if (typeof value !== 'string') return undefined;
  const t = value.trim().replace(/\s+/g, ' ');
  if (!t) return undefined;
  return t.slice(0, max);
}

function normalizePlacements(input?: Array<Placement | 'all'>): Placement[] {
  if (!input?.length || input.includes('all')) return [...PLACEMENTS];
  const set = new Set<Placement>();
  for (const p of input) if (PLACEMENTS.includes(p as Placement)) set.add(p as Placement);
  return set.size ? [...set] : [...PLACEMENTS];
}

function fallbackVariants(prompt: string, imageUrl?: string | null) {
  const base = cleanText(prompt, 180) ?? 'Nueva publicación';
  return PLACEMENTS.map((placement) => ({
    placement,
    selected: true,
    status: 'draft',
    headline: base.slice(0, 60),
    caption: placement === 'story' ? `${base}\n\nDesliza para saber más.` : `${base}\n\nDescubre más en nuestra página.`,
    cta: placement === 'story' ? 'Más información' : 'Comprar ahora',
    hashtags: ['#ReenWhats', '#Marketing', '#Negocio'],
    preview: { placement, ratio: placement === 'story' || placement === 'reel' ? '9:16' : '1:1', imageUrl: imageUrl ?? null },
    mediaUrl: imageUrl ?? null,
  }));
}

@Injectable()
export class ReenManagerService {
  private readonly logger = new Logger(ReenManagerService.name);
  constructor(private readonly meta: MetaSocialService, private readonly integrations: IntegrationsService) {}

  private storageRoot() { return process.env.STORAGE_LOCAL_DIR ?? './.data/uploads'; }

  private async resolveImage(tenantId: string, imageMediaId?: string, imageUrl?: string) {
    if (imageMediaId) {
      const [media] = await withTenant(tenantId, (tx) => tx.select().from(mediaFiles).where(and(eq(mediaFiles.tenantId, tenantId), eq(mediaFiles.id, imageMediaId))).limit(1));
      if (!media) throw new NotFoundException('Imagen no encontrada');
      const base = (process.env.API_PUBLIC_URL ?? process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
      const token = createHash('sha256').update(`${tenantId}:${media.id}:${process.env.TOKEN_ENCRYPTION_KEY ?? process.env.JWT_SECRET ?? 'reenads-dev-secret'}`).digest('hex');
      return { imageMediaId: media.id, imageUrl: `${base}/api/reenads/public/media/${tenantId}/${media.id}?token=${token}`, media };
    }
    if (imageUrl) return { imageMediaId: null, imageUrl: cleanText(imageUrl, 2000) ?? null, media: null };
    throw new BadRequestException('Debes enviar imageMediaId o imageUrl');
  }

  private async generateWithAi(tenantId: string, prompt: string, imageUrl?: string | null) {
    const fallback = fallbackVariants(prompt, imageUrl);
    try {
      const { apiKey, model } = await this.integrations.getOpenAiCredentials(tenantId);
      if (!apiKey) return { variants: fallback, generatedByAi: false };
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Genera contenido en español para Facebook e Instagram. Responde SOLO JSON: {"title":"...","variants":[{"placement":"feed|post|instagram_feed|story|reel","headline":"...","caption":"...","cta":"...","hashtags":["#..."]}]}. Debe incluir feed,post,instagram_feed,story,reel. No inventes precios ni promesas falsas.' },
            { role: 'user', content: `Prompt: ${prompt}\nImagen: ${imageUrl ?? 'no especificada'}` },
          ],
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error(`OpenAI ${response.status}`);
      const json: any = await response.json();
      const parsed = JSON.parse(String(json?.choices?.[0]?.message?.content ?? '{}'));
      const byPlacement = new Map<string, any>();
      for (const v of Array.isArray(parsed.variants) ? parsed.variants : []) byPlacement.set(String(v.placement), v);
      const variants = PLACEMENTS.map((placement) => {
        const v = byPlacement.get(placement) ?? {};
        const fb = fallback.find((f) => f.placement === placement)!;
        return {
          placement,
          selected: true,
          status: 'draft',
          headline: cleanText(v.headline, 80) ?? fb.headline,
          caption: cleanText(v.caption, 2200) ?? fb.caption,
          cta: cleanText(v.cta, 40) ?? fb.cta,
          hashtags: Array.isArray(v.hashtags) ? v.hashtags.map((h: any) => cleanText(h, 40)).filter(Boolean).slice(0, 10) : fb.hashtags,
          preview: { placement, ratio: placement === 'story' || placement === 'reel' ? '9:16' : '1:1', imageUrl: imageUrl ?? null },
          mediaUrl: imageUrl ?? null,
        };
      });
      return { title: cleanText(parsed.title, 120) ?? cleanText(prompt, 80) ?? 'Contenido ReenManager', variants, generatedByAi: true };
    } catch (error) {
      this.logger.warn(`AI social fallback: ${(error as Error).message}`);
      return { title: cleanText(prompt, 80) ?? 'Contenido ReenManager', variants: fallback, generatedByAi: false };
    }
  }

  private async generateVisual(tenantId: string, actorId: string, source: NonNullable<Awaited<ReturnType<typeof this.resolveImage>>['media']>, prompt: string) {
    const { apiKey } = await this.integrations.getOpenAiCredentials(tenantId);
    if (!apiKey) {
      throw new ServiceUnavailableException('Configura AI_API_KEY para generar imágenes promocionales.');
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(source.mimeType)) {
      throw new BadRequestException('La generación visual admite imágenes JPEG, PNG o WebP.');
    }
    if (source.sizeBytes > 50 * 1024 * 1024) {
      throw new BadRequestException('La imagen de referencia debe pesar 50 MB o menos.');
    }

    const sourceBuffer = await readFile(path.join(this.storageRoot(), source.storageKey));
    const form = new FormData();
    const configuredModel = process.env.AI_IMAGE_MODEL?.trim();
    const imageModel = configuredModel && configuredModel.toLowerCase() !== 'gpt-image-1'
      ? configuredModel
      : 'gpt-image-2.6-flare';
    form.append('model', imageModel);
    form.append(
      'prompt',
      `Edita la fotografía del producto siguiendo estas instrucciones, como un editor creativo. Conserva el producto real y sus detalles reconocibles; modifica el fondo, iluminación y composición según lo pedido. No inventes características ni añadas texto legible dentro de la imagen. Instrucciones: ${prompt}`,
    );
    form.append('size', '1024x1024');
    form.append('quality', 'medium');
    form.append('image', new Blob([new Uint8Array(sourceBuffer)], { type: source.mimeType }), source.filename);

    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/images/edits', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      this.logger.warn(`Image provider request failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException('No se pudo conectar con el proveedor de imágenes. Inténtalo de nuevo.');
    }
    const result: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new ServiceUnavailableException(result?.error?.message ?? `El proveedor de imágenes respondió ${response.status}.`);
    }
    const imageBase64 = result?.data?.[0]?.b64_json;
    if (typeof imageBase64 !== 'string' || !imageBase64) {
      throw new ServiceUnavailableException('El proveedor de imágenes no devolvió una imagen generada.');
    }

    const generatedBuffer = Buffer.from(imageBase64, 'base64');
    const filename = `reenmanager-${randomUUID()}.png`;
    const tenantDirectory = path.join(this.storageRoot(), tenantId);
    const absolutePath = path.join(tenantDirectory, filename);
    const storageKey = path.join(tenantId, filename).replace(/\\/g, '/');
    await mkdir(tenantDirectory, { recursive: true });
    await writeFile(absolutePath, generatedBuffer);

    try {
      const [generatedMedia] = await withTenant(tenantId, (tx) =>
        tx.insert(mediaFiles).values({
          tenantId,
          filename,
          mimeType: 'image/png',
          sizeBytes: generatedBuffer.byteLength,
          kind: 'image',
          storageKey,
          uploadedBy: actorId,
        }).returning(),
      );
      return generatedMedia;
    } catch (error) {
      try {
        await unlink(absolutePath);
      } catch (cleanupError) {
        this.logger.error(`No se pudo limpiar imagen generada sin registro: ${(cleanupError as Error).message}`);
      }
      throw error;
    }
  }

  async generate(tenantId: string, actorId: string, input: GenerateInput) {
    const prompt = cleanText(input.prompt, 4000);
    if (!prompt) throw new BadRequestException('prompt es requerido');
    const image = await this.resolveImage(tenantId, input.imageMediaId, input.imageUrl);
    const generatedVisual = image.media ? await this.generateVisual(tenantId, actorId, image.media, prompt) : null;
    const finalImage = generatedVisual
      ? await this.resolveImage(tenantId, generatedVisual.id)
      : image;
    const ai = await this.generateWithAi(tenantId, prompt, finalImage.imageUrl);
    const placements = normalizePlacements(input.placements);
    const itemId = await withTenant(tenantId, async (tx) => {
      const [item] = await tx.insert(socialContentItems).values({
        tenantId,
        sourceType: finalImage.imageMediaId ? 'image_prompt' : 'prompt',
        prompt,
        imageMediaId: finalImage.imageMediaId,
        imageUrl: finalImage.imageUrl,
        title: input.title ? cleanText(input.title, 120) : ai.title,
        status: 'draft',
        generatedByAi: ai.generatedByAi,
        createdBy: actorId,
        metadata: { placements, sourceImageMediaId: image.imageMediaId, imageGeneratedByAi: Boolean(generatedVisual) },
      }).returning();
      for (const v of ai.variants) {
        await tx.insert(socialContentVariants).values({ tenantId, contentId: item.id, ...v, selected: placements.includes(v.placement as Placement) });
      }
      return item.id;
    });
    return this.get(tenantId, itemId);
  }

  async list(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const items = await tx.select().from(socialContentItems).where(eq(socialContentItems.tenantId, tenantId)).orderBy(desc(socialContentItems.createdAt)).limit(50);
      return Promise.all(items.map((i: any) => this.get(tenantId, i.id)));
    });
  }

  async get(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [item] = await tx.select().from(socialContentItems).where(and(eq(socialContentItems.tenantId, tenantId), eq(socialContentItems.id, id))).limit(1);
      if (!item) throw new NotFoundException('Contenido no encontrado');
      const variants = await tx.select().from(socialContentVariants).where(and(eq(socialContentVariants.tenantId, tenantId), eq(socialContentVariants.contentId, id))).orderBy(socialContentVariants.placement);
      return { ...item, variants };
    });
  }

  async update(tenantId: string, id: string, input: any) {
    const current = await this.get(tenantId, id);
    await withTenant(tenantId, async (tx) => {
      await tx.update(socialContentItems).set({ title: cleanText(input.title, 120) ?? current.title, status: cleanText(input.status, 40) ?? current.status, updatedAt: new Date() }).where(eq(socialContentItems.id, id));
      for (const v of input.variants ?? []) {
        if (v.id) {
          await tx.update(socialContentVariants).set({
            selected: typeof v.selected === 'boolean' ? v.selected : undefined,
            headline: cleanText(v.headline, 80),
            caption: cleanText(v.caption, 2200),
            cta: cleanText(v.cta, 40),
            hashtags: Array.isArray(v.hashtags) ? v.hashtags : undefined,
            updatedAt: new Date(),
          }).where(and(eq(socialContentVariants.id, v.id), eq(socialContentVariants.contentId, id), eq(socialContentVariants.tenantId, tenantId)));
        }
      }
    });
    return this.get(tenantId, id);
  }

  private async publishVariant(tenantId: string, item: any, variant: any) {
    const { token, pageId, instagramAccountId } = await this.meta.getActiveToken(tenantId);
    const targetPageId = pageId;
    const imageUrl = variant.mediaUrl ?? item.imageUrl;
    if (!imageUrl) throw new BadRequestException('La variante no tiene imagen');

    if (variant.placement === 'instagram_feed') {
      if (!instagramAccountId) {
        throw new ServiceUnavailableException('La página seleccionada no tiene una cuenta de Instagram Business conectada.');
      }
      const caption = [variant.headline, variant.caption, ...(variant.hashtags ?? [])].filter(Boolean).join('\n\n');
      const container = await this.meta.graphPost(`${instagramAccountId}/media`, token, { image_url: imageUrl, caption });
      if (!container?.id) throw new ServiceUnavailableException('Instagram no devolvió el identificador de la publicación.');
      const published = await this.meta.graphPost(`${instagramAccountId}/media_publish`, token, { creation_id: container.id });
      return { ...published, creationId: container.id };
    }

    if (!targetPageId) throw new ServiceUnavailableException('Falta PAGE_ID para publicar. Conecta Facebook o configura META_PAGE_ID.');
    if (variant.placement === 'feed' || variant.placement === 'post') {
      // Photo post to page feed
      return this.meta.graphPost(`${targetPageId}/photos`, token, { url: imageUrl, caption: [variant.headline, variant.caption, ...(variant.hashtags ?? [])].filter(Boolean).join('\n\n'), published: true });
    }

    // Stories/Reels require more complex media upload and often different permissions/endpoints.
    // We create a draft-like record and return a clear unsupported message instead of faking publish.
    throw new ServiceUnavailableException(`Publicación automática para ${variant.placement} no está disponible con las credenciales/permisos actuales. Usa Feed/Post o configura permisos avanzados de Meta.`);
  }

  async publish(tenantId: string, id: string, input: PublishInput = {}) {
    const item = await this.get(tenantId, id);
    const placements = normalizePlacements(input.placements);
    const selected = item.variants.filter((v: any) => v.selected && placements.includes(v.placement));
    if (!selected.length) throw new BadRequestException('No hay ubicaciones seleccionadas para publicar');

    const results: any[] = [];
    for (const variant of selected) {
      try {
        const response = await this.publishVariant(tenantId, item, variant);
        await withTenant(tenantId, (tx) => tx.update(socialContentVariants).set({ status: 'published', publishResult: response, error: null, publishedAt: new Date(), updatedAt: new Date() }).where(eq(socialContentVariants.id, variant.id)));
        results.push({ variantId: variant.id, placement: variant.placement, status: 'published', response });
      } catch (error) {
        const message = (error as Error).message;
        await withTenant(tenantId, (tx) => tx.update(socialContentVariants).set({ status: 'error', error: message, updatedAt: new Date() }).where(eq(socialContentVariants.id, variant.id)));
        results.push({ variantId: variant.id, placement: variant.placement, status: 'error', error: message });
      }
    }

    const status = results.every((r) => r.status === 'published') ? 'published' : results.some((r) => r.status === 'published') ? 'partial' : 'error';
    await withTenant(tenantId, (tx) => tx.update(socialContentItems).set({ status, publishError: results.find((r) => r.error)?.error ?? null, updatedAt: new Date() }).where(eq(socialContentItems.id, id)));
    return { item: await this.get(tenantId, id), results };
  }
}