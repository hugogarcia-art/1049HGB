'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Ban, RotateCcw, ShieldCheck, Users } from 'lucide-react';
import { api, type Paged } from '@/lib/api';
import { classificationMeta, formatDate, relativeTime, statusColor } from '@/lib/format';
import { Card, EmptyState, LoadingState, PageHeading, Pill, SoftPill } from '../ui';

type Segment = Record<string, any> & { id: string; name: string; description: string | null; conditions: Record<string, any> };
type Preview = { total: number; sample: Array<{ id: string; name: string | null; phoneE164: string; classification: string }> };
type Contact = Record<string, any> & { id: string; name: string | null; phoneE164: string; classification: string; lastInteractionAt: string | null };

export function RemarketingModule() {
  const router = useRouter();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const segments = useQuery({ queryKey: ['segments'], queryFn: () => api.get<Segment[]>('/segments') });
  const candidates = useQuery({ queryKey: ['contacts', 'remarketing'], queryFn: () => api.get<Paged<Contact>>('/contacts?pageSize=200') });
  const preview = useQuery({
    queryKey: ['segment-preview', previewId],
    queryFn: () => api.get<Preview>(`/segments/${previewId}/preview`),
    enabled: Boolean(previewId),
  });

  const recovery = (candidates.data?.items ?? []).filter((item) => ['inactive', 'cold', 'recovered'].includes(item.classification));

  return (
    <>
      <PageHeading
        eyebrow="Recuperación de clientes"
        title="Remarketing"
        description="Audiencias elegibles calculadas con consentimiento, bajas, inactividad y compras verificadas. Ninguna audiencia se inventa."
        actions={<button className="btn btn-primary" type="button" onClick={() => router.push('/campanas')}>Ir a campañas <ArrowRight size={14} /></button>}
      />

      <div className="grid-2">
        <Card title="Audiencias elegibles" subtitle="Vista previa real de cada segmento" action={<SoftPill color="#22c55e"><ShieldCheck size={11} /> Consentimiento verificado</SoftPill>}>
          {segments.isLoading ? <LoadingState /> : segments.isError ? (
            <EmptyState
              title="No se pudieron cargar las audiencias"
              description="Comprueba tu conexión e inténtalo de nuevo."
              action={<button className="btn btn-sm" type="button" onClick={() => segments.refetch()}>Reintentar</button>}
            />
          ) : !segments.data?.length ? (
            <EmptyState title="Sin segmentos" description="Crea segmentos en la sección Segmentos para definir audiencias elegibles." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {segments.data.map((segment) => (
                <div key={segment.id} className="glass-subtle" style={{ padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>{segment.name}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>{segment.description ?? 'Sin descripción'}</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 7 }}>
                        {Object.entries(segment.conditions ?? {}).map(([key, value]) => (
                          <span key={key} className="badge-soft" style={{ fontSize: 9 }}>
                            {key}: {Array.isArray(value) ? value.join(', ') : String(value)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      className="btn btn-sm"
                      type="button"
                      onClick={() => setPreviewId(previewId === segment.id ? null : segment.id)}
                    >
                      <Users size={12} /> {previewId === segment.id ? 'Ocultar' : 'Ver elegibles'}
                    </button>
                  </div>
                  {previewId === segment.id ? (
                    <div style={{ marginTop: 11, borderTop: '1px solid var(--border-soft)', paddingTop: 10 }}>
                      {preview.isLoading ? <LoadingState /> : preview.isError ? (
                        <EmptyState
                          title="No se pudo consultar la audiencia"
                          description="Vuelve a intentarlo para cargar los contactos elegibles."
                          action={<button className="btn btn-sm" type="button" onClick={() => preview.refetch()}>Reintentar</button>}
                        />
                      ) : preview.data ? (
                        <>
                          <div style={{ fontSize: 11, marginBottom: 8 }}>
                            <strong>{preview.data.total}</strong> contactos elegibles
                            <button className="btn btn-sm" type="button" style={{ marginLeft: 10 }} onClick={() => router.push(`/campanas?segment=${segment.id}`)}>
                              Crear campaña <ArrowRight size={12} />
                            </button>
                          </div>
                          {preview.data.sample.length ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              {preview.data.sample.map((item) => (
                                <div key={item.id} style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 10 }}>
                                  <span style={{ flex: 1 }}>{item.name ?? 'Sin nombre'} · {item.phoneE164}</span>
                                  <Pill color={statusColor(item.classification)}>{classificationMeta(item.classification).label}</Pill>
                                </div>
                              ))}
                            </div>
                          ) : <span style={{ fontSize: 10, color: 'var(--muted)' }}>Ningún contacto cumple las condiciones actualmente.</span>}
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Clientes a recuperar" subtitle="Clasificados como inactivos, fríos o recuperados" action={<RotateCcw size={15} style={{ color: '#f59e0b' }} />}>
          {candidates.isLoading ? <LoadingState /> : candidates.isError ? (
            <EmptyState
              title="No se pudieron cargar los contactos"
              description="Comprueba tu conexión e inténtalo de nuevo."
              action={<button className="btn btn-sm" type="button" onClick={() => candidates.refetch()}>Reintentar</button>}
            />
          ) : !recovery.length ? (
            <EmptyState title="Sin clientes a recuperar" description="Cuando la automatización marque contactos inactivos aparecerán aquí." />
          ) : (
            <div className="table-wrap" style={{ maxHeight: 460, overflowY: 'auto' }}>
              <table className="table">
                <thead><tr><th>Contacto</th><th>Clasificación</th><th>Última interacción</th></tr></thead>
                <tbody>
                  {recovery.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="person-name">{item.name ?? 'Sin nombre'}</div>
                        <div className="person-sub">{item.phoneE164}</div>
                      </td>
                      <td><Pill color={statusColor(item.classification)}>{classificationMeta(item.classification).label}</Pill></td>
                      <td style={{ fontSize: 10, color: 'var(--muted)' }}>{relativeTime(item.lastInteractionAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card title="Reglas de seguridad aplicadas" subtitle="La plataforma nunca evade las restricciones de Meta">
        <div className="grid-3">
          {[
            { icon: ShieldCheck, title: 'Consentimiento', text: 'Solo contactos con consentimiento vigente entran en campañas.' },
            { icon: Ban, title: 'Bajas y exclusiones', text: 'Los contactos dados de baja quedan excluidos de forma permanente.' },
            { icon: RotateCcw, title: 'Ventana de conversación', text: 'Fuera de 24 h solo se permite una plantilla aprobada por Meta.' },
          ].map((rule) => (
            <div key={rule.title} className="glass-subtle" style={{ padding: 13 }}>
              <rule.icon size={17} style={{ color: '#8b5cf6', marginBottom: 8 }} />
              <div style={{ fontSize: 12, fontWeight: 700 }}>{rule.title}</div>
              <div style={{ fontSize: 10, color: 'var(--muted)', lineHeight: 1.6, marginTop: 5 }}>{rule.text}</div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
