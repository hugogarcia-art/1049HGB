'use client';

import { useState } from 'react';
import {
  reenManagerGenerate,
  reenManagerList,
  reenManagerPublish,
  type SocialContentItem,
} from '@/lib/api';

const PLACEMENTS: { key: string; label: string; icon: string }[] = [
  { key: 'feed', label: 'Facebook Feed', icon: '📱' },
  { key: 'story', label: 'Facebook Stories', icon: '⭕' },
  { key: 'reel', label: 'Facebook Reels', icon: '▶️' },
  { key: 'post', label: 'Instagram Post', icon: '📸' },
  { key: 'all', label: 'Todas las ubicaciones', icon: '🌐' },
];

export default function ReenManagerPage() {
  const [prompt, setPrompt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [title, setTitle] = useState('');
  const [userId] = useState('user-1');
  const [selectedPlacements, setSelectedPlacements] = useState<string[]>(['feed', 'post']);
  const [strategy, setStrategy] = useState('Estrategia A');
  const [status, setStatus] = useState<'idle' | 'sending' | 'published'>('idle');
  const [content, setContent] = useState<SocialContentItem | null>(null);
  const [campaigns, setCampaigns] = useState<SocialContentItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const togglePlacement = (key: string) => {
    setSelectedPlacements((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setStatus('sending');

    try {
      const generated = await reenManagerGenerate({
        prompt,
        imageUrl: imageUrl || undefined,
        title: title || undefined,
        placements: selectedPlacements as any,
      });

      setContent(generated);
      setMessage('✅ Contenido generado con IA');
      setStatus('idle');

      // Recargar lista
      try {
        const list = await reenManagerList();
        setCampaigns(list);
      } catch {}
    } catch (err: any) {
      setError(err.message || 'Error generando contenido');
      setStatus('idle');
    }
  };

  const handlePublish = async () => {
    if (!content?.id) return;
    setStatus('published');
    try {
      await reenManagerPublish(content.id, {
        placements: selectedPlacements as any,
      });
      setMessage('✅ Publicado en ubicaciones seleccionadas');
      setStatus('published');
    } catch (err: any) {
      setError(err.message || 'Error publicando');
      setStatus('idle');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">ReenManager — Publicar en Facebook & Instagram</h1>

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

        <div className="bg-white rounded-xl shadow p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">1. Contenido para Redes Sociales</h2>
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Prompt / Instrucción
              </label>
              <input
                type="text"
                className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="Ej: Lanzamiento de nueva colección de ropa de verano"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Título (opcional)
              </label>
              <input
                type="text"
                className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="Oferta especial de verano"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                URL de la imagen o video
              </label>
              <input
                type="text"
                className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="https://tu-imagen.com/creativo.jpg"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={status === 'sending'}
              className="w-full bg-indigo-600 text-white py-3 rounded font-semibold hover:bg-indigo-700 disabled:bg-gray-300"
            >
              {status === 'sending' ? 'Generando con IA...' : 'Generar contenido con IA'}
            </button>
          </form>
        </div>

        {/* Selector de ubicaciones con previsualización */}
        <div className="mb-8">
          <h2 className="text-xl font-semibold mb-4">2. Elige dónde quieres que aparezca</h2>
          <p className="text-sm text-gray-600 mb-4">
            Puedes desmarcar las ubicaciones que NO quieras usar.
          </p>
          <div className="grid md:grid-cols-3 gap-4">
            {PLACEMENTS.map((placement) => {
              const isSelected = selectedPlacements.includes(placement.key);
              return (
                <div
                  key={placement.key}
                  className={`border rounded-xl p-4 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-indigo-50 border-indigo-200 shadow'
                      : 'bg-white border-gray-200 hover:border-gray-300'
                  }`}
                  onClick={() => togglePlacement(placement.key)}
                >
                  <div className="text-2xl mb-2">{placement.icon}</div>
                  <div className="font-medium text-gray-800">{placement.label}</div>
                  <div className="mt-3 flex items-center justify-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      className="rounded text-indigo-600 focus:ring-indigo-500"
                      readOnly
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Estrategia */}
        <div className="bg-white rounded-xl shadow p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">3. Estrategia de Publicación</h2>
          <select
            className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
          >
            <option value="Estrategia A">Estrategia A — Alcance amplio (Feed + Stories)</option>
            <option value="Estrategia B">Estrategia B — Enfoque Reels (video corto)</option>
            <option value="Estrategia C">Estrategia C — Solo Instagram (Feed + Reels)</option>
            <option value="Estrategia D">Estrategia D — Retargeting (usuarios previos)</option>
          </select>
        </div>

        {/* Resultado generado */}
        {content && (
          <div className="bg-white rounded-xl shadow p-6 mb-8">
            <h2 className="text-xl font-semibold mb-4">4. Contenido Generado</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <h3 className="font-medium text-gray-900 mb-2">Prompt:</h3>
                <p className="text-sm text-gray-600 mb-4">{content.prompt}</p>
                {content.imageUrl && (
                  <img src={content.imageUrl} alt="preview" className="w-full h-48 object-cover rounded-lg mb-4" />
                )}
              </div>
              <div>
                <h3 className="font-medium text-gray-900 mb-2">Variantes por ubicación:</h3>
                <div className="space-y-3">
                  {(content.variants || []).map((v) => (
                    <div key={v.id} className="p-3 border rounded-lg bg-gray-50">
                      <div className="flex justify-between items-start mb-1">
                        <span className="text-xs font-semibold bg-indigo-100 text-indigo-700 px-2 py-1 rounded">
                          {v.placement}
                        </span>
                        {v.selected && (
                          <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">Seleccionado</span>
                        )}
                      </div>
                      <p className="text-sm text-gray-700">{v.caption || 'Sin descripción'}</p>
                      {v.cta && <p className="text-xs text-gray-500 mt-1">CTA: {v.cta}</p>}
                    </div>
                  ))}
                  {content.variants?.length === 0 && (
                    <div className="text-gray-400 text-sm italic">Sin variantes generadas.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={handlePublish}
                disabled={status === 'published'}
                className="bg-indigo-600 text-white py-3 px-6 rounded font-semibold hover:bg-indigo-700 disabled:bg-gray-400"
              >
                {status === 'published' ? 'Publicado' : 'Publicar en ubicaciones seleccionadas'}
              </button>
            </div>
          </div>
        )}

        {/* Campañas */}
        <div>
          <h2 className="text-xl font-semibold mb-4">5. Tus Campañas en ReenManager</h2>
          <div className="space-y-3">
            {campaigns.map((c) => (
              <div key={c.id} className="flex justify-between items-center p-3 bg-white border rounded-lg">
                <div>
                  <div className="font-medium">{c.title || c.prompt?.slice(0, 50)}</div>
                  <div className="text-xs text-gray-500">
                    {c.placements?.join(', ') || 'Sin ubicaciones'}
                  </div>
                </div>
                <div className="flex gap-2">
                  <span
                    className={`px-2 py-1 rounded text-xs font-semibold ${
                      c.status === 'DRAFT' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                    }`}
                  >
                    {c.status === 'DRAFT' ? 'Borrador' : 'Publicado'}
                  </span>
                </div>
              </div>
            ))}
            {campaigns.length === 0 && (
              <div className="text-gray-400 text-sm italic">
                No hay campañas. Genera una arriba.
              </div>
            )}
          </div>
        </div>

        <div className="mt-8 text-xs text-gray-400 text-center">
          Nota: Conectado al backend real en http://localhost:4000/api. Las publicaciones reales en Meta requieren configurar credenciales de Facebook en el backend.
        </div>
      </div>
    </div>
  );
}
