'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock3, Play, Plus, Workflow, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useToast } from '../Providers';
import { Card, EmptyState, Field, LoadingState, Modal, PageHeading, Pill } from '../ui';

type Automation = Record<string, any> & {
  id: string;
  name: string;
  trigger: { type: string; inactiveDays?: number };
  conditions: Record<string, any>;
  actions: Array<{ type: string; value?: string }>;
  enabled: boolean;
  createdAt: string;
};
type Task = Record<string, any> & { id: string; title: string; status: string; dueAt: string | null; createdAt: string };

const TRIGGERS: Record<string, string> = {
  no_reply: 'Sin respuesta',
  product_interest: 'Interés en producto',
  purchase_confirmed: 'Compra confirmada',
  reactivation: 'Reactivación',
};
const ACTIONS: Record<string, string> = {
  update_classification: 'Actualizar clasificación',
  create_task: 'Crear tarea',
  add_to_segment: 'Añadir a segmento',
  create_opportunity: 'Crear oportunidad',
};

export function AutomationsModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: '', trigger: 'no_reply', inactiveDays: 3, actionType: 'create_task', actionValue: 'Seguimiento de cliente inactivo' });

  const automations = useQuery({ queryKey: ['automations'], queryFn: () => api.get<Automation[]>('/automations') });
  const tasks = useQuery({ queryKey: ['tasks'], queryFn: () => api.get<Task[]>('/tasks') });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['automations'] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const create = useMutation({
    mutationFn: () => api.post('/automations', {
      name: form.name.trim(),
      trigger: { type: form.trigger, ...(form.trigger === 'no_reply' ? { inactiveDays: Number(form.inactiveDays) } : {}) },
      conditions: {},
      actions: [{ type: form.actionType, value: form.actionValue.trim() || undefined }],
      enabled: true,
    }),
    onSuccess: () => {
      setCreateOpen(false);
      setForm({ name: '', trigger: 'no_reply', inactiveDays: 3, actionType: 'create_task', actionValue: 'Seguimiento de cliente inactivo' });
      notify('Automatización creada', 'success');
      invalidate();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => api.patch(`/automations/${id}`, { enabled }),
    onSuccess: () => { notify('Estado actualizado', 'success'); invalidate(); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const run = useMutation({
    mutationFn: () => api.post<{ executed: number }>('/automations/run'),
    onSuccess: (result) => notify(`Automatizaciones ejecutadas: ${result.executed} contactos procesados`, 'success'),
    onError: (error: Error) => notify(error.message, 'error'),
  });

  return (
    <>
      <PageHeading
        eyebrow="Motor de reglas"
        title="Automatizaciones"
        description="Reglas deterministas de seguimiento. La ejecución crea tareas y actualiza clasificaciones reales en la base de datos."
        actions={
          <>
            <button className="btn" type="button" disabled={run.isPending} onClick={() => run.mutate()}><Play size={14} /> {run.isPending ? 'Ejecutando…' : 'Ejecutar ahora'}</button>
            <button className="btn btn-primary" type="button" onClick={() => setCreateOpen(true)}><Plus size={14} /> Nueva regla</button>
          </>
        }
      />

      <div className="grid-2">
        <Card title="Flujos configurados" subtitle="Actívalos o desactívalos con un clic">
          {automations.isLoading ? <LoadingState /> : automations.isError ? (
            <EmptyState
              title="No se pudieron cargar las automatizaciones"
              description="Comprueba tu conexión e inténtalo de nuevo."
              action={<button className="btn btn-sm" type="button" onClick={() => automations.refetch()}>Reintentar</button>}
            />
          ) : !automations.data?.length ? (
            <EmptyState title="Sin automatizaciones" description="Crea una regla para detectar clientes sin respuesta y generar tareas de seguimiento." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {automations.data.map((item) => (
                <div key={item.id} className="glass-subtle" style={{ padding: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>{item.name}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 5 }}>
                        {TRIGGERS[item.trigger?.type] ?? item.trigger?.type}
                        {item.trigger?.inactiveDays ? ` · ${item.trigger.inactiveDays} días sin respuesta` : ''}
                      </div>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                        {(item.actions ?? []).map((action: any, index: number) => (
                          <Pill key={index} color="violet">{ACTIONS[action.type] ?? action.type}{action.value ? `: ${action.value}` : ''}</Pill>
                        ))}
                      </div>
                    </div>
                    <Pill color={item.enabled ? 'green' : 'red'}>{item.enabled ? 'Activa' : 'Inactiva'}</Pill>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 11, borderTop: '1px solid var(--border-soft)', paddingTop: 10 }}>
                    <span style={{ fontSize: 9, color: 'var(--muted)' }}>Creada {formatDate(item.createdAt)}</span>
                    <button className="btn btn-sm" type="button" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: item.id, enabled: !item.enabled })}>
                      {item.enabled ? <X size={12} /> : <Check size={12} />} {item.enabled ? 'Desactivar' : 'Activar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Tareas generadas" subtitle="Resultado real de las ejecuciones" action={<Workflow size={15} style={{ color: '#8b5cf6' }} />}>
          {tasks.isLoading ? <LoadingState /> : tasks.isError ? (
            <EmptyState
              title="No se pudieron cargar las tareas"
              description="Comprueba tu conexión e inténtalo de nuevo."
              action={<button className="btn btn-sm" type="button" onClick={() => tasks.refetch()}>Reintentar</button>}
            />
          ) : !tasks.data?.length ? (
            <EmptyState title="Sin tareas" description="Ejecuta una automatización para generar tareas sobre contactos inactivos." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 520, overflowY: 'auto' }}>
              {tasks.data.map((task) => (
                <div key={task.id} className="glass-subtle" style={{ padding: 11, display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Clock3 size={14} style={{ color: task.status === 'completed' ? '#22c55e' : '#f59e0b', flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600 }}>{task.title}</div>
                    <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 3 }}>
                      {task.dueAt ? `Vence ${formatDate(task.dueAt, true)}` : 'Sin fecha'} · {formatDate(task.createdAt)}
                    </div>
                  </div>
                  <Pill color={task.status === 'completed' ? 'green' : 'orange'}>{task.status}</Pill>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {createOpen ? (
        <Modal title="Nueva automatización" subtitle="Configura disparador y acción sobre contactos reales" onClose={() => setCreateOpen(false)}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
            <Field label="Nombre" full>
              <input className="input" required minLength={2} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Ej. Seguimiento de clientes fríos" />
            </Field>
            <Field label="Disparador">
              <select className="select" value={form.trigger} onChange={(event) => setForm({ ...form, trigger: event.target.value })}>
                {Object.entries(TRIGGERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Días sin respuesta" help="Solo aplica al disparador sin respuesta">
              <input className="input" type="number" min={1} max={365} value={form.inactiveDays} onChange={(event) => setForm({ ...form, inactiveDays: Number(event.target.value) })} />
            </Field>
            <Field label="Acción">
              <select className="select" value={form.actionType} onChange={(event) => setForm({ ...form, actionType: event.target.value })}>
                {Object.entries(ACTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Valor de la acción">
              <input className="input" value={form.actionValue} onChange={(event) => setForm({ ...form, actionValue: event.target.value })} placeholder="Ej. cold o título de tarea" />
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button className="btn" type="button" onClick={() => setCreateOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={create.isPending}>{create.isPending ? 'Guardando…' : 'Crear regla'}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
