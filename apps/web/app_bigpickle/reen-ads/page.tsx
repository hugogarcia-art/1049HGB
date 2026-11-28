'use client';

import { useState, useCallback } from 'react';
import {
  reenAdsGenerate,
  reenAdsList,
  reenAdsGet,
  reenAdsCreateStrategies,
  reenAdsPublish,
  type ReenAdsCampaign,
  type AdVariant,
} from '@/lib/api';

export default function ReenAdsPage() {
  const [prompt, setPrompt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [status, setStatus] = useState<'idle' | 'generating' | 'saving' | 'publishing'>('idle');
  const [campaign, setCampaign] = useState<ReenAdsCampaign | null>(null);
  const [campaigns, setCampaigns] = useState<ReenAdsCampaign[]>([]);
  const [selectedVariant, setSelectedVariant] = useState<AdVariant | null>(null);
  const [placements, setPlacements] = useState<string[]>(['feed', 'story', 'reel']);
  const [strategy, setStrategy] = useState('broad');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadCampaigns = useCallback(async () => {
    try {
      const list = await reenAdsList();
      setCampaigns(list);
    } catch (err) {
      console.error('Failed to load campaigns', err);
    }
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setStatus('generating');

    try {
      const generated = await reenAdsGenerate({
        prompt,
        imageUrl: imageUrl || undefined,
        name: `Campaña ${new Date().toLocaleDateString()}`,
        objective: 'OUTCOME_TRAFFIC',
        targetUrl: 'https://tu-sitio.com',
        cta: 'COMPRAR',
      });

      // El backend devuelve la campaña con variantes y copys
      setCampaign(generated);
      setStatus('idle');
      setMessage('✅ Opciones de anuncio generadas con IA');

      // Recargar lista
      await loadCampaigns();
    } catch (err: any) {
      setError(err.message || 'Error generando anuncios');
      setStatus('idle');
    }
  };

  const handleSelectVariant = (variant: AdVariant) => {
    setSelectedVariant(variant);
  };

  const togglePlacement = (p: string) => {
    setPlacements((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]
    );
  };

  const handleCreateStrategies = async () => {
    if (!campaign?.id || !selectedVariant?.id) return;
    setStatus('saving');
    try {
      await reenAdsCreateStrategies(campaign.id, selectedVariant.id);
      setMessage('✅ Estrategias creadas como borrador');
      setStatus('idle');
      await loadCampaigns();
    } catch (err: any) {
      setError(err.message || 'Error creando estrategias');
      setStatus('idle');
    }
  };

  const handlePublish = async () => {
    if (!campaign?.id || !selectedVariant?.id) return;
    setStatus('publishing');
    try {
      await reenAdsPublish(campaign.id, {
        publishToMeta: false, // primero se guarda como borrador en Ads Manager
        strategyId: undefined,
        variantId: selectedVariant.id,
      });
      setMessage('✅ Enviado a borrador en Administrador de Anuncios');
      setStatus('idle');
      await loadCampaigns();
    } catch (err: any) {
      setError(err.message || 'Error publicando');
      setStatus('idle');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">ReenAds — Creador de Anuncios con IA</h1>

        {error && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-lg text-green-800 text-sm">
            {message}
          </div>
        )}

        {/* Formulario de entrada */}
        <div className="bg-white rounded-xl shadow p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">1. Instrucción e Imagen</h2>
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Prompt / Instrucción
              </label>
              <input
                type="text"
                className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Ej: Venta de zapatos deportivos con descuento 50%"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                URL de la imagen (opcional)
              </label>
              <input
                type="text"
                className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="https://tu-imagen.com/foto.jpg"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={status === 'generating'}
              className="w-full bg-blue-600 text-white py-3 rounded font-semibold hover:bg-blue-700 disabled:bg-gray-300"
            >
              {status === 'generating' ? 'Generando opciones con IA...' : 'Generar 5 opciones de anuncio'}
            </button>
          </form>
        </div>

        {/* Opciones generadas */}
        {campaign && campaign.variants && campaign.variants.length > 0 && (
          <div className="mb-8">
            <h2 className="text-xl font-semibold mb-4">2. Opciones ganadoras (5 anuncios con 5 copys cada uno)</h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {campaign.variants.map((opt) => (
                <div key={opt.id} className="border rounded-xl p-4 bg-white shadow-sm">
                  <div className="flex justify-between items-start mb-3">
                    <span className="text-xs font-semibold bg-blue-100 text-blue-700 px-2 py-1 rounded">
                      Variante {opt.id?.slice(-4) || '?'}
                    </span>
                    <button
                      onClick={() => handleSelectVariant(opt)}
                      className={`text-sm font-medium ${selectedVariant?.id === opt.id ? 'text-blue-600' : 'text-gray-600'}`}
                    >
                      {selectedVariant?.id === opt.id ? '✓ Seleccionado' : 'Seleccionar'}
                    </button>
                  </div>

                  {opt.imageUrl && (
                    <img
                      src={opt.imageUrl}
                      alt="preview"
                      className="w-full h-48 object-cover rounded-lg mb-3"
                    />
                  )}

                  <h3 className="font-bold text-gray-900 mb-2">{opt.headline || 'Sin título'}</h3>
                  <p className="text-sm text-gray-600 mb-3">{opt.angle || ''}</p>

                  <div className="mb-3">
                    <span className="text-xs font-semibold text-gray-500 uppercase mb-1 block">
                      Copys ({opt.copies?.length || 0} variaciones):
                    </span>
                    <ul className="text-sm text-gray-700 space-y-1 list-disc list-inside">
                      {(opt.copies || []).map((copy, i) => (
                        <li key={copy.id || i} className="truncate">
                          {copy.primaryText || copy.headline || 'Copy ' + (i + 1)}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">
                      CTA: {opt.cta || 'COMPRAR'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Configuración */}
        {selectedVariant && (
          <div className="bg-white rounded-xl shadow p-6 mb-8">
            <h2 className="text-xl font-semibold mb-4">3. Configuración de Publicación</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Ubicaciones (desmarca las que NO quieras)
                </label>
                <div className="space-y-2">
                  {['feed', 'story', 'reel'].map((p) => (
                    <label key={p} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={placements.includes(p)}
                        onChange={() => togglePlacement(p)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span>{p.charAt(0).toUpperCase() + p.slice(1)}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Estrategia
                </label>
                <select
                  className="w-full border rounded px-3 py-2"
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value)}
                >
                  <option value="broad">Estrategia A — Tráfico frío (Broad)</option>
                  <option value="interest">Estrategia B — Intereses (Interest)</option>
                  <option value="lookalike">Estrategia C — Audiencia similar (Lookalike)</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={handleCreateStrategies}
                disabled={status === 'saving'}
                className="bg-gray-200 text-gray-800 py-3 px-6 rounded font-semibold hover:bg-gray-300 disabled:bg-gray-400"
              >
                {status === 'saving' ? 'Creando estrategias...' : 'Crear borradores de estrategia'}
              </button>
              <button
                onClick={handlePublish}
                disabled={status === 'publishing'}
                className="bg-green-600 text-white py-3 px-6 rounded font-semibold hover:bg-green-700 disabled:bg-gray-400"
              >
                {status === 'publishing' ? 'Publicando...' : 'Enviar a borrador en Ads Manager'}
              </button>
            </div>
          </div>
        )}

        {/* Campañas guardadas */}
        <div>
          <h2 className="text-xl font-semibold mb-4">4. Tus Campañas</h2>
          <div className="space-y-3">
            {campaigns.map((c) => (
              <div key={c.id} className="flex justify-between items-center p-3 bg-white border rounded-lg">
                <div>
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-gray-500">
                    {c.variants?.length || 0} variantes • {c.strategies?.length || 0} estrategias
                  </div>
                </div>
                <div className="flex gap-2">
                  <span
                    className={`px-2 py-1 rounded text-xs font-semibold ${
                      c.status === 'DRAFT' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                    }`}
                  >
                    {c.status === 'DRAFT' ? 'Borrador' : 'Activo'}
                  </span>
                  {c.status === 'DRAFT' && (
                    <button
                      onClick={() => reenAdsPublish(c.id, { publishToMeta: false, variantId: c.variants?.[0]?.id })}
                      className="text-xs bg-blue-600 text-white px-2 py-1 rounded hover:bg-blue-700"
                    >
                      Publicar
                    </button>
                  )}
                </div>
              </div>
            ))}
            {campaigns.length === 0 && (
              <div className="text-gray-400 text-sm italic">Aún no hay campañas generadas.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
