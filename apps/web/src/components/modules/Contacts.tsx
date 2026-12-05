'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp, Filter, Plus, Search, Trash2, UserRoundPlus } from 'lucide-react';
import { api, type Paged } from '@/lib/api';
import { DEMO_MODE, demoContacts } from '@/lib/demo';
import { CLASSIFICATIONS, classificationMeta, consentLabel, formatDate, relativeTime, statusColor } from '@/lib/format';
import { useToast } from '../Providers';
import { Card, DemoBadge, EmptyState, Field, LoadingState, Modal, PageHeading, Pill } from '../ui';
import { ContactDrawer } from './shared';

type Row = Record<string, any> & { id: string; name: string | null; phoneE164: string; classification: string; tags: string[] };

export function ContactsModule({ initialSearch = '' }: { initialSearch?: string }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState(initialSearch);
  const [classification, setClassification] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: '', phoneE164: '', city: '', gender: '', productInterest: '', consentStatus: 'unknown', tags: '' });

  useEffect(() => setSearch(initialSearch), [initialSearch]);
  useEffect(() => setPage(1), [search, classification]);

  const query = new URLSearchParams({ page: String(page), pageSize: '20' });
  if (search) query.set('search', search);
  if (classification) query.set('classification', classification);
  const contacts = useQuery({ queryKey: ['contacts', query.toString()], queryFn: () => api.get<Paged<Row>>(`/contacts?${query}`) });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
  };

  const create = useMutation({
    mutationFn: () => api.post('/contacts', {
      name: form.name.trim() || undefined,
      phoneE164: form.phoneE164.trim(),
      city: form.city.trim() || undefined,
      gender: form.gender || undefined,
      productInterest: form.productInterest.trim() || undefined,
      consentStatus: form.consentStatus,
      origin: 'manual',
      tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
    }),
    onSuccess: () => {
      setCreateOpen(false);
      setForm({ name: '', phoneE164: '', city: '', gender: '', productInterest: '', consentStatus: 'unknown', tags: '' });
      notify('Contacto creado correctamente', 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const bulk = useMutation({
    mutationFn: (action: { type: string; value?: string }) => api.post('/contacts/bulk', { ids: selected, action }),
    onSuccess: () => {
      notify(`${selected.length} contactos actualizados`, 'success');
      setSelected([]);
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const importCsv = useMutation({
    mutationFn: (file: File) => api.upload<{ created: number; skipped: number }>('/contacts/import', file),
    onSuccess: (result) => {
      notify(`Importación: ${result.created} creados, ${result.skipped} omitidos`, 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const useDemo = DEMO_MODE;
  const items = useDemo ? demoContacts : (contacts.data?.items ?? []);
  const total = useDemo ? demoContacts.length : (contacts.data?.total ?? 0);
  const allChecked = items.length > 0 && selected.length === items.length;

  return (
    <>
      <PageHeading
        eyebrow="Base de datos"
        title="Contactos"
        description={useDemo
          ? 'Vista de demostración de la base de contactos.'
          : 'Contactos capturados desde WhatsApp, registros manuales e importaciones de tu espacio de trabajo.'}
        actions={
          <>
            {useDemo ? <DemoBadge /> : null}
            <a className="btn" href={api.csvUrl('/contacts/export.csv')} download><Download size={14} /> Exportar</a>
            <button className="btn" type="button" onClick={() => fileRef.current?.click()} disabled={importCsv.isPending}>
              <FileUp size={14} /> {importCsv.isPending ? 'Importando…' : 'Importar CSV'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) importCsv.mutate(file);
                event.target.value = '';
              }}
            />
            <button className="btn btn-primary" type="button" onClick={() => setCreateOpen(true)}><UserRoundPlus size={14} /> Nuevo contacto</button>
          </>
        }
      />

      <Card>
        <div className="filters">
          <div className="search-box">
            <Search size={14} />
            <input className="input" aria-label="Buscar contactos" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre o número de WhatsApp…" />
          </div>
          <span style={{ color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}><Filter size={13} /> Clasificación</span>
          <select className="select" value={classification} onChange={(event) => setClassification(event.target.value)}>
            <option value="">Todas</option>
            {CLASSIFICATIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 'auto' }}>{formatNumberSimple(total)} registros</span>
        </div>

        {selected.length ? (
          <div className="glass-subtle" style={{ padding: 10, marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11 }}><strong>{selected.length}</strong> seleccionados</span>
            <button className="btn btn-sm" type="button" disabled={bulk.isPending} onClick={() => bulk.mutate({ type: 'tag', value: 'seleccion' })}>Etiquetar</button>
            <button className="btn btn-sm" type="button" disabled={bulk.isPending} onClick={() => bulk.mutate({ type: 'classify', value: 'interested' })}>Marcar interesados</button>
            <button className="btn btn-sm btn-danger" type="button" disabled={bulk.isPending} onClick={() => {
              if (window.confirm(`¿Registrar la baja de ${selected.length} contactos? Dejarán de ser elegibles para campañas.`)) bulk.mutate({ type: 'consent_opt_out' });
            }}><Trash2 size={12} /> Registrar baja</button>
            <button className="btn btn-sm" type="button" disabled={bulk.isPending} onClick={() => {
              if (window.confirm(`¿Archivar ${selected.length} contactos?`)) bulk.mutate({ type: 'archive' });
            }}>Archivar</button>
            <button className="btn btn-sm" type="button" onClick={() => setSelected([])}>Limpiar</button>
          </div>
        ) : null}

        {contacts.isLoading && !useDemo ? <LoadingState /> : (contacts.isError || !contacts.data) && !useDemo ? (
          <EmptyState
            title="No se pudieron cargar los contactos"
            description={contacts.error instanceof Error ? contacts.error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}
            action={<button className="btn btn-primary btn-sm" type="button" onClick={() => contacts.refetch()}>Reintentar</button>}
          />
        ) : !items.length ? (
          <EmptyState
            title={search || classification ? 'Sin resultados' : 'Aún no hay contactos'}
            description={search || classification ? 'Prueba con otros filtros o limpia la búsqueda.' : 'Los contactos se capturan automáticamente cuando un cliente escribe a tu WhatsApp Business conectado. También puedes crear uno manualmente.'}
            action={!search && !classification ? <button className="btn btn-primary btn-sm" type="button" onClick={() => setCreateOpen(true)}><Plus size={13} /> Crear primer contacto</button> : undefined}
          />
        ) : (
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}>
                    <input type="checkbox" checked={allChecked} onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.id) : [])} aria-label="Seleccionar todos" />
                  </th>
                  <th>Contacto</th>
                  <th>Clasificación</th>
                  <th>Etiquetas</th>
                  <th>Consentimiento</th>
                  <th>Última interacción</th>
                  <th>Alta</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className={selected.includes(item.id) ? 'row-selected' : ''} onClick={() => setDetailId(item.id)}>
                    <td onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.includes(item.id)}
                        onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))}
                        aria-label={`Seleccionar ${item.name ?? item.phoneE164}`}
                      />
                    </td>
                    <td>
                      <div className="person">
                        <span className="avatar">{initialsSafe(item.name, item.phoneE164)}</span>
                        <div>
                          <div className="person-name">{item.name ?? 'Sin nombre'}</div>
                          <div className="person-sub">{item.phoneE164}</div>
                        </div>
                      </div>
                    </td>
                    <td><Pill color={statusColor(item.classification)}>{classificationMeta(item.classification).label}</Pill></td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {(item.tags ?? []).slice(0, 3).map((tag: string) => <span key={tag} className="badge-soft" style={{ fontSize: 9 }}>{tag}</span>)}
                        {(item.tags ?? []).length > 3 ? <span style={{ fontSize: 9, color: 'var(--muted)' }}>+{(item.tags ?? []).length - 3}</span> : null}
                      </div>
                    </td>
                    <td>
                      <span className="badge-soft" style={{ color: item.consentStatus === 'opted_in' ? '#86efac' : item.consentStatus === 'opted_out' ? '#fca5a5' : 'var(--muted)' }}>
                        <span className="dot" />{consentLabel(item.consentStatus)}
                      </span>
                    </td>
                    <td style={{ fontSize: 11, color: 'var(--muted)' }}>{relativeTime(item.lastInteractionAt)}</td>
                    <td style={{ fontSize: 11, color: 'var(--muted)' }}>{formatDate(item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > 20 ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, fontSize: 11, color: 'var(--muted)' }}>
            <span>Página {page} de {Math.ceil(total / 20)}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn btn-sm" type="button" disabled={page === 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</button>
              <button className="btn btn-sm" type="button" disabled={page >= Math.ceil(total / 20)} onClick={() => setPage((value) => value + 1)}>Siguiente</button>
            </div>
          </div>
        ) : null}
      </Card>

      {detailId ? <ContactDrawer id={detailId} onClose={() => setDetailId(null)} /> : null}

      {createOpen ? (
        <Modal title="Nuevo contacto" subtitle="El número debe estar en formato E.164, por ejemplo +59171234567" onClose={() => setCreateOpen(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate();
            }}
            className="form-grid"
          >
            <Field label="Nombre completo" htmlFor="contact-name"><input id="contact-name" className="input" autoComplete="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Nombre del cliente" /></Field>
            <Field label="WhatsApp (E.164) *" htmlFor="contact-phone"><input id="contact-phone" className="input" type="tel" autoComplete="tel" required value={form.phoneE164} onChange={(event) => setForm({ ...form, phoneE164: event.target.value })} placeholder="+59171234567" /></Field>
            <Field label="Ciudad" htmlFor="contact-city"><input id="contact-city" className="input" autoComplete="address-level2" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} placeholder="Ciudad del cliente" /></Field>
            <Field label="Género (opcional)" htmlFor="contact-gender" help="Registra solo lo que la persona declare; no se infiere.">
              <select id="contact-gender" className="select" value={form.gender} onChange={(event) => setForm({ ...form, gender: event.target.value })}>
                <option value="">No indicado</option>
                <option value="female">Mujer</option>
                <option value="male">Hombre</option>
                <option value="non_binary">No binario</option>
                <option value="prefer_not_to_say">Prefiere no decirlo</option>
              </select>
            </Field>
            <Field label="Producto de interés" htmlFor="contact-product"><input id="contact-product" className="input" value={form.productInterest} onChange={(event) => setForm({ ...form, productInterest: event.target.value })} placeholder="Ej. Auriculares Pro" /></Field>
            <Field label="Etiquetas" htmlFor="contact-tags" help="Separadas por coma"><input id="contact-tags" className="input" value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} placeholder="interesado, vip" /></Field>
            <Field label="Consentimiento" htmlFor="contact-consent" full help="Solo los contactos con consentimiento vigente son elegibles para campañas.">
              <select id="contact-consent" className="select" value={form.consentStatus} onChange={(event) => setForm({ ...form, consentStatus: event.target.value })}>
                <option value="opted_in">Consentimiento vigente</option>
                <option value="unknown">Desconocido</option>
                <option value="opted_out">Dado de baja</option>
              </select>
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button className="btn" type="button" onClick={() => setCreateOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={create.isPending}>{create.isPending ? 'Guardando…' : 'Guardar contacto'}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}

function formatNumberSimple(value: number) {
  return new Intl.NumberFormat('es-BO').format(value);
}

function initialsSafe(name: string | null, phone: string) {
  if (name) return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');
  return phone.replace(/\D/g, '').slice(-2);
}
