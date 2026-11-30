'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image as ImageIcon, Megaphone, RefreshCw, Send, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, EmptyState, LoadingState, PageHeading, Pill } from '../ui';
import { MetaConnectionCard } from './MetaConnectionCard';

type AdCampaign = {
  id: string;
  prompt: string;
  imageUrl?: string;
  copy: string;
  status: string;
  createdAt: string;
};

export function ReenAdsModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [generated, setGenerated] = useState<{ id: string; copy: string; imageUrl?: string } | null>(null);

  const campaigns = useQuery({ queryKey: ['reenads'], queryFn: () => api.get<AdCampaign[]>('/reenads/campaigns').catch(() => []) });
  const metaConnection = useQuery({
    queryKey: ['meta-connection'],
    queryFn: () => api.get<{ status: string }>('/social/meta/connection'),
    retry: false,
  });

  const generate = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Selecciona una imagen');
      const media: any = await api.upload('/media', file, { kind: 'image' });
      const result: any = await api.post('/reenads/campaigns/generate', { prompt, imageMediaId: media.id });
      return result;
    },
    onSuccess: (result: any) => {
      setGenerated({ id: result.id, copy: result.primaryText ?? result.copy ?? '', imageUrl: result.imageUrl });
      notify(result.generatedByAi ? 'Campaña generada con IA' : 'Campaña preparada; configura una clave de IA para generar copy con IA.', result.generatedByAi ? 'success' : 'info');
      queryClient.invalidateQueries({ queryKey: ['reenads'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const publish = useMutation({
    mutationFn: (id: string) => api.post(`/reenads/campaigns/${id}/publish`, {}),
    onSuccess: (result: any) => {
      notify(result?.note ?? 'Anuncios creados en Meta y dejados pausados para revisión.', 'success');
      setGenerated(null);
      setPrompt('');
      setFile(null);
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: ['reenads'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  function handleFileChange(f: File | null) {
    setFile(f);
    if (f) {
      const url = URL.createObjectURL(f);
      setPreview(url);
    } else {
      setPreview(null);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="Marketing con IA"
        title="ReenAds"
        description="Genera campañas con IA y envíalas a Meta Ads para revisión antes de activarlas."
      />

      <MetaConnectionCard />

      <div className="grid-2">
        <Card title="Crear campaña con IA" subtitle="Sube una imagen y describe tu objetivo">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label">Imagen del anuncio</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              />
              {preview ? (
                <div style={{ marginTop: 10 }}>
                  <img src={preview} alt="preview" style={{ maxWidth: '100%', borderRadius: 12, border: '1px solid var(--border)' }} />
                </div>
              ) : null}
            </div>
            <div>
              <label className="label">Prompt / objetivo</label>
              <textarea
                className="input"
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ej: Promocionar auriculares inalámbricos con 30% de descuento para jóvenes de 18-30 años"
                style={{ resize: 'vertical' }}
              />
            </div>
            <button
              className="btn btn-primary"
              type="button"
              disabled={generate.isPending || !file || !prompt.trim()}
              onClick={() => generate.mutate()}
            >
              <Sparkles size={14} /> {generate.isPending ? 'Generando…' : 'Generar campaña con IA'}
            </button>
          </div>
        </Card>

        <Card title="Vista previa" subtitle="Copy generado por IA">
          {!generated ? (
            <EmptyState title="Sin campaña generada" description="Sube una imagen y escribe un prompt para generar tu anuncio." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {generated.imageUrl ? (
                <img src={generated.imageUrl} alt="ad" style={{ maxWidth: '100%', borderRadius: 12, border: '1px solid var(--border)' }} />
              ) : null}
              <div className="glass-subtle" style={{ padding: 12, fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                {generated.copy}
              </div>
              <button
                className="btn btn-primary"
                type="button"
                disabled={publish.isPending || metaConnection.data?.status !== 'connected'}
                onClick={() => publish.mutate(generated.id)}
              >
                <Send size={14} /> {publish.isPending ? 'Enviando a Meta…' : 'Crear anuncios pausados en Meta'}
              </button>
            </div>
          )}
        </Card>
      </div>

      <div style={{ marginTop: 18 }}>
        <Card title="Meta Pixel" subtitle="Código de seguimiento para Meta">
          <PixelForm />
        </Card>
      </div>

      <div style={{ marginTop: 18 }}>
        <Card title="Campañas generadas" subtitle="Historial de anuncios creados">
        {campaigns.isLoading ? <LoadingState /> : !campaigns.data?.length ? (
          <EmptyState title="Sin campañas" description="Las campañas generadas aparecerán aquí." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Prompt</th><th>Copy</th><th>Estado</th><th>Fecha</th></tr></thead>
              <tbody>
                {campaigns.data.map((c) => (
                  <tr key={c.id}>
                    <td style={{ fontSize: 11, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.prompt}</td>
                    <td style={{ fontSize: 11, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.copy}</td>
                    <td><Pill color={c.status === 'published' ? 'green' : 'orange'}>{c.status}</Pill></td>
                    <td style={{ fontSize: 10, color: 'var(--muted)' }}>{new Date(c.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      </div>
    </>
  );
}

function PixelForm() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [pixel, setPixel] = useState('');
  const status = useQuery({ queryKey: ['meta-pixel'], queryFn: () => api.get<{ pixelCode: string | null }>('/reenads/pixel').catch(() => ({ pixelCode: null })) });

  const save = useMutation({
    mutationFn: () => api.put('/reenads/pixel', { pixelCode: pixel }),
    onSuccess: () => { notify('Pixel guardado', 'success'); queryClient.invalidateQueries({ queryKey: ['meta-pixel'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  useEffect(() => { if (status.data?.pixelCode) setPixel(status.data.pixelCode); }, [status.data]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p style={{ fontSize: 11, color: 'var(--muted)', margin: 0 }}>
        Pega aquí el código del Pixel de Meta. Se inyectará en toda la plataforma para que Meta tenga acceso a los eventos de ReenAds y la app.
      </p>
      <textarea
        className="input"
        rows={4}
        value={pixel}
        onChange={(e) => setPixel(e.target.value)}
        placeholder="<script>...fbq('init', 'PIXEL_ID')...</script>"
        style={{ resize: 'vertical', fontFamily: 'monospace', fontSize: 10 }}
      />
      <button className="btn btn-primary" type="button" disabled={save.isPending || !pixel.trim()} onClick={() => save.mutate()}>
        {save.isPending ? 'Guardando…' : 'Guardar Pixel de Meta'}
      </button>
    </div>
  );
}
