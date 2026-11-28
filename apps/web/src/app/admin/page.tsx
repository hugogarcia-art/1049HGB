'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Building2, DollarSign, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { api, type AuthUser } from '@/lib/api';
import { Card, EmptyState, LoadingState, Notice, PageHeading, Pill } from '@/components/ui';

type Metrics = {
  tenants: { total: number; active: number; suspended: number; newThisMonth: number };
  revenue: { total: number; thisMonth: number; mrr: number };
  planDistribution: Record<string, number>;
  subscriptions: { total: number; active: number; trialing: number; expired: number };
};

type TenantRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  plan?: string;
  subscriptionStatus?: string;
  contacts?: number;
  revenue?: number;
  createdAt: string;
};

export default function AdminDashboardPage() {
  const router = useRouter();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<AuthUser>('/auth/me'), retry: false });
  const metrics = useQuery({ queryKey: ['platform-metrics'], queryFn: () => api.get<Metrics>('/platform/metrics'), enabled: me.data?.isSuperAdmin === true });
  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: () => api.get<TenantRow[]>('/platform/tenants'), enabled: me.data?.isSuperAdmin === true });

  useEffect(() => {
    if (me.isError) router.replace('/login');
    if (me.data && !me.data.isSuperAdmin) router.replace('/dashboard');
  }, [me.isError, me.data, router]);

  if (me.isLoading) return <LoadingState label="Verificando acceso de administrador…" />;
  if (!me.data?.isSuperAdmin) return null;

  const m = metrics.data;

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div className="admin-brand">
          <span className="brand-mark"><ShieldCheck size={18} /></span>
          <span className="brand-name">ReenWhatsAdmin</span>
        </div>
        <span className="badge badge-violet">Superadministrador</span>
      </header>

      <div className="admin-content">
        <PageHeading eyebrow="Plataforma SaaS" title="Estado financiero y clientes" description="Visión global de todos los espacios de trabajo, ingresos y suscripciones." />

        {metrics.isLoading ? <LoadingState /> : m ? (
          <>
            <div className="grid-stats">
              <Card className="tight">
                <div className="stat-label">INGRESOS TOTALES</div>
                <div className="stat-value gradient-text" style={{ fontSize: 24 }}>{m.revenue.total.toFixed(2)} Bs</div>
                <div className="stat-foot">Pagos confirmados</div>
              </Card>
              <Card className="tight">
                <div className="stat-label">INGRESOS ESTE MES</div>
                <div className="stat-value gradient-text" style={{ fontSize: 24 }}>{m.revenue.thisMonth.toFixed(2)} Bs</div>
                <div className="stat-foot">Período actual</div>
              </Card>
              <Card className="tight">
                <div className="stat-label">MRR (mensual)</div>
                <div className="stat-value gradient-text" style={{ fontSize: 24 }}>{m.revenue.mrr.toFixed(2)} Bs</div>
                <div className="stat-foot">Ingreso recurrente mensual</div>
              </Card>
              <Card className="tight">
                <div className="stat-label">CLIENTES ACTIVOS</div>
                <div className="stat-value gradient-text" style={{ fontSize: 24 }}>{m.tenants.active}</div>
                <div className="stat-foot">{m.tenants.suspended} suspendidos · {m.tenants.total} total</div>
              </Card>
              <Card className="tight">
                <div className="stat-label">NUEVOS ESTE MES</div>
                <div className="stat-value gradient-text" style={{ fontSize: 24 }}>{m.tenants.newThisMonth}</div>
                <div className="stat-foot">Espacios de trabajo</div>
              </Card>
              <Card className="tight">
                <div className="stat-label">SUSCRIPCIONES</div>
                <div className="stat-value gradient-text" style={{ fontSize: 24 }}>{m.subscriptions.active}</div>
                <div className="stat-foot">{m.subscriptions.trialing} trial · {m.subscriptions.expired} vencidas</div>
              </Card>
            </div>

            <div className="grid-2" style={{ marginTop: 18 }}>
              <Card title="Distribución por plan" subtitle="Suscripciones por plan">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {Object.entries(m.planDistribution).map(([plan, count]) => (
                    <div key={plan} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ textTransform: 'capitalize' }}>{plan}</span>
                      <strong>{count}</strong>
                    </div>
                  ))}
                </div>
              </Card>
              <Card title="Resumen financiero" subtitle="Ingresos y crecimiento">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Ingresos totales</span><strong>{m.revenue.total.toFixed(2)} Bs</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Ingresos este mes</span><strong>{m.revenue.thisMonth.toFixed(2)} Bs</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>MRR</span><strong>{m.revenue.mrr.toFixed(2)} Bs</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Clientes activos</span><strong>{m.tenants.active}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Suspendidos</span><strong>{m.tenants.suspended}</strong></div>
                </div>
              </Card>
            </div>
          </>
        ) : <Notice>No se pudieron cargar las métricas.</Notice>}

        <Card title="Empresas registradas" subtitle="Gestión de clientes SaaS">
          {tenants.isLoading ? <LoadingState /> : !tenants.data?.length ? (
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
                    <th>Ingresos</th>
                    <th>Contactos</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {tenants.data.map((tenant) => (
                    <tr key={tenant.id}>
                      <td style={{ fontWeight: 600 }}>{tenant.name}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: 10 }}>{tenant.slug}</td>
                      <td><Pill color="violet">{tenant.plan ?? 'starter'}</Pill></td>
                      <td><Pill color={tenant.status === 'active' ? 'green' : 'red'}>{tenant.status}</Pill></td>
                      <td>{(tenant.revenue ?? 0).toFixed(2)} Bs</td>
                      <td>{tenant.contacts ?? 0}</td>
                      <td>
                        <button
                          className="btn btn-sm"
                          type="button"
                          onClick={() => api.patch(`/platform/tenants/${tenant.id}/status`, { status: tenant.status === 'active' ? 'suspended' : 'active' }).then(() => tenants.refetch())}
                        >
                          {tenant.status === 'active' ? 'Suspender' : 'Activar'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
