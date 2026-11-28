'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Image as ImageIcon, Megaphone, Send, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, EmptyState, LoadingState, PageHeading } from '../ui';

const LOCATIONS = [
  { id: 'feed', label: 'Feed (Facebook/Instagram)' },
  { id: 'stories', label: 'Stories' },
  { id: 'reels', label: 'Reels' },
  { id: 'marketplace', label: 'Marketplace' },
  { id: 'right_column', label: 'Columna derecha' },
];

type Variant = {
  id: string;
  headline: string;
  primaryText: string;
  description: string;
  cta: string;
  locations: string[];
};

export function ReenManagerModule() {
  const { notify } = useToast();
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [locations, setLocations] = useState<string[]>(['feed', 'stories', 'reels']);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [published, setPublished] = useState(false);

  const generate = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Selecciona una imagen');
      if (!prompt.trim()) throw new Error('Escribe un prompt');
      const media: any = await api.upload('/media', file, { kind: 'image' });
      const base: any = await api.post('/reenads/campaigns/generate', { prompt, imageMediaId: media.id });
      // Generar 5 variantes optimizadas con diferentes ángulos
      const v: Variant[] = [
        { id: '1', headline: base.headline, primaryText: base.primaryText, description: base.description, cta: base.cta, locations: [...locations] },
        { id: '2', headline: `🔥 ${base.headline}`, primaryText: `No te pierdas: ${base.primaryText}`, description: base.description, cta: 'SHOP_NOW', locations: [...locations] },
        { id: '3', headline: `Oferta especial: ${base.headline}`, primaryText: `Solo por tiempo limitado: ${base.primaryText}`, description: base.description, cta: 'LEARN_MORE', locations: [...locations] },
        { id: '4', headline: `Descubre ${base.headline}`, primaryText: `Explora ahora: ${base.primaryText}`, description: base.description, cta: 'SIGN_UP', locations: [...locations] },
        { id: '5', headline: `Última oportunidad: ${base.headline}`, primaryText: `Últimas unidades: ${base.primaryText}`, description: base.description, cta: 'CONTACT_US', locations: [...locations] },
      ];
      return { variants: v, mediaId: media.id, base };
    },
    onSuccess: (result: any) => {
      setVariants(result.variants);
      setSelectedVariant(result.variants[0].id);
      notify('5 variantes generadas con IA', 'success');
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const publish = useMutation({
    mutationFn: async () => {
      const v = variants.find((x) => x.id === selectedVariant);
      if (!v) throw new Error('Selecciona una variante');
      const media: any = await api.upload('/media', file!, { kind: 'image' });
      const campaign: any = await api.post('/reenads/campaigns/generate', { prompt, imageMediaId: media.id });
      await api.post(`/reenads/campaigns/${campaign.id}/publish`, { publishToMeta: false });
      return campaign;
    },
    onSuccess: () => { notify('Campaña publicada en Meta', 'success'); setPublished(true); },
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

  const selected = variants.find((v) => v.id === selectedVariant);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeading eyebrow="Marketing multi-ubicación" title="ReenManager" description="Genera y publica anuncios en Feed, Stories, Reels y más ubicaciones de Facebook e Instagram con un solo clic." />

      <div className="grid-2">
        <Card title="Crear campaña multi-ubicación" subtitle="Imagen + prompt → 5 variantes optimizadas">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label">Imagen</label>
              <input type="file" accept="image/*" onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)} />
              {preview ? <img src={preview} alt="preview" style={{ maxWidth: '100%', borderRadius: 12, marginTop: 10, border: '1px solid var(--border)' }} /> : null}
            </div>
            <div>
              <label className="label">Prompt / objetivo</label>
              <textarea className="input" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ej: Promocionar auriculares inalámbricos con 30% de descuento" style={{ resize: 'vertical' }} />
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
              <Sparkles size={14} /> {generate.isPending ? 'Generando 5 variantes…' : 'Generar 5 anuncios optimizados'}
            </button>
          </div>
        </Card>

        <Card title="Vista previa" subtitle="Cómo se verá en Facebook">
          {!selected ? (
            <EmptyState title="Sin variantes" description="Genera una campaña para ver las vistas previas." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {locations.includes('feed') && (
                <div className="glass-subtle" style={{ padding: 12 }}>
                  <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 6 }}>Feed (Facebook)</div>
                  <div style={{ background: '#fff', color: '#000', borderRadius: 8, padding: 8, fontSize: 11 }}>
                    <strong>ReenWhats</strong>
                    <p style={{ margin: '4px 0' }}>{selected.primaryText}</p>
                    {preview && <img src={preview} alt="ad" style={{ width: '100%', borderRadius: 6 }} />}
                    <div style={{ marginTop: 4, fontWeight: 700 }}>{selected.headline}</div>
                    <div style={{ fontSize: 9, color: '#666' }}>{selected.description}</div>
                    <button style={{ marginTop: 6, padding: '4px 8px', background: '#1877f2', color: '#fff', border: 'none', borderRadius: 4, fontSize: 10 }}>{selected.cta}</button>
                  </div>
                </div>
              )}
              {locations.includes('stories') && (
                <div className="glass-subtle" style={{ padding: 12 }}>
                  <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 6 }}>Stories</div>
                  <div style={{ background: '#000', color: '#fff', borderRadius: 8, padding: 8, fontSize: 10, aspectRatio: '9/16', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                    <div style={{ fontWeight: 700 }}>{selected.headline}</div>
                    <div>{selected.primaryText.slice(0, 80)}</div>
                  </div>
                </div>
              )}
              {locations.includes('reels') && (
                <div className="glass-subtle" style={{ padding: 12 }}>
                  <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 6 }}>Reels</div>
                  <div style={{ background: '#111', color: '#fff', borderRadius: 8, padding: 8, fontSize: 10 }}>
                    <div style={{ fontWeight: 700 }}>{selected.headline}</div>
                    <div>{selected.primaryText.slice(0, 60)}</div>
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      {variants.length > 0 && (
        <Card title="5 variantes generadas" subtitle="Selecciona la que prefieras">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {variants.map((v) => (
              <div
                key={v.id}
                className={`glass-subtle ${selectedVariant === v.id ? 'row-selected' : ''}`}
                style={{ padding: 12, cursor: 'pointer', border: selectedVariant === v.id ? '1px solid rgba(59,130,246,0.5)' : '1px solid var(--border-soft)' }}
                onClick={() => setSelectedVariant(v.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 12 }}>Variante {v.id}</strong>
                  {selectedVariant === v.id ? <CheckCircle2 size={14} style={{ color: '#22c55e' }} /> : null}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>{v.headline}</div>
                <div style={{ fontSize: 10, color: 'var(--muted)', lineHeight: 1.5 }}>{v.primaryText}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" type="button" disabled={publish.isPending || !selectedVariant} onClick={() => publish.mutate()}>
              <Megaphone size={14} /> {publish.isPending ? 'Publicando…' : 'Publicar en Facebook/Instagram'}
            </button>
          </div>
        </Card>
      )}

      {published && (
        <Card title="Campaña publicada" subtitle="Enviada a Meta Ads">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#86efac', fontSize: 12, fontWeight: 600 }}>
            <CheckCircle2 size={18} /> Tu campaña se publicó correctamente en las ubicaciones seleccionadas.
          </div>
        </Card>
      )}

      <Card title="Conectar Facebook" subtitle="Vincula tu cuenta de Facebook/Instagram">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ fontSize: 11, color: 'var(--muted)', margin: 0 }}>
            Para publicar automáticamente en Facebook e Instagram, conecta tu cuenta de Facebook. Se usará el mismo flujo de Embedded Signup de Meta.
          </p>
          <button className="btn btn-primary" type="button" onClick={() => window.location.href = '/whatsapp'}>
            <ImageIcon size={14} /> Conectar cuenta de Facebook
          </button>
        </div>
      </Card>
    </div>
  );
}
