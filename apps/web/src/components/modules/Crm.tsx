'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ClipboardList, Edit, Package, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, type Paged } from '@/lib/api';
import { classificationMeta, formatDate, formatMoney, initials, STAGES, STAGE_LABELS, statusColor } from '@/lib/format';
import { Card, EmptyState, LoadingState, PageHeading, Pill } from '../ui';
import { ContactDrawer } from './shared';

type Contact = Record<string, any> & { id: string; name: string | null; phoneE164: string; classification: string; commercialStage: string };
type Task = Record<string, any> & { id: string; title: string; status: string; dueAt: string | null };
type Product = Record<string, any> & { id: string; name: string; sku: string | null; price: string | null; currency: string };

export function CrmModule() {
  const [detailId, setDetailId] = useState<string | null>(null);
  const contacts = useQuery({ queryKey: ['contacts', 'crm'], queryFn: () => api.get<Paged<Contact>>('/contacts?pageSize=200') });
  const tasks = useQuery({ queryKey: ['tasks'], queryFn: () => api.get<Task[]>('/tasks') });
  const products = useQuery({ queryKey: ['products'], queryFn: () => api.get<Product[]>('/products') });

  const editProduct = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) => api.patch(`/products/${id}`, body),
    onSuccess: () => { products.refetch(); },
  });

  const deleteProduct = useMutation({
    mutationFn: (id: string) => api.delete(`/products/${id}`),
    onSuccess: () => { products.refetch(); },
  });

  const items = contacts.data?.items ?? [];
  const byStage = (stage: string) => items.filter((item) => (item.commercialStage ?? 'new') === stage);

  return (
    <>
      <PageHeading
        eyebrow="Gestión comercial"
        title="CRM"
        description="Pipeline comercial por etapas, tareas pendientes y catálogo de productos. Los datos provienen del CRM real."
        actions={
          <button
            className="btn"
            type="button"
            disabled={contacts.isFetching || tasks.isFetching || products.isFetching}
            onClick={() => { contacts.refetch(); tasks.refetch(); products.refetch(); }}
          >
            <RefreshCw size={14} />
            {contacts.isFetching || tasks.isFetching || products.isFetching ? 'Actualizando…' : 'Actualizar'}
          </button>
        }
      />

      <div className="grid-3">
        <Card title="Tareas pendientes" subtitle="Generadas por automatizaciones y seguimiento" className="tight">
          {tasks.isLoading ? <LoadingState /> : tasks.isError ? (
            <EmptyState
              title="No se pudieron cargar las tareas"
              description={tasks.error instanceof Error ? tasks.error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}
              action={<button className="btn btn-sm" type="button" onClick={() => tasks.refetch()}>Reintentar</button>}
            />
          ) : tasks.data?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
              {tasks.data.slice(0, 12).map((task) => (
                <div key={task.id} className="glass-subtle" style={{ padding: 10 }}>
                  <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                    <ClipboardList size={13} style={{ color: '#8b5cf6', flexShrink: 0 }} />
                    <span style={{ fontSize: 11, fontWeight: 600, flex: 1 }}>{task.title}</span>
                    <Pill color={task.status === 'completed' ? 'green' : 'orange'}>{task.status}</Pill>
                  </div>
                  {task.dueAt ? <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 5, paddingLeft: 20 }}>Vence {formatDate(task.dueAt, true)}</div> : null}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Sin tareas" description="Las tareas se crean automáticamente desde las automatizaciones de seguimiento." />
          )}
        </Card>

        <Card title="Catálogo de productos" subtitle="Productos registrados en tu espacio" className="tight">
          {products.isLoading ? <LoadingState /> : products.isError ? (
            <EmptyState
              title="No se pudo cargar el catálogo"
              description={products.error instanceof Error ? products.error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}
              action={<button className="btn btn-sm" type="button" onClick={() => products.refetch()}>Reintentar</button>}
            />
          ) : products.data?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
              {products.data.slice(0, 12).map((product) => (
                <div key={product.id} className="glass-subtle" style={{ padding: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Package size={13} style={{ color: '#3b82f6', flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{product.name}</div>
                    <div style={{ fontSize: 9, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{product.sku ?? 'Sin SKU'}</div>
                  </div>
                  <strong style={{ fontSize: 11, minWidth: 60 }}>{formatMoney(product.price, product.currency)}</strong>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      className="btn btn-sm btn-outline"
                      type="button"
                      disabled={editProduct.isPending}
                      onClick={() => {
                        const newName = window.prompt('Nuevo nombre del producto', product.name);
                        if (newName) {
                          editProduct.mutate({ id: product.id, body: { name: newName } });
                        }
                      }}
                      title="Editar producto"
                    >
                      <Edit size={12} />
                    </button>
                    <button
                      className="btn btn-sm btn-outline"
                      type="button"
                      disabled={deleteProduct.isPending}
                      onClick={() => {
                        if (window.confirm(`¿Eliminar "${product.name}"?`)) {
                          deleteProduct.mutate(product.id);
                        }
                      }}
                      title="Eliminar producto"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Sin productos" description="Registra productos para asociarlos a ventas y oportunidades." />
          )}
        </Card>

        <Card title="Resumen del pipeline" subtitle="Distribución por etapa comercial" className="tight">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {STAGES.map((stage) => {
              const count = byStage(stage).length;
              return (
                <div key={stage} className="progress-row">
                  <span style={{ minWidth: 92, textAlign: 'left' }}>{STAGE_LABELS[stage]}</span>
                  <div className="progress"><span style={{ width: `${items.length ? (count / items.length) * 100 : 0}%` }} /></div>
                  <span>{count}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Card title="Pipeline de contactos" subtitle="Haz clic en cualquier tarjeta para abrir la ficha completa">
        {contacts.isLoading ? <LoadingState /> : contacts.isError ? (
          <EmptyState
            title="No se pudo cargar el pipeline"
            description={contacts.error instanceof Error ? contacts.error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}
            action={<button className="btn btn-primary btn-sm" type="button" onClick={() => contacts.refetch()}>Reintentar</button>}
          />
        ) : !items.length ? (
          <EmptyState title="Sin contactos en el pipeline" description="Captura contactos desde WhatsApp o crea uno manualmente en la sección Contactos." />
        ) : (
          <div className="kanban">
            {STAGES.map((stage) => {
              const stageItems = byStage(stage);
              return (
                <div key={stage} className="kanban-col">
                  <h4>{STAGE_LABELS[stage]} <span style={{ opacity: .6 }}>({stageItems.length})</span></h4>
                  {stageItems.length ? stageItems.slice(0, 30).map((item) => {
                    const meta = classificationMeta(item.classification);
                    return (
                      <div
                        key={item.id}
                        className="kanban-item"
                        role="button"
                        tabIndex={0}
                        aria-label={`Abrir contacto ${item.name ?? item.phoneE164}`}
                        onClick={() => setDetailId(item.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setDetailId(item.id);
                          }
                        }}
                      >
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <span className="avatar" style={{ width: 25, height: 25, fontSize: 9 }}>{initials(item.name, '#')}</span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name ?? 'Sin nombre'}</div>
                            <div style={{ fontSize: 9, color: 'var(--muted)' }}>{item.phoneE164}</div>
                          </div>
                        </div>
                        <div style={{ marginTop: 8 }}>
                          <Pill color={statusColor(item.classification)}>{meta.label}</Pill>
                        </div>
                      </div>
                    );
                  }) : <div style={{ fontSize: 10, color: 'var(--muted)', padding: '12px 4px' }}>Sin contactos</div>}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {detailId ? <ContactDrawer id={detailId} onClose={() => setDetailId(null)} /> : null}
    </>
  );
}
