'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, RefreshCw, Save, StickyNote, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import {
  classificationMeta,
  consentLabel,
  formatDate,
  formatMoney,
  initials,
  relativeTime,
  statusColor,
  STAGES,
  STAGE_LABELS,
} from '@/lib/format';
import { useToast } from '../Providers';
import { EmptyState, Field, LoadingState, Pill, SoftPill } from '../ui';

export type ContactDetail = Record<string, any> & {
  id: string;
  name: string | null;
  phoneE164: string;
  classification: string;
  consentStatus: string;
  tags: string[];
  messages: any[];
  notes: any[];
  consent: any[];
  sales: any[];
};

export function ContactDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const [tab, setTab] = useState<'resumen' | 'mensajes' | 'notas'>('resumen');
  const [profile, setProfile] = useState({ name: '', city: '', gender: '', consentStatus: 'unknown', consentSource: '' });

  const contact = useQuery({ queryKey: ['contact', id], queryFn: () => api.get<ContactDetail>(`/contacts/${id}`), refetchInterval: 5000 });
  const waStatus = useQuery({ queryKey: ['whatsapp-status'], queryFn: () => api.get<any>('/whatsapp/status'), retry: false });

  useEffect(() => {
    if (!contact.data) return;
    setProfile({
      name: contact.data.name ?? '',
      city: contact.data.city ?? '',
      gender: contact.data.gender ?? '',
      consentStatus: contact.data.consentStatus ?? 'unknown',
      consentSource: contact.data.consentSource ?? '',
    });
  }, [contact.data?.id, contact.data?.name, contact.data?.city, contact.data?.gender, contact.data?.consentStatus, contact.data?.consentSource]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['contact', id] });
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
  };

  const reclassify = useMutation({
    mutationFn: () => api.post(`/contacts/${id}/reclassify`),
    onSuccess: (result: any) => {
      notify(`Clasificación actualizada: ${classificationMeta(result?.classification ?? '').label}`, 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const addNote = useMutation({
    mutationFn: () => api.post(`/contacts/${id}/notes`, { body: note }),
    onSuccess: () => {
      setNote('');
      notify('Nota guardada', 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const updateProfile = useMutation({
    mutationFn: () => api.patch(`/contacts/${id}`, {
      name: profile.name.trim() || null,
      city: profile.city.trim() || null,
      gender: profile.gender || null,
      consentStatus: profile.consentStatus,
      consentSource: profile.consentSource.trim() || 'crm',
    }),
    onSuccess: () => {
      notify('Datos del cliente actualizados', 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const sendReply = useMutation({
    mutationFn: () => {
      const phoneId = waStatus.data?.phones?.[0]?.phoneNumberId;
      const to = contact.data?.phoneE164;
      if (!phoneId) throw new Error('No hay número de WhatsApp conectado');
      if (!to) throw new Error('Contacto no disponible');
      return api.post('/whatsapp/test-send', { phoneNumberId: phoneId, to, message: reply });
    },
    onSuccess: () => {
      setReply('');
      notify('Mensaje enviado', 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const archive = useMutation({
    mutationFn: (archived: boolean) => api.patch(`/contacts/${id}`, { archived }),
    onSuccess: () => {
      notify(archive.variables ? 'Contacto actualizado' : 'Contacto actualizado', 'success');
      invalidate();
      onClose();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/contacts/${id}`),
    onSuccess: () => {
      notify('Contacto eliminado', 'success');
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      onClose();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  if (contact.isLoading) {
    return (
      <div className="drawer-backdrop" onMouseDown={onClose}>
        <div className="drawer" onMouseDown={(event) => event.stopPropagation()}>
          <LoadingState label="Cargando ficha del contacto…" />
        </div>
      </div>
    );
  }
  if (!contact.data) return null;
  const item = contact.data;
  const meta = classificationMeta(item.classification);

  return (
    <div className="drawer-backdrop" onMouseDown={onClose}>
      <aside className="drawer" onMouseDown={(event) => event.stopPropagation()} aria-label="Ficha del contacto">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div className="person">
            <span className="avatar lg">{initials(item.name, '#')}</span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{item.name ?? 'Sin nombre'}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{item.phoneE164}</div>
            </div>
          </div>
          <button className="btn btn-sm" type="button" onClick={onClose} aria-label="Cerrar ficha">
            <X size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 14 }}>
          <Pill color={statusColor(item.classification)}>{meta.label}</Pill>
          <Pill color={item.consentStatus === 'opted_in' ? 'green' : 'red'}>{consentLabel(item.consentStatus)}</Pill>
          <Pill color="violet">{STAGE_LABELS[item.commercialStage] ?? item.commercialStage}</Pill>
        </div>

        <div className="tabs">
          {(['resumen', 'mensajes', 'notas'] as const).map((value) => (
            <button key={value} className={`tab ${tab === value ? 'active' : ''}`} type="button" onClick={() => setTab(value)}>
              {value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>

        {tab === 'resumen' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="grid-2" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
              <div className="glass-subtle" style={{ padding: 11 }}>
                <div className="stat-label">INTERÉS</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 5 }}>{item.interestLevel ?? 0}/100</div>
              </div>
              <div className="glass-subtle" style={{ padding: 11 }}>
                <div className="stat-label">PUNTUACIÓN</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 5 }}>{item.score ?? 0}</div>
              </div>
              <div className="glass-subtle" style={{ padding: 11 }}>
                <div className="stat-label">ÚLTIMO CONTACTO</div>
                <div style={{ fontSize: 11, fontWeight: 600, marginTop: 7 }}>{relativeTime(item.lastInteractionAt)}</div>
              </div>
              <div className="glass-subtle" style={{ padding: 11 }}>
                <div className="stat-label">INGRESOS</div>
                <div style={{ fontSize: 14, fontWeight: 700, marginTop: 7 }}>
                  {formatMoney((item.sales ?? []).reduce((sum: number, sale: any) => sum + Number(sale.amount), 0))}
                </div>
              </div>
            </div>

            <form className="form-grid" onSubmit={(event) => { event.preventDefault(); updateProfile.mutate(); }}>
              <Field label="Nombre completo" full>
                <input className="input" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} maxLength={120} />
              </Field>
              <Field label="Ciudad">
                <input className="input" value={profile.city} onChange={(event) => setProfile({ ...profile, city: event.target.value })} maxLength={120} />
              </Field>
              <Field label="Género (opcional)" help="Solo si la persona lo declara; nunca se infiere.">
                <select className="select" value={profile.gender} onChange={(event) => setProfile({ ...profile, gender: event.target.value })}>
                  <option value="">No indicado</option>
                  <option value="female">Mujer</option>
                  <option value="male">Hombre</option>
                  <option value="non_binary">No binario</option>
                  <option value="prefer_not_to_say">Prefiere no decirlo</option>
                </select>
              </Field>
              <Field label="Consentimiento de marketing">
                <select className="select" value={profile.consentStatus} onChange={(event) => setProfile({ ...profile, consentStatus: event.target.value })}>
                  <option value="unknown">No confirmado</option>
                  <option value="opted_in">Aceptó recibir mensajes</option>
                  <option value="opted_out">Se dio de baja</option>
                </select>
              </Field>
              <Field label="Fuente del consentimiento" help="Registra dónde confirmó el cliente.">
                <input className="input" value={profile.consentSource} onChange={(event) => setProfile({ ...profile, consentSource: event.target.value })} maxLength={120} placeholder="Ej. formulario o mensaje de WhatsApp" />
              </Field>
              <div className="full" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn btn-primary btn-sm" type="submit" disabled={updateProfile.isPending}>
                  {updateProfile.isPending ? 'Guardando…' : 'Guardar datos'}
                </button>
              </div>
            </form>

            {item.classificationReason ? (
              <div className="glass-subtle" style={{ padding: 12, fontSize: 11, lineHeight: 1.65 }}>
                <strong>Motivo de clasificación:</strong> {item.classificationReason}
              </div>
            ) : null}

            {item.nextAction ? (
              <div className="glass-subtle" style={{ padding: 12, fontSize: 11, lineHeight: 1.65 }}>
                <strong>Próxima acción:</strong> {item.nextAction}
              </div>
            ) : null}

            <div>
              <div className="stat-label" style={{ marginBottom: 7 }}>ETIQUETAS</div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {(item.tags ?? []).length ? item.tags.map((tag: string) => <SoftPill key={tag}>{tag}</SoftPill>) : <span style={{ fontSize: 11, color: 'var(--muted)' }}>Sin etiquetas</span>}
              </div>
            </div>

            <div>
              <div className="stat-label" style={{ marginBottom: 7 }}>ETAPA COMERCIAL</div>
              <select
                className="select"
                defaultValue={item.commercialStage}
                onChange={(event) =>
                  api
                    .patch(`/contacts/${id}`, { commercialStage: event.target.value })
                    .then(() => {
                      notify('Etapa actualizada', 'success');
                      invalidate();
                    })
                    .catch((error: Error) => notify(error.message, 'error'))
                }
              >
                {STAGES.map((stage) => (
                  <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-sm" type="button" disabled={reclassify.isPending} onClick={() => reclassify.mutate()}>
                <RefreshCw size={13} /> Reclasificar con IA
              </button>
              <button className="btn btn-sm" type="button" disabled={archive.isPending} onClick={() => archive.mutate(true)}>
                Archivar
              </button>
              <button className="btn btn-sm btn-danger" type="button" disabled={remove.isPending} onClick={() => {
                if (window.confirm(`¿Eliminar definitivamente a ${item.name ?? item.phoneE164}?`)) remove.mutate();
              }}>
                <Trash2 size={13} /> Eliminar
              </button>
            </div>

            <div>
              <div className="stat-label" style={{ marginBottom: 7 }}>HISTORIAL DE CONSENTIMIENTO</div>
              {(item.consent ?? []).length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {item.consent.slice(0, 5).map((record: any) => (
                    <div key={record.id} style={{ fontSize: 10, color: 'var(--muted)' }}>
                      {consentLabel(record.status)} · {record.source} · {formatDate(record.recordedAt, true)}
                    </div>
                  ))}
                </div>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>Sin registros</span>
              )}
            </div>
          </div>
        ) : null}

        {tab === 'mensajes' ? (
          <>
            {(item.messages ?? []).length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 0', maxHeight: 400, overflowY: 'auto' }}>
                {item.messages.map((message: any) => {
                  const outbound = message.direction === 'outbound';
                  return (
                    <div
                      key={message.id}
                      style={{
                        display: 'flex',
                        justifyContent: outbound ? 'flex-end' : 'flex-start',
                      }}
                    >
                      <div
                        style={{
                          maxWidth: '82%',
                          padding: '8px 11px',
                          borderRadius: outbound ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                          background: outbound
                            ? 'linear-gradient(135deg, rgba(59,130,246,0.35), rgba(139,92,246,0.25))'
                            : 'var(--glass-strong)',
                          border: '1px solid var(--border-soft)',
                          fontSize: 12,
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                          boxShadow: '0 4px 12px rgba(2,6,23,0.18)',
                        }}
                      >
                        <div style={{ marginBottom: 4 }}>{message.body ?? message.type ?? 'Multimedia'}</div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, fontSize: 9, color: 'var(--muted)' }}>
                          <span>{outbound ? 'Enviado' : 'Recibido'}</span>
                          <span>{formatDate(message.createdAt, true)}</span>
                          {outbound ? <span style={{ color: message.status === 'read' ? '#22c55e' : 'var(--muted)' }}>✓{message.status === 'read' ? '✓' : ''}</span> : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="Sin conversación registrada" description="Los mensajes aparecen aquí cuando el webhook de WhatsApp captura la actividad real de este contacto." />
            )}

            {/* Responder */}
            <div className="glass-subtle" style={{ padding: 10, marginTop: 10 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Escribe un mensaje… (requiere WhatsApp conectado)"
                  style={{ flex: 1 }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && reply.trim()) sendReply.mutate(); }}
                />
                <button className="btn btn-primary btn-sm" type="button" disabled={!reply.trim() || sendReply.isPending} onClick={() => sendReply.mutate()}>
                  {sendReply.isPending ? '…' : 'Enviar'}
                </button>
              </div>
              {waStatus.data?.connected ? (
                <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 6 }}>Conectado a WhatsApp · los mensajes se envían en tiempo real.</div>
              ) : (
                <div style={{ fontSize: 9, color: '#f59e0b', marginTop: 6 }}>WhatsApp no conectado. El mensaje no se podrá enviar.</div>
              )}
            </div>
          </>
        ) : null}

        {tab === 'notas' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="glass-subtle" style={{ padding: 11 }}>
              <textarea
                className="input"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Escribe una nota interna sobre este contacto…"
                maxLength={2000}
                style={{ resize: 'vertical' }}
              />
              <button className="btn btn-primary btn-sm" type="button" style={{ marginTop: 8 }} disabled={!note.trim() || addNote.isPending} onClick={() => addNote.mutate()}>
                <Save size={13} /> Guardar nota
              </button>
            </div>
            {(item.notes ?? []).length ? (
              item.notes.map((entry: any) => (
                <div key={entry.id} className="glass-subtle" style={{ padding: 11 }}>
                  <div style={{ display: 'flex', gap: 6, color: 'var(--muted)', fontSize: 9, marginBottom: 5 }}>
                    <StickyNote size={11} /> {formatDate(entry.createdAt, true)}
                  </div>
                  <div style={{ fontSize: 11, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{entry.body}</div>
                </div>
              ))
            ) : (
              <EmptyState title="Sin notas" description="Registra aquí seguimientos, acuerdos o contexto comercial." />
            )}
          </div>
        ) : null}
      </aside>
    </div>
  );
}
