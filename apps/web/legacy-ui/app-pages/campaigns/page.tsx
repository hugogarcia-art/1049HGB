'use client';

import { useEffect, useState } from 'react';
import { Copy, Play, Plus, Megaphone, CheckCircle2, Send } from 'lucide-react';
import { clientApi, errorMessage } from '@/lib/api';
import { Badge, EmptyState, GlassCard, Modal, PageHeader, ProgressBar } from '@/components/ui';

interface Campaign {
  id: string;
  name: string;
  type: string;
  status: string;
  templateName: string | null;
  rateLimitPerMinute: number;
  createdAt: string;
  stats?: { total: number; sent: number; delivered: number; read: number; failed: number };
}

interface Segment { id: string; name: string }

const EMPTY = {
  name: '',
  type: 'service',
  segmentId: '',
  templateName: '',
  rateLimitPerMinute: 80,
  scheduledAt: '',
  content: '',
};

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const [c, s] = await Promise.all([
        clientApi<Campaign[]>('/campaigns'),
        clientApi<Segment[]>('/segments'),
      ]);
      setCampaigns(c);
      setSegments(s);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  useEffect(() => { load(); }, []);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await clientApi('/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          segmentId: form.segmentId || undefined,
          rateLimitPerMinute: Number(form.rateLimitPerMinute),
          scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : undefined,
          content: form.content ? { body: form.content } : {},
        }),
      });
      setOpen(false);
      setForm(EMPTY);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function action(id: string, kind: 'launch' | 'duplicate' | 'dispatch') {
    setNotice('');
    setError('');
    try {
      const result = await clientApi<any>(`/campaigns/${id}/${kind}`, { method: 'POST' });
      if (kind === 'launch') setNotice(`Campaña preparada con ${result.recipients} destinatarios elegibles.`);
      else if (kind === 'duplicate') setNotice('Campaña duplicada como borrador.');
      else setNotice(`Envío: ${result.sent} aceptados, ${result.failed} fallidos, ${result.skipped} omitidos. Pendientes: ${result.remaining}.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <PageHeader
        title="Campañas"
        subtitle="Remarketing segmentado con respeto al consentimiento, ventanas de 24 h y plantillas aprobadas."
        actions={<button className="btn btn-primary" onClick={() => setOpen(true)}><Plus size={15} /> Nueva campaña</button>}
      />
      {error ? <div className="glass mb-4 border-red-400/30 p-4 text-xs text-red-300">{error}</div> : null}
      {notice ? <div className="glass mb-4 border-emerald-400/30 p-4 text-xs text-emerald-300">{notice}</div> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard className="p-5 lg:col-span-2">
          <h2 className="mb-4 text-sm font-bold">Campañas recientes</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>Campaña</th><th>Estado</th><th>Destinatarios</th><th>Entregados</th><th>Leídos</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                {campaigns.map((campaign) => (
                  <tr key={campaign.id}>
                    <td>
                      <p className="font-semibold">{campaign.name}</p>
                      <p className="text-muted text-[10px]">{campaign.type} · {campaign.rateLimitPerMinute}/min</p>
                    </td>
                    <td><Badge className={campaign.status === 'running' ? 'badge-green' : campaign.status === 'failed' ? 'badge-red' : 'badge-blue'}>{campaign.status}</Badge></td>
                    <td>{campaign.stats?.total ?? 0}</td>
                    <td>{campaign.stats?.delivered ?? 0}</td>
                    <td>{campaign.stats?.read ?? 0}</td>
                    <td>
                      <div className="flex gap-1">
                        <button className="btn btn-sm" disabled={campaign.status === 'running'} onClick={() => action(campaign.id, 'launch')} title="Preparar destinatarios"><Play size={13} /></button>
                        <button className="btn btn-sm" onClick={() => action(campaign.id, 'dispatch')} title="Enviar pendientes"><Send size={13} /></button>
                        <button className="btn btn-sm" onClick={() => action(campaign.id, 'duplicate')} title="Duplicar"><Copy size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!campaigns.length ? <EmptyState title="Sin campañas" description="Crea una campaña para empezar a recuperar contactos." /> : null}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <h2 className="mb-3 text-sm font-bold">Segmentos</h2>
          <div className="space-y-2">
            {segments.map((segment) => (
              <div key={segment.id} className="glass-subtle p-3">
                <p className="text-xs font-semibold">{segment.name}</p>
                <p className="text-muted text-[10px]">ID {segment.id.slice(0, 8)}</p>
              </div>
            ))}
            {!segments.length ? <p className="text-muted py-6 text-center text-xs">Aún no hay segmentos guardados.</p> : null}
          </div>
          <div className="mt-5 rounded-xl border border-blue-400/20 bg-blue-500/5 p-3">
            <div className="mb-2 flex items-center gap-2"><CheckCircle2 size={14} className="text-blue-300" /><p className="text-xs font-semibold">Reglas aplicadas</p></div>
            <ul className="text-muted space-y-1 text-[10px]">
              <li>• Solo contactos con consentimiento válido.</li>
              <li>• Excluidos y archivados fuera de cada envío.</li>
              <li>• Límite configurable por minuto (máx. 1000).</li>
              <li>• Fuera de 24 h se exige plantilla aprobada.</li>
            </ul>
          </div>
        </GlassCard>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Nueva campaña" width="max-w-2xl">
        <form className="space-y-4" onSubmit={create}>
          <div>
            <label className="label">Nombre</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Tipo</label>
              <select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="service">Servicio (ventana de 24 h)</option>
                <option value="template">Plantilla aprobada</option>
              </select>
            </div>
            <div>
              <label className="label">Segmento</label>
              <select className="select" value={form.segmentId} onChange={(e) => setForm({ ...form, segmentId: e.target.value })}>
                <option value="">Sin segmento (usar clasificación)</option>
                {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Plantilla aprobada (opcional)</label>
              <input className="input" value={form.templateName} onChange={(e) => setForm({ ...form, templateName: e.target.value })} />
            </div>
            <div>
              <label className="label">Mensajes por minuto</label>
              <input className="input" type="number" min={1} max={1000} value={form.rateLimitPerMinute} onChange={(e) => setForm({ ...form, rateLimitPerMinute: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <label className="label">Programación (opcional)</label>
            <input className="input" type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
          </div>
          <div>
            <label className="label">Mensaje base</label>
            <textarea className="textarea" rows={3} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="Solo se enviará a contactos con consentimiento y dentro de la ventana permitida." />
          </div>
          <button className="btn btn-primary w-full" disabled={saving}><Megaphone size={15} /> {saving ? 'Creando…' : 'Crear campaña'}</button>
        </form>
      </Modal>
    </>
  );
}
