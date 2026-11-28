'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, EmptyState, LoadingState, PageHeading, Pill } from '../ui';

type TenantRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  plan?: string;
  subscriptionStatus?: string;
  contacts?: number;
  settings?: { paymentProvider?: string };
  createdAt: string;
};

export function AdminModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: () => api.get<TenantRow[]>('/platform/tenants') });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/platform/tenants/${id}/status`, { status }),
    onSuccess: () => {
      notify('Estado de empresa actualizado', 'success');
      queryClient.invalidateQueries({ queryKey: ['platform-tenants'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const setProvider = useMutation({
    mutationFn: ({ id, provider }: { id: string; provider: string }) => api.patch(`/platform/tenants/${id}/payment-provider`, { provider }),
    onSuccess: () => {
      notify('Proveedor de pago actualizado', 'success');
      queryClient.invalidateQueries({ queryKey: ['platform-tenants'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  if (tenants.isLoading) return <LoadingState />;
  const items = tenants.data ?? [];

  return (
    <>
      <PageHeading
        eyebrow="Plataforma SaaS"
        title="Administración"
        description="Gestión de empresas, suscripciones y uso de recursos. Solo superadministradores."
        actions={
          <button className="btn" type="button" onClick={() => tenants.refetch()}>
            <RefreshCw size={14} /> Actualizar
          </button>
        }
      />
      <Card title="Empresas registradas" subtitle={`${items.length} espacios de trabajo`}>
        {!items.length ? (
          <EmptyState title="Sin empresas" description="Las empresas aparecerán aquí cuando se registren." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Empresa</th>
                  <th>Slug</th>
                  <th>Plan</th>
                  <th>Estado</th>
                  <th>Proveedor de pago</th>
                  <th>Contactos</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((tenant) => (
                  <tr key={tenant.id}>
                    <td style={{ fontWeight: 600 }}>{tenant.name}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 10 }}>{tenant.slug}</td>
                    <td><Pill color="violet">{tenant.plan ?? 'starter'}</Pill></td>
                    <td><Pill color={tenant.status === 'active' ? 'green' : 'red'}>{tenant.status}</Pill></td>
                    <td>
                      <select
                        className="select"
                        style={{ minWidth: 120, fontSize: 10 }}
                        value={tenant.settings?.paymentProvider ?? 'manual'}
                        disabled={setProvider.isPending}
                        onChange={(e) => setProvider.mutate({ id: tenant.id, provider: e.target.value })}
                      >
                        <option value="manual">Manual (sandbox)</option>
                        <option value="qr_simple">QR Simple</option>
                        <option value="paypal">PayPal</option>
                        <option value="binance">Binance Pay</option>
                        <option value="card">Tarjeta (pasarela)</option>
                      </select>
                    </td>
                    <td>{tenant.contacts ?? 0}</td>
                    <td>
                      <button
                        className="btn btn-sm"
                        type="button"
                        disabled={setStatus.isPending}
                        onClick={() => setStatus.mutate({ id: tenant.id, status: tenant.status === 'active' ? 'suspended' : 'active' })}
                      >
                        <ShieldCheck size={13} /> {tenant.status === 'active' ? 'Suspender' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
