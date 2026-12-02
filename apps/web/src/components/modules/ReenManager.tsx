'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Megaphone, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, EmptyState, PageHeading } from '../ui';
import { MetaConnectionCard } from './MetaConnectionCard';

const LOCATIONS = [
  { id: 'feed', label: 'Feed de página (Facebook)' },
  { id: 'post', label: 'Publicación de página (Facebook)' },
  { id: 'instagram_feed', label: 'Feed de Instagram' },
  { id: 'story', label: 'Historias (vista previa; publicación no disponible)' },
  { id: 'reel', label: 'Reels (vista previa; publicación no disponible)' },
];

type Variant = {
  id: string;
  placement: string;
  headline: string;
  caption: string;
  cta: string | null;
  hashtags: string[] | null;
  selected: boolean;
  preview?: { ratio?: string; imageUrl?: string | null } | null;
};

type SocialContent = {
  id: string;
  title: string;
  generatedByAi: boolean;
  imageUrl?: string | null;
  metadata?: { imageGeneratedByAi?: boolean } | null;
  variants: Variant[];
};

type MetaConnection = {
  status: string;
  selectedPageId?: string | null;
  pages?: Array<{ id: string; name: string }>;
  instagramAccounts?: Array<{ id: string; username?: string; pageId?: string; pageName?: string }>;
};

export function ReenManagerModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [locations, setLocations] = useState<string[]>(LOCATIONS.map((location) => location.id));
  const [content, setContent] = useState<SocialContent | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const metaConnection = useQuery({
    queryKey: ['meta-connection'],
    queryFn: () => api.get<MetaConnection>('/social/meta/connection'),
    retry: false,
  });

  const selectPage = useMutation({
    mutationFn: (pageId: string) => api.patch<MetaConnection>('/social/meta/connection', { pageId }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['meta-connection'] });
      notify('Página de Facebook seleccionada.', 'success');
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const generate = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Selecciona una imagen');
      if (!prompt.trim()) throw new Error('Escribe un prompt');
      const media = await api.upload<{ id: string }>('/media', file, { kind: 'image' });
      return api.post<SocialContent>('/reenmanager/content/generate', {
        prompt,
        imageMediaId: media.id,
        placements: locations,
      });
    },
    onSuccess: (result) => {
      setContent(result);
      if (result.imageUrl) setPreview(result.imageUrl);
      setSelectedVariant(result.variants.find((variant) => variant.selected)?.id ?? null);
      setPublished(false);
      notify(
        result.metadata?.imageGeneratedByAi
          ? 'Imagen editada y contenido preparados con IA.'
          : result.generatedByAi
            ? 'Contenido generado con IA.'
            : 'Contenido preparado con texto básico; configura una clave de IA para generar copy con IA.',
        result.metadata?.imageGeneratedByAi || result.generatedByAi ? 'success' : 'info',
      );
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const publish = useMutation({
    mutationFn: async () => {
      if (!content) throw new Error('Genera primero el contenido');
      const variant = content.variants.find((item) => item.id === selectedVariant);
      if (!variant) throw new Error('Selecciona una publicación');
      if (!['feed', 'post', 'instagram_feed'].includes(variant.placement)) {
        throw new Error('La publicación automática solo está disponible para los feeds de Facebook e Instagram.');
      }
      await api.patch(`/reenmanager/content/${content.id}`, {
        variants: content.variants.map((item) => ({ id: item.id, selected: item.id === variant.id })),
      });
      return api.post<{ item: SocialContent; results: Array<{ status: string; error?: string; placement?: string }> }>(
        `/reenmanager/content/${content.id}/publish`,
        { placements: [variant.placement] },
      );
    },
    onSuccess: (result) => {
      setContent(result.item);
      const failed = result.results.find((item) => item.status !== 'published');
      if (failed) {
        notify(failed.error ?? 'Meta no publicó el contenido. Revisa los permisos de la página.', 'error');
        setPublished(false);
        return;
      }
      notify(
        result.results.some((item) => item.placement === 'instagram_feed')
          ? 'Publicación enviada a Instagram.'
          : 'Publicación enviada a la página de Facebook.',
        'success',
      );
      setPublished(true);
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  function handleFileChange(f: File | null) {
    setFile(f);
    if (f) setPreview(URL.createObjectURL(f));
    else setPreview(null);
  }

  function toggleLocation(id: string) {
    setLocations((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }

  const selected = content?.variants.find((variant) => variant.id === selectedVariant);
  const selectedPage = metaConnection.data?.pages?.find((page) => page.id === metaConnection.data?.selectedPageId);
  const selectedInstagram = metaConnection.data?.instagramAccounts?.find((account) => account.pageId === metaConnection.data?.selectedPageId);
  const canPublishSelected = selected
    ? ['feed', 'post'].includes(selected.placement) || (selected.placement === 'instagram_feed' && Boolean(selectedInstagram))
    : false;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeading eyebrow="Marketing social" title="ReenManager" description="Conecta Facebook e Instagram Business y publica contenido en el feed de tu página." />
      <MetaConnectionCard />

      <div className="grid-2">
        <Card title="Crear publicación" subtitle="La IA edita la imagen del producto y prepara el contenido">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label" htmlFor="reenmanager-facebook-page">Página de Facebook</label>
              <select
                id="reenmanager-facebook-page"
                className="input"
                value={metaConnection.data?.selectedPageId ?? ''}
                disabled={metaConnection.data?.status !== 'connected' || !metaConnection.data?.pages?.length || selectPage.isPending}
                onChange={(event) => selectPage.mutate(event.target.value)}
              >
                <option value="">
                  {metaConnection.data?.status === 'connected' ? 'Elige una página' : 'Conecta primero Facebook'}
                </option>
                {(metaConnection.data?.pages ?? []).map((page) => (
                  <option key={page.id} value={page.id}>{page.name}</option>
                ))}
              </select>
              {metaConnection.data?.status === 'connected' && !metaConnection.data?.pages?.length ? (
                <div style={{ marginTop: 6, color: 'var(--muted)', fontSize: 10 }}>
                  No se encontraron páginas. Actualiza la conexión de Facebook para volver a autorizar las páginas disponibles.
                </div>
              ) : null}
              {selectedInstagram ? (
                <div style={{ marginTop: 6, color: 'var(--muted)', fontSize: 10 }}>
                  Instagram vinculado: @{selectedInstagram.username ?? selectedInstagram.id}
                </div>
              ) : null}
              {metaConnection.data?.status === 'connected' && metaConnection.data?.selectedPageId && !selectedInstagram ? (
                <div style={{ marginTop: 6, color: 'var(--muted)', fontSize: 10 }}>
                  Esta página no tiene un Instagram Business vinculado; podrás ver la vista previa, pero no publicar en Instagram.
                </div>
              ) : null}
            </div>
            <div>
              <label className="label">Imagen</label>
              <input type="file" accept="image/*" onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)} />
              {preview ? <img src={preview} alt="preview" style={{ maxWidth: '100%', borderRadius: 12, marginTop: 10, border: '1px solid var(--border)' }} /> : null}
            </div>
            <div>
              <label className="label">Prompt / objetivo</label>
              <textarea className="input" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe cómo quieres editar la imagen y qué destacar del producto" style={{ resize: 'vertical' }} />
              <div style={{ marginTop: 6, color: 'var(--muted)', fontSize: 10, lineHeight: 1.5 }}>
                La foto y el prompt se envían al proveedor de IA configurado para editar la imagen; puede consumir créditos.
              </div>
            </div>
            <div>
              <label className="label">Ubicaciones</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {LOCATIONS.map((loc) => (
                  <label key={loc.id} className="check-label">
                    <input type="checkbox" checked={locations.includes(loc.id)} onChange={() => toggleLocation(loc.id)} />
                    {loc.label}
                  </label>
                ))}
              </div>
            </div>
            <button className="btn btn-primary" type="button" disabled={generate.isPending || !file || !prompt.trim() || locations.length === 0} onClick={() => generate.mutate()}>
              <Sparkles size={14} /> {generate.isPending ? 'Generando…' : 'Generar contenido'}
            </button>
          </div>
        </Card>

        <Card title="Vista previa" subtitle="Selecciona una ubicación para ver su formato">
          {!selected ? (
            <EmptyState title="Sin variantes" description="Genera una campaña para ver las vistas previas." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="glass-subtle" style={{ padding: 12 }}>
                <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 6 }}>
                  {LOCATIONS.find((location) => location.id === selected.placement)?.label}
                </div>
                <div style={{ background: '#fff', color: '#000', borderRadius: 8, padding: 8, fontSize: 11 }}>
                  <strong>{selected.placement === 'instagram_feed'
                    ? selectedInstagram?.username ? `@${selectedInstagram.username}` : selectedPage?.name ?? 'Instagram'
                    : selectedPage?.name ?? content?.title ?? 'ReenWhats'}</strong>
                  <p style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{selected.caption}</p>
                  {preview || selected.preview?.imageUrl ? (
                    <img
                      src={preview ?? selected.preview?.imageUrl ?? ''}
                      alt={`Vista previa: ${selected.placement}`}
                      style={{
                        display: 'block',
                        width: selected.preview?.ratio === '9:16' ? 'min(100%, 240px)' : '100%',
                        aspectRatio: selected.preview?.ratio === '9:16' ? '9 / 16' : '1 / 1',
                        objectFit: 'cover',
                        borderRadius: 6,
                        margin: '0 auto',
                      }}
                    />
                  ) : null}
                  {selected.headline ? <div style={{ marginTop: 4, fontWeight: 700 }}>{selected.headline}</div> : null}
                  {selected.cta ? <div style={{ marginTop: 6, color: '#1877f2', fontWeight: 600 }}>{selected.cta}</div> : null}
                  {selected.hashtags?.length ? <div style={{ marginTop: 6, color: '#1877f2' }}>{selected.hashtags.join(' ')}</div> : null}
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {content ? (
        <Card title="Contenido generado por ubicación" subtitle="Selecciona la publicación de Facebook que deseas enviar">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {content.variants.filter((variant) => locations.includes(variant.placement)).map((v) => (
              <div
                key={v.id}
                className={`glass-subtle ${selectedVariant === v.id ? 'row-selected' : ''}`}
                style={{ padding: 12, cursor: 'pointer', border: selectedVariant === v.id ? '1px solid rgba(59,130,246,0.5)' : '1px solid var(--border-soft)' }}
                onClick={() => setSelectedVariant(v.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 12 }}>{LOCATIONS.find((location) => location.id === v.placement)?.label}</strong>
                  {selectedVariant === v.id ? <CheckCircle2 size={14} style={{ color: '#22c55e' }} /> : null}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>{v.headline}</div>
                <div style={{ fontSize: 10, color: 'var(--muted)', lineHeight: 1.5 }}>{v.caption}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" type="button" disabled={publish.isPending || !selectedVariant || !canPublishSelected || !metaConnection.data?.selectedPageId} onClick={() => publish.mutate()}>
              <Megaphone size={14} /> {publish.isPending
                ? 'Publicando…'
                : canPublishSelected
                  ? selected?.placement === 'instagram_feed' ? 'Publicar en Instagram' : 'Publicar en Facebook'
                  : 'Solo vista previa'}
            </button>
          </div>
        </Card>
      ) : null}

      {published && (
        <Card title="Publicación enviada" subtitle="Publicada en el feed de la página de Facebook">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#86efac', fontSize: 12, fontWeight: 600 }}>
            <CheckCircle2 size={18} /> Facebook aceptó la publicación.
          </div>
        </Card>
      )}
    </div>
  );
}
