import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { MetaSocialService } from '../social/meta-social.service';

const database = vi.hoisted(() => {
  const mediaTable = {
    tableName: 'media',
    id: { tableName: 'media', name: 'id' },
    tenantId: { tableName: 'media', name: 'tenantId' },
  };
  const itemsTable = {
    tableName: 'items',
    id: { tableName: 'items', name: 'id' },
    tenantId: { tableName: 'items', name: 'tenantId' },
  };
  const variantsTable = {
    tableName: 'variants',
    id: { tableName: 'variants', name: 'id' },
    tenantId: { tableName: 'variants', name: 'tenantId' },
    contentId: { tableName: 'variants', name: 'contentId' },
    placement: { tableName: 'variants', name: 'placement' },
  };
  const state: {
    media: Array<Record<string, unknown>>;
    items: Array<Record<string, unknown>>;
    variants: Array<Record<string, unknown>>;
  } = {
    media: [],
    items: [],
    variants: [],
  };
  let nextId = 0;

  function tableRows(table: typeof mediaTable | typeof itemsTable | typeof variantsTable) {
    if (table.tableName === 'media') return state.media;
    return table.tableName === 'items' ? state.items : state.variants;
  }

  async function withTenant<T>(_tenantId: string, work: (tx: any) => Promise<T>): Promise<T> {
    const staged: Array<{ table: typeof mediaTable | typeof itemsTable | typeof variantsTable; row: Record<string, unknown> }> = [];
    const tx = {
      select: () => ({
        from: (table: typeof mediaTable | typeof itemsTable | typeof variantsTable) => ({
          where: (conditions: Array<{ column: { name: string }; value: unknown }>) => {
            const rows = tableRows(table).filter((row) =>
              conditions.every(({ column, value }) => row[column.name] === value),
            );
            return {
              limit: async () => rows.slice(0, 1),
              orderBy: async () => rows,
            };
          },
        }),
      }),
      insert: (table: typeof mediaTable | typeof itemsTable | typeof variantsTable) => ({
        values: (values: Record<string, unknown>) => {
          const row = { ...values, id: `row-${++nextId}` };
          const stage = () => {
            if (!staged.some((entry) => entry.row === row)) staged.push({ table, row });
          };
          return {
            returning: async () => {
              stage();
              return [row];
            },
            then: (resolve: (value: undefined) => unknown, reject: (error: unknown) => unknown) =>
              Promise.resolve().then(() => {
                stage();
                return undefined;
              }).then(resolve, reject),
          };
        },
      }),
      update: (table: typeof mediaTable | typeof itemsTable | typeof variantsTable) => ({
        set: (values: Record<string, unknown>) => ({
          where: async (conditions: Array<{ column: { name: string }; value: unknown }> | { column: { name: string }; value: unknown }) => {
            const filters = Array.isArray(conditions) ? conditions : [conditions];
            for (const row of tableRows(table)) {
              if (filters.every(({ column, value }) => row[column.name] === value)) Object.assign(row, values);
            }
          },
        }),
      }),
    };

    const result = await work(tx);
    for (const entry of staged) tableRows(entry.table).push(entry.row);
    return result;
  }

  return {
    mediaTable,
    itemsTable,
    variantsTable,
    state,
    withTenant,
    reset() {
      state.media.length = 0;
      state.items.length = 0;
      state.variants.length = 0;
      nextId = 0;
    },
  };
});

vi.mock('@sr/database', () => ({
  mediaFiles: database.mediaTable,
  socialContentItems: database.itemsTable,
  socialContentVariants: database.variantsTable,
  withTenant: database.withTenant,
}));

vi.mock('drizzle-orm', () => ({
  and: (...conditions: Array<{ column: { name: string }; value: unknown }>) => conditions,
  desc: (value: unknown) => value,
  eq: (column: { tableName: string; name: string }, value: unknown) => ({ column, value }),
}));

import { ReenManagerService } from './reenmanager.service';

afterEach(() => {
  database.reset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('ReenManagerService', () => {
  const integrations = {
    getOpenAiCredentials: vi.fn().mockResolvedValue({ apiKey: '', model: 'gpt-4o-mini' }),
  };

  it('returns generated content only after its transaction commits', async () => {
    vi.stubEnv('AI_API_KEY', '');
    vi.stubEnv('OPENAI_API_KEY', '');
    const service = new ReenManagerService({} as MetaSocialService, integrations as any);

    const content = await service.generate('tenant-1', 'user-1', {
      prompt: 'Preparar publicación de un producto de prueba',
      imageUrl: 'https://cdn.example.test/product.jpg',
      placements: ['feed', 'instagram_feed'],
    });

    expect(content.id).toBe('row-1');
    expect(content.variants).toHaveLength(5);
    expect(content.variants.find((variant) => variant.placement === 'feed')?.selected).toBe(true);
    expect(content.variants.find((variant) => variant.placement === 'instagram_feed')?.selected).toBe(true);
  });

  it('creates and stores an edited product image before generating its content previews', async () => {
    const storageRoot = await mkdtemp(path.join(os.tmpdir(), 'reenmanager-test-'));
    vi.stubEnv('STORAGE_LOCAL_DIR', storageRoot);
    vi.stubEnv('API_URL', 'https://api.example.test');
    vi.stubEnv('AI_API_KEY', 'test-image-key');
    vi.stubEnv('AI_IMAGE_MODEL', 'gpt-image-1');
    const sourcePath = path.join(storageRoot, 'tenant-2', 'source.jpg');
    await mkdir(path.dirname(sourcePath), { recursive: true });
    await writeFile(sourcePath, Buffer.from('source-image'));
    database.state.media.push({
      id: 'source-1',
      tenantId: 'tenant-2',
      filename: 'source.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 12,
      storageKey: 'tenant-2/source.jpg',
    });

    let requestedImageModel = '';
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/v1/images/edits')) {
        if (init?.body instanceof FormData) requestedImageModel = String(init.body.get('model') ?? '');
        return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from('edited-image').toString('base64') }] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ title: 'Imagen promocional', variants: [] }) } }] }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      integrations.getOpenAiCredentials.mockResolvedValue({ apiKey: 'test-image-key', model: 'gpt-4o-mini' });
      const service = new ReenManagerService({} as MetaSocialService, integrations as any);
      const content = await service.generate('tenant-2', 'user-2', {
        prompt: 'Editar la foto con un fondo de tienda moderno',
        imageMediaId: 'source-1',
        placements: ['feed'],
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(requestedImageModel).toBe('gpt-image-2.6-flare');
      expect(content.metadata).toMatchObject({ imageGeneratedByAi: true, sourceImageMediaId: 'source-1' });
      expect(content.imageUrl).toContain('/api/reenads/public/media/tenant-2/row-1');
      expect(content.variants).toHaveLength(5);
    } finally {
      await rm(storageRoot, { recursive: true, force: true });
    }
  });

  it('publishes an Instagram feed image through a media container', async () => {
    const graphPost = vi.fn()
      .mockResolvedValueOnce({ id: 'container-1' })
      .mockResolvedValueOnce({ id: 'instagram-post-1' });
    const meta = {
      getActiveToken: vi.fn().mockResolvedValue({
        token: 'meta-token',
        pageId: 'page-1',
        instagramAccountId: 'instagram-1',
      }),
      graphPost,
    } as unknown as MetaSocialService;
    database.state.items.push({
      id: 'content-1',
      tenantId: 'tenant-3',
      imageUrl: 'https://api.example.test/image.png',
      status: 'draft',
    });
    database.state.variants.push({
      id: 'variant-1',
      tenantId: 'tenant-3',
      contentId: 'content-1',
      placement: 'instagram_feed',
      selected: true,
      headline: 'Nuevo producto',
      caption: 'Descubre el producto',
      hashtags: ['#ReenWhats'],
      mediaUrl: 'https://api.example.test/image.png',
    });

    const service = new ReenManagerService(meta, integrations as any);
    const result = await service.publish('tenant-3', 'content-1', { placements: ['instagram_feed'] });

    expect(graphPost).toHaveBeenNthCalledWith(1, 'instagram-1/media', 'meta-token', {
      image_url: 'https://api.example.test/image.png',
      caption: 'Nuevo producto\n\nDescubre el producto\n\n#ReenWhats',
    });
    expect(graphPost).toHaveBeenNthCalledWith(2, 'instagram-1/media_publish', 'meta-token', {
      creation_id: 'container-1',
    });
    expect(result.results[0]).toMatchObject({ placement: 'instagram_feed', status: 'published' });
  });
});
