'use client';

import { useEffect, useState } from 'react';
import { Download, Search, Plus, RefreshCw, Trash2, Archive, Tag, UserPlus } from 'lucide-react';
import { CLASSIFICATION_LABELS, classificationBadge, clientApi, errorMessage } from '@/lib/api';
import { Badge, EmptyState, GlassCard, Modal, PageHeader } from '@/components/ui';

interface Contact {
  id: string;
  name: string | null;
  phoneE164: string;
  classification: string;
  consentStatus: string;
  lastInteractionAt: string | null;
  tags: string[];
}

interface ListResponse {
  items: Contact[];
  total: number;
  page: number;
  pageSize: number;
}

const EMPTY_FORM = {
  name: '',
  phoneE164: '',
  consentStatus: 'unknown',
  classification: 'new',
  productInterest: '',
  tags: '',
};

export default function ContactsPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [search, setSearch] = useState('');
  const [classification, setClassification] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (search) params.set('search', search);
    if (classification) params.set('classification', classification);
    try {
      setData(await clientApi<ListResponse>(`/contacts?${params}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [page, search, classification]);

  async function createContact(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await clientApi('/contacts', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      });
      setOpen(false);
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function bulk(type: string, value?: string) {
    if (!selected.size) return;
    try {
      await clientApi('/contacts/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids: [...selected], action: { type, value } }),
      });
      setSelected(new Set());
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function exportCsv() {
    const token = document.cookie.match(/sr_session=([^;]+)/)?.[1];
    const url = `/api/contacts/export.csv${token ? `?token=${token}` : ''}`;
    window.open(url, '_blank', 'noopener');
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <PageHeader
        title="Contactos"
        subtitle="Captación automática desde WhatsApp, importación CSV y clasificación con evidencia."
        actions={
          <>
            <button className="btn" onClick={exportCsv}><Download size={14} /> Exportar</button>
            <button className="btn btn-primary" onClick={() => setOpen(true)}><Plus size={15} /> Nuevo contacto</button>
          </>
        }
      />

      {error ? <div className="glass mb-5 border-red-400/30 p-4 text-xs text-red-300">{error}</div> : null}

      <GlassCard className="p-4 md:p-5">
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={14} className="text-muted absolute top-1/2 left-3 -translate-y-1/2" />
            <input className="input pl-9" placeholder="Buscar por nombre o WhatsApp" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select className="select w-auto" value={classification} onChange={(e) => { setClassification(e.target.value); setPage(1); }}>
            <option value="">Todas las clasificaciones</option>
            {Object.entries(CLASSIFICATION_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <button className="btn" onClick={load}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
        </div>

        {selected.size ? (
          <div className="glass-subtle mb-3 flex flex-wrap items-center gap-2 p-2">
            <span className="text-xs font-semibold">{selected.size} seleccionados</span>
            <button className="btn btn-sm" onClick={() => bulk('classify', 'hot')}><Tag size={13} /> Caliente</button>
            <button className="btn btn-sm" onClick={() => bulk('consent_opt_out')}>Baja</button>
            <button className="btn btn-sm" onClick={() => bulk('archive')}><Archive size={13} /> Archivar</button>
            <button className="btn btn-sm btn-danger" onClick={() => bulk('delete')}><Trash2 size={13} /> Eliminar</button>
            <button className="btn btn-sm" onClick={() => setSelected(new Set())}>Limpiar</button>
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="w-9">
                  <input
                    type="checkbox"
                    checked={Boolean(data?.items.length) && selected.size === data?.items.length}
                    onChange={(e) => setSelected(e.target.checked ? new Set(data?.items.map((c) => c.id)) : new Set())}
                  />
                </th>
                <th>Contacto</th>
                <th>Clasificación</th>
                <th>Consentimiento</th>
                <th>Etiquetas</th>
                <th>Última interacción</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((contact) => (
                <tr key={contact.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.has(contact.id)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(contact.id); else next.delete(contact.id);
                        setSelected(next);
                      }}
                    />
                  </td>
                  <td>
                    <p className="font-semibold">{contact.name || 'Sin nombre'}</p>
                    <p className="text-muted text-[10px]">{contact.phoneE164}</p>
                  </td>
                  <td><Badge className={classificationBadge(contact.classification)}>{CLASSIFICATION_LABELS[contact.classification] ?? contact.classification}</Badge></td>
                  <td><Badge className={contact.consentStatus === 'opted_in' ? 'badge-green' : contact.consentStatus === 'opted_out' ? 'badge-red' : ''}>{contact.consentStatus}</Badge></td>
                  <td className="text-muted">{contact.tags.join(', ') || '—'}</td>
                  <td className="text-muted">{contact.lastInteractionAt ? new Date(contact.lastInteractionAt).toLocaleString('es-BO') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !data?.items.length ? <EmptyState title="Sin contactos" description="Importa un CSV o conecta WhatsApp para capturar contactos automáticamente." /> : null}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-muted text-[11px]">{data?.total ?? 0} contactos</p>
          <div className="flex items-center gap-2">
            <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
            <span className="text-xs">{page} / {totalPages}</span>
            <button className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Siguiente</button>
          </div>
        </div>
      </GlassCard>

      <Modal open={open} onClose={() => setOpen(false)} title="Nuevo contacto">
        <form className="space-y-4" onSubmit={createContact}>
          <div>
            <label className="label">Nombre</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="label">WhatsApp (E.164)</label>
            <input className="input" placeholder="+59170000000" value={form.phoneE164} onChange={(e) => setForm({ ...form, phoneE164: e.target.value })} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Consentimiento</label>
              <select className="select" value={form.consentStatus} onChange={(e) => setForm({ ...form, consentStatus: e.target.value })}>
                <option value="unknown">Desconocido</option>
                <option value="opted_in">Aceptado</option>
                <option value="opted_out">Rechazado</option>
              </select>
            </div>
            <div>
              <label className="label">Clasificación</label>
              <select className="select" value={form.classification} onChange={(e) => setForm({ ...form, classification: e.target.value })}>
                {Object.entries(CLASSIFICATION_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Interés / producto</label>
            <input className="input" value={form.productInterest} onChange={(e) => setForm({ ...form, productInterest: e.target.value })} />
          </div>
          <div>
            <label className="label">Etiquetas (separadas por coma)</label>
            <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </div>
          <button className="btn btn-primary w-full" disabled={saving}>
            <UserPlus size={15} /> {saving ? 'Guardando…' : 'Guardar contacto'}
          </button>
        </form>
      </Modal>
    </>
  );
}
