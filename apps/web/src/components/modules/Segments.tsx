'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Plus, SlidersHorizontal, Trash2, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { CLASSIFICATIONS } from '@/lib/format';
import { useToast } from '../Providers';
import { Card, EmptyState, Field, LoadingState, Modal, Notice, PageHeading, Pill } from '../ui';

type Segment = Record<string, any> & { id: string; name: string; description: string | null; conditions: Record<string, any>; isDynamic: boolean };

export function SegmentsModule() {
  const router = useRouter();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    classifications: [] as string[],
    consentRequired: true,
    hasPurchased: '' as '' | 'true' | 'false',
    inactiveDays: '',
    productInterest: '',
  });

  const segments = useQuery({ queryKey: ['segments'], queryFn: () => api.get<Segment[]>('/segments') });

  const create = useMutation({
    mutationFn: () => api.post('/segments', {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      conditions: {
        ...(form.classifications.length ? { classifications: form.classifications } : {}),
        consentRequired: form.consentRequired,
        ...(form.hasPurchased ? { hasPurchased: form.hasPurchased === 'true' } : {}),
        ...(form.inactiveDays ? { inactiveDays: Number(form.inactiveDays) } : {}),
        ...(form.productInterest.trim() ? { productInterest: form.productInterest.split(',').map((value) => value.trim()).filter(Boolean) } : {}),
      },
    }),
    onSuccess: () => {
      setCreateOpen(false);
      setForm({ name: '', description: '', classifications: [], consentRequired: true, hasPurchased: '', inactiveDays: '', productInterest: '' });
      notify('Segmento creado', 'success');
      queryClient.invalidateQueries({ queryKey: ['segments'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/segments/${id}`),
    onSuccess: () => { notify('Segmento eliminado', 'success'); queryClient.invalidateQueries({ queryKey: ['segments'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  return (
    <>
      <PageHeading
        eyebrow="Audiencias"
        title="Segmentos"
        description="Define audiencias dinámicas con condiciones reales sobre consentimiento, clasificación, compras e inactividad."
        actions={<button className="btn btn-primary" type="button" onClick={() => setCreateOpen(true)}><Plus size={14} /> Nuevo segmento</button>}
      />

      {segments.isLoading ? <LoadingState /> : segments.isError ? (
        <Card>
          <EmptyState
            title="No se pudieron cargar los segmentos"
            description="Comprueba tu conexión e inténtalo de nuevo."
            action={<button className="btn btn-sm" type="button" onClick={() => segments.refetch()}>Reintentar</button>}
          />
        </Card>
      ) : !segments.data?.length ? (
        <Card>
          <EmptyState
            title="Aún no hay segmentos"
            description="Crea un segmento para agrupar contactos elegibles y usarlo como audiencia de una campaña."
            action={<button className="btn btn-primary btn-sm" type="button" onClick={() => setCreateOpen(true)}><Plus size={13} /> Crear segmento</button>}
          />
        </Card>
      ) : (
        <div className="grid-3">
          {segments.data.map((segment) => (
            <Card key={segment.id} className="tight">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>{segment.name}</h3>
                  <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 5, lineHeight: 1.5 }}>{segment.description ?? 'Sin descripción'}</div>
                </div>
                <SlidersHorizontal size={15} style={{ color: '#8b5cf6', flexShrink: 0 }} />
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 12 }}>
                {Object.entries(segment.conditions ?? {}).map(([key, value]) => (
                  <Pill key={key} color="blue">
                    {key}: {Array.isArray(value) ? value.join(', ') : String(value)}
                  </Pill>
                ))}
                {!Object.keys(segment.conditions ?? {}).length ? <span style={{ fontSize: 10, color: 'var(--muted)' }}>Sin condiciones</span> : null}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 14 }}>
                <button className="btn btn-sm" type="button" onClick={() => router.push(`/campanas?segment=${segment.id}`)}><Users size={12} /> Crear campaña</button>
                <button className="btn btn-sm" type="button" onClick={() => router.push(`/remarketing?segment=${segment.id}`)}><ArrowRight size={12} /> Ver elegibles</button>
                <button className="btn btn-sm btn-danger" type="button" disabled={remove.isPending} onClick={() => {
                  if (window.confirm(`¿Eliminar el segmento "${segment.name}"?`)) remove.mutate(segment.id);
                }}><Trash2 size={12} /></button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {createOpen ? (
        <Modal title="Nuevo segmento" subtitle="Las condiciones se evalúan sobre contactos reales y bajas registradas" onClose={() => setCreateOpen(false)}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
            <Field label="Nombre" full>
              <input className="input" required minLength={2} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Ej. Clientes calientes con consentimiento" />
            </Field>
            <Field label="Descripción" full>
              <input className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Descripción opcional" maxLength={500} />
            </Field>
            <Field label="Clasificaciones" full help="Selecciona una o varias. Si no seleccionas, no se filtra por clasificación.">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {CLASSIFICATIONS.map((item) => {
                  const active = form.classifications.includes(item.value);
                  return (
                    <button
                      key={item.value}
                      type="button"
                      className={`badge-soft ${active ? 'badge-' + item.color : ''}`}
                      style={{ cursor: 'pointer', fontSize: 10 }}
                      onClick={() => setForm((current) => ({
                        ...current,
                        classifications: active ? current.classifications.filter((value) => value !== item.value) : [...current.classifications, item.value],
                      }))}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="Consentimiento" help="Recomendado: solo contactos con consentimiento vigente">
              <select className="select" value={form.consentRequired ? 'true' : 'false'} onChange={(event) => setForm({ ...form, consentRequired: event.target.value === 'true' })}>
                <option value="true">Requerir consentimiento</option>
                <option value="false">No requerir</option>
              </select>
            </Field>
            <Field label="¿Han comprado?">
              <select className="select" value={form.hasPurchased} onChange={(event) => setForm({ ...form, hasPurchased: event.target.value as '' | 'true' | 'false' })}>
                <option value="">Cualquiera</option>
                <option value="true">Solo compradores verificados</option>
                <option value="false">Solo sin compra</option>
              </select>
            </Field>
            <Field label="Días de inactividad">
              <input className="input" type="number" min={1} max={3650} value={form.inactiveDays} onChange={(event) => setForm({ ...form, inactiveDays: event.target.value })} placeholder="Ej. 30" />
            </Field>
            <Field label="Productos de interés" help="Separados por coma">
              <input className="input" value={form.productInterest} onChange={(event) => setForm({ ...form, productInterest: event.target.value })} placeholder="Auriculares Pro, Smartwatch S2" />
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button className="btn" type="button" onClick={() => setCreateOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={create.isPending}>{create.isPending ? 'Guardando…' : 'Crear segmento'}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
