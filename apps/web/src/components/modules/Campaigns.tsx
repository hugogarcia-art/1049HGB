'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Copy, Megaphone, Play, Plus, RefreshCw, Send } from 'lucide-react';
import { api } from '@/lib/api';
import { DEMO_MODE, demoCampaigns } from '@/lib/demo';
import { formatDate, formatNumber, STATUS_LABELS, statusColor } from '@/lib/format';
import { Card, DemoBadge, EmptyState, Field, LoadingState, Modal, Notice, PageHeading, Pill, Bar } from '../ui';
import { useToast } from '../Providers';

type Campaign = Record<string, any> & {
  id: string;
  name: string;
  status: string;
  type: string;
  templateName: string | null;
  segmentId: string | null;
  rateLimitPerMinute: number;
  createdAt: string;
  scheduledAt: string | null;
  content: Record<string, any>;
  stats?: { total: number; sent: number; delivered: number; read: number; failed: number };
};
type Segment = Record<string, any> & { id: string; name: string };

export function CampaignsModule({ initialSegment = '' }: { initialSegment?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [statsId, setStatsId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', type: 'template', segmentId: initialSegment, templateName: '', body: '', mediaId: '', rateLimitPerMinute: 60, scheduledAt: '' });
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (initialSegment) {
      setForm((current) => ({ ...current, segmentId: initialSegment }));
      setCreateOpen(true);
    }
  }, [initialSegment]);

  const campaigns = useQuery({ queryKey: ['campaigns'], queryFn: () => api.get<Campaign[]>('/campaigns') });
  const segments = useQuery({ queryKey: ['segments'], queryFn: () => api.get<Segment[]>('/segments') });
  const media = useQuery({ queryKey: ['media'], queryFn: () => api.get<any[]>('/media') });

  async function handleMediaUpload(file: File) {
    setUploadingMedia(true);
    try {
      const result: any = await api.upload('/media', file, { kind: inferKind(file.type) });
      setForm((current) => ({ ...current, mediaId: result.id }));
      media.refetch();
      notify(`Archivo "${file.name}" subido correctamente`, 'success');
    } catch (error) {
      notify((error as Error).message, 'error');
    } finally {
      setUploadingMedia(false);
    }
  }

  function inferKind(mime: string): string {
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    return 'document';
  }
  const stats = useQuery({
    queryKey: ['campaign-stats', statsId],
    queryFn: () => api.get<{ stats: Record<string, number>; events: any[] }>(`/campaigns/${statsId}/stats`),
    enabled: Boolean(statsId),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const create = useMutation({
    mutationFn: () => api.post('/campaigns', {
      name: form.name.trim(),
      type: form.type,
      segmentId: form.segmentId || undefined,
      templateName: form.templateName.trim() || undefined,
      content: { body: form.body.trim() || undefined, mediaId: form.mediaId || undefined },
      rateLimitPerMinute: Number(form.rateLimitPerMinute),
      scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : undefined,
    }),
    onSuccess: () => {
      setCreateOpen(false);
      setForm({ name: '', type: 'template', segmentId: '', templateName: '', body: '', mediaId: '', rateLimitPerMinute: 60, scheduledAt: '' });
      notify('Campaña creada', 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const launch = useMutation({
    mutationFn: (id: string) => api.post(`/campaigns/${id}/launch`),
    onSuccess: (result: any) => {
      notify(`Destinatarios preparados: ${result.recipients}. El envío real requiere el worker de campañas.`, 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const duplicate = useMutation({
    mutationFn: (id: string) => api.post(`/campaigns/${id}/duplicate`),
    onSuccess: () => { notify('Campaña duplicada como borrador', 'success'); invalidate(); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const useDemo = DEMO_MODE;
  const items = useDemo ? demoCampaigns : (campaigns.data ?? []);

  return (
    <>
      <PageHeading
        eyebrow="Remarketing"
        title="Campañas"
        description={useDemo
          ? 'Vista de demostración de tus campañas de remarketing.'
          : 'Crea campañas con plantillas aprobadas, segmenta audiencias y controla los límites de envío.'}
        actions={
          <>
            {useDemo ? <DemoBadge /> : null}
            <button className="btn" type="button" disabled={campaigns.isFetching} onClick={() => campaigns.refetch()}>
              <RefreshCw size={14} /> {campaigns.isFetching ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button className="btn btn-primary" type="button" onClick={() => setCreateOpen(true)}><Plus size={14} /> Nueva campaña</button>
          </>
        }
      />

      <Notice>
        El endpoint de lanzamiento prepara los destinatarios elegibles con idempotencia y marcan la campaña en curso.
        <strong> El despacho real a WhatsApp no está implementado todavía</strong> (falta el worker con colas y respeto a ventanas de conversación). No se simula ningún envío.
      </Notice>

      {campaigns.isLoading && !useDemo ? <LoadingState /> : (campaigns.isError || !campaigns.data) && !useDemo ? (
        <Card>
          <EmptyState
            title="No se pudieron cargar las campañas"
            description={campaigns.error instanceof Error ? campaigns.error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}
            action={<button className="btn btn-primary btn-sm" type="button" onClick={() => campaigns.refetch()}>Reintentar</button>}
          />
        </Card>
      ) : !items.length ? (
        <Card>
          <EmptyState
            title="Aún no hay campañas"
            description="Crea tu primera campaña seleccionando un segmento, una plantilla aprobada por Meta y un límite de envío por minuto."
            action={<button className="btn btn-primary btn-sm" type="button" onClick={() => setCreateOpen(true)}><Plus size={13} /> Crear campaña</button>}
          />
        </Card>
      ) : (
        <div className="grid-3">
          {items.map((campaign) => {
            const statsData = campaign.stats ?? { total: 0, sent: 0, delivered: 0, read: 0, failed: 0 };
            return (
              <Card key={campaign.id} className="tight">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>{campaign.name}</h3>
                    <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>
                      {campaign.type === 'template' ? `Plantilla: ${campaign.templateName ?? 'sin asignar'}` : 'Mensaje de servicio'} · {campaign.rateLimitPerMinute}/min
                    </div>
                  </div>
                  <Pill color={statusColor(campaign.status)}>{STATUS_LABELS[campaign.status] ?? campaign.status}</Pill>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
                  <Bar value={statsData.sent} max={Math.max(1, statsData.total)} label={`${statsData.sent}/${statsData.total}`} />
                  <div style={{ display: 'flex', gap: 12, fontSize: 10, color: 'var(--muted)' }}>
                    <span>Entregados: <strong style={{ color: 'var(--text)' }}>{formatNumber(statsData.delivered)}</strong></span>
                    <span>Leídos: <strong style={{ color: 'var(--text)' }}>{formatNumber(statsData.read)}</strong></span>
                    <span>Fallidos: <strong style={{ color: 'var(--text)' }}>{formatNumber(statsData.failed)}</strong></span>
                  </div>
                </div>

                <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 12 }}>
                  Creada {formatDate(campaign.createdAt)}{campaign.scheduledAt ? ` · Programada ${formatDate(campaign.scheduledAt, true)}` : ''}
                </div>

                <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                  <button className="btn btn-sm" type="button" disabled={launch.isPending} onClick={() => {
                    if (window.confirm(`¿Preparar destinatarios de "${campaign.name}"? No se enviarán mensajes hasta que el worker esté activo.`)) launch.mutate(campaign.id);
                  }}><Send size={12} /> Preparar envío</button>
                  <button className="btn btn-sm" type="button" onClick={() => setStatsId(campaign.id)}><BarChart3 size={12} /> Stats</button>
                  <button className="btn btn-sm" type="button" disabled={duplicate.isPending} onClick={() => duplicate.mutate(campaign.id)}><Copy size={12} /> Duplicar</button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {statsId ? (
        <Modal
          title="Estadísticas de campaña"
          subtitle={items.find((item) => item.id === statsId)?.name}
          onClose={() => setStatsId(null)}
        >
          {stats.isLoading ? <LoadingState /> : stats.data ? (
            <>
              <div className="grid-stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px,1fr))' }}>
                {['total', 'sent', 'delivered', 'read', 'failed', 'pending'].map((key) => (
                  <div key={key} className="glass-subtle" style={{ padding: 11 }}>
                    <div className="stat-label" style={{ textTransform: 'uppercase' }}>{key}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, marginTop: 5 }}>{formatNumber(stats.data?.stats?.[key])}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 16 }}>
                <div className="stat-label" style={{ marginBottom: 8 }}>EVENTOS RECIENTES</div>
                {stats.data.events?.length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 240, overflowY: 'auto' }}>
                    {stats.data.events.map((event: any) => (
                      <div key={event.id} className="glass-subtle" style={{ padding: 9, fontSize: 10 }}>
                        <Pill color={statusColor(event.type)}>{event.type}</Pill>{' '}
                        <span style={{ color: 'var(--muted)' }}>{formatDate(event.createdAt, true)}</span>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState title="Sin eventos" description="Los eventos de entrega y lectura llegan desde el webhook de Meta." />}
              </div>
            </>
          ) : null}
        </Modal>
      ) : null}

      {createOpen ? (
        <Modal
          title="Nueva campaña"
          subtitle="Solo se pueden iniciar conversaciones con plantillas aprobadas por Meta fuera de la ventana de 24 horas"
          onClose={() => setCreateOpen(false)}
        >
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
            <Field label="Nombre de la campaña" htmlFor="campaign-name" full>
              <input id="campaign-name" className="input" required minLength={2} autoComplete="off" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Ej. Recuperación de clientes fríos" />
            </Field>
            <Field label="Tipo" htmlFor="campaign-type">
              <select id="campaign-type" className="select" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                <option value="template">Plantilla aprobada</option>
                <option value="service">Mensaje de servicio (ventana 24 h)</option>
              </select>
            </Field>
            <Field label="Segmento" htmlFor="campaign-segment">
              <select id="campaign-segment" className="select" value={form.segmentId} onChange={(event) => setForm({ ...form, segmentId: event.target.value })}>
                <option value="">Sin segmento</option>
                {(segments.data ?? []).map((segment) => <option key={segment.id} value={segment.id}>{segment.name}</option>)}
              </select>
            </Field>
            <Field label="Nombre de plantilla" htmlFor="campaign-template" help="Debe existir y estar aprobada en tu WABA">
              <input id="campaign-template" className="input" autoComplete="off" value={form.templateName} onChange={(event) => setForm({ ...form, templateName: event.target.value })} placeholder="recuperacion_clientes" />
            </Field>
            <Field label="Límite por minuto" htmlFor="campaign-rate-limit" help="Máximo 4800. Respeta el tier real de tu número.">
              <input id="campaign-rate-limit" className="input" type="number" min={1} max={4800} value={form.rateLimitPerMinute} onChange={(event) => setForm({ ...form, rateLimitPerMinute: Number(event.target.value) })} />
            </Field>
            <Field label="Mensaje base (referencia interna)" htmlFor="campaign-body" full>
              <textarea id="campaign-body" className="input" rows={3} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} placeholder="Texto de referencia de la campaña" maxLength={4096} style={{ resize: 'vertical' }} />
            </Field>
            <Field label="Archivo multimedia (opcional)" htmlFor="campaign-media-select" full help="Arrastra y suelta un archivo (imagen, video, PDF, Word, PowerPoint) o selecciónalo.">
              <div
                className="media-dropzone"
                role="button"
                tabIndex={0}
                aria-label="Seleccionar archivo multimedia"
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleMediaUpload(file);
                }}
                style={{
                  border: `2px dashed ${dragging ? 'rgba(59,130,246,0.6)' : 'var(--border)'}`,
                  borderRadius: 12,
                  padding: 16,
                  textAlign: 'center',
                  background: dragging ? 'rgba(59,130,246,0.08)' : 'var(--glass)',
                  marginBottom: 8,
                  transition: 'all 160ms ease',
                  cursor: 'pointer',
                }}
                onClick={() => document.getElementById('media-file-input')?.click()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    document.getElementById('media-file-input')?.click();
                  }
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
                  {uploadingMedia ? 'Subiendo…' : 'Arrastra aquí o haz clic para seleccionar'}
                </div>
                <input
                  id="media-file-input"
                  type="file"
                  accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
                  disabled={uploadingMedia}
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleMediaUpload(file);
                    event.target.value = '';
                  }}
                />
              </div>
              <select id="campaign-media-select" className="select" value={form.mediaId} onChange={(event) => setForm({ ...form, mediaId: event.target.value })}>
                <option value="">Sin archivo (solo texto/plantilla)</option>
                {(media.data ?? []).map((file: any) => (
                  <option key={file.id} value={file.id}>{file.filename} · {file.kind} · {Math.round(file.sizeBytes / 1024)} KB</option>
                ))}
              </select>
              {/* Vista previa */}
              {form.mediaId ? (
                <div className="glass-subtle" style={{ padding: 10, marginTop: 8 }}>
                  <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 6 }}>Vista previa del archivo</div>
                  {(() => {
                    const f = (media.data ?? []).find((x: any) => x.id === form.mediaId);
                    if (!f) return null;
                    if (f.kind === 'image') {
                      return <img src={api.csvUrl(`/media/${f.id}/download`)} alt={f.filename} style={{ maxWidth: '100%', borderRadius: 8, maxHeight: 160, objectFit: 'cover' }} />;
                    }
                    if (f.kind === 'video') {
                      return <video src={api.csvUrl(`/media/${f.id}/download`)} controls style={{ maxWidth: '100%', borderRadius: 8, maxHeight: 160 }} />;
                    }
                    return <div style={{ fontSize: 11, color: 'var(--text)' }}>📄 {f.filename} ({f.kind})</div>;
                  })()}
                </div>
              ) : null}
              {form.mediaId ? (
                <div className="glass-subtle" style={{ padding: 8, marginTop: 8, fontSize: 10, color: 'var(--muted)' }}>
                  Archivo seleccionado: {(media.data ?? []).find((f: any) => f.id === form.mediaId)?.filename ?? '—'}
                </div>
              ) : null}
            </Field>
            <Field label="Programación (opcional)" htmlFor="campaign-schedule" full help="La ejecución programada requiere el worker; sin él la campaña queda en estado programada.">
              <input id="campaign-schedule" className="input" type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} />
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <button className="btn btn-sm" type="button" onClick={() => router.push('/segmentos')}><Megaphone size={12} /> Gestionar segmentos</button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" type="button" onClick={() => setCreateOpen(false)}>Cancelar</button>
                <button className="btn btn-primary" type="submit" disabled={create.isPending || uploadingMedia}>
                  {create.isPending ? 'Guardando…' : uploadingMedia ? 'Subiendo archivo…' : 'Crear campaña'}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
