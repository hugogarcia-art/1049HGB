'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CircleCheck,
  Download,
  Flame,
  MessageCircle,
  RefreshCw,
  Target,
  TrendingUp,
  UsersRound,
} from 'lucide-react';
import { api } from '@/lib/api';
import { DEMO_MODE, demoActivity, demoSeries, demoSummary } from '@/lib/demo';
import { classificationMeta, formatDate, formatMoney, formatNumber, relativeTime, statusColor } from '@/lib/format';
import { LineChart } from '../charts';
import { Card, DemoBadge, EmptyState, LoadingState, Notice, PageHeading, Pill, SkeletonCard, StatCard } from '../ui';

type Summary = {
  contacts: { total: number; new: number; hot: number; cold: number; buyers: number; vip: number; recovered: number };
  campaigns: { active: number; total: number };
  messages: { sent: number; delivered: number; read: number; failed: number; responseRate: number };
  sales: { count: number; revenue: number };
  periodDays: number;
};
type Series = {
  contacts: Array<{ day: string; value: number }>;
  messages: Array<{ day: string; sent: number; delivered: number }>;
  sales: Array<{ day: string; value: string; count: number }>;
  campaigns: Array<{ id: string; name: string; status: string; total: number; sent: number; delivered: number; read: number }>;
};
type Activity = {
  newContacts: Array<{ id: string; name: string | null; phoneE164: string; createdAt: string }>;
  campaigns: Array<{ id: string; name: string; status: string; createdAt: string }>;
  sales: Array<{ id: string; amount: string; soldAt: string; verifiedSource: string }>;
  errors: Array<{ id: string; eventType: string; error: string; createdAt: string }>;
};

export function DashboardModule() {
  const router = useRouter();
  const [days, setDays] = useState(30);
  const summary = useQuery({ queryKey: ['dashboard', 'summary', days], queryFn: () => api.get<Summary>(`/dashboard/summary?days=${days}`) });
  const series = useQuery({ queryKey: ['dashboard', 'series', days], queryFn: () => api.get<Series>(`/analytics/series?days=${days}`) });
  const activity = useQuery({ queryKey: ['dashboard', 'activity'], queryFn: () => api.get<Activity>('/dashboard/activity') });

  const useDemo = DEMO_MODE;
  const data = useDemo ? demoSummary : summary.data;
  const seriesData = useDemo ? demoSeries : series.data;
  const activityData = useDemo ? demoActivity : activity.data;

  if (!DEMO_MODE && summary.isLoading) {
    return (
      <div className="grid-stats">
        {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
      </div>
    );
  }

  if (!DEMO_MODE && (!summary.data || summary.isError)) {
    return (
      <>
        <PageHeading eyebrow="Vista general" title="Dashboard" description="Resumen de actividad de tu espacio de trabajo." />
        <EmptyState
          title="No se pudieron cargar las métricas"
          description={summary.error instanceof Error ? summary.error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}
          action={<button className="btn btn-primary" type="button" onClick={() => summary.refetch()}>Reintentar</button>}
        />
      </>
    );
  }

  const dashboardData = data!;

  const chartLabels = (seriesData?.contacts ?? []).map((row: any) => formatDate(row.day));
  const contactPoints = (seriesData?.contacts ?? []).map((row: any) => Number(row.value));
  const messagePoints = (seriesData?.messages ?? []).map((row: any) => Number(row.sent));
  const salePoints = (seriesData?.sales ?? []).map((row: any) => Number(row.value));
  const hasChart = chartLabels.length > 0 || messagePoints.length > 0 || salePoints.length > 0;

  return (
    <>
      <PageHeading
        eyebrow="Vista general"
        title="Dashboard"
        description={`Métricas reales de tu espacio de trabajo en los últimos ${days} días.`}
        actions={
          <>
            {useDemo ? <DemoBadge /> : null}
            <select className="select" value={days} onChange={(event) => setDays(Number(event.target.value))} aria-label="Período del dashboard">
              <option value={7}>Últimos 7 días</option>
              <option value={30}>Últimos 30 días</option>
              <option value={90}>Últimos 90 días</option>
            </select>
            <button className="btn" type="button" onClick={() => {
              summary.refetch();
              series.refetch();
              activity.refetch();
            }}>
              <RefreshCw size={14} /> Actualizar
            </button>
            <a className="btn" href={api.csvUrl('/contacts/export.csv')} download>
              <Download size={14} /> Exportar CSV
            </a>
          </>
        }
      />

      {!useDemo && series.isError ? (
        <Notice>No se pudieron cargar las series del gráfico. {series.error instanceof Error ? series.error.message : 'Intenta actualizar.'}</Notice>
      ) : null}
      <div className="grid-stats">
        <StatCard label="CONTACTOS TOTALES" value={formatNumber(dashboardData.contacts.total)} hint={`${dashboardData.contacts.new} nuevos en el período`} icon={UsersRound} />
        <StatCard label="CLIENTES CALIENTES" value={formatNumber(dashboardData.contacts.hot)} hint="Mayor prioridad de seguimiento" icon={Flame} accent="#f59e0b" glow="rgba(245,158,11,.2)" />
        <StatCard label="COMPRADORES" value={formatNumber(dashboardData.contacts.buyers)} hint="Compra verificada en registros" icon={CircleCheck} accent="#22c55e" glow="rgba(34,197,94,.2)" />
        <StatCard label="MENSAJES ENVIADOS" value={formatNumber(dashboardData.messages.sent)} hint={`${dashboardData.messages.responseRate}% de tasa de respuesta`} icon={MessageCircle} accent="#8b5cf6" glow="rgba(139,92,246,.2)" />
        <StatCard label="INGRESOS ATRIBUIDOS" value={formatMoney(dashboardData.sales.revenue)} hint={`${dashboardData.sales.count} ventas verificadas`} icon={TrendingUp} accent="#22c55e" glow="rgba(34,197,94,.2)" />
        <StatCard label="CAMPAÑAS ACTIVAS" value={formatNumber(dashboardData.campaigns.active)} hint={`${dashboardData.campaigns.total} campañas en total`} icon={Target} accent="#8b5cf6" glow="rgba(139,92,246,.2)" />
      </div>

      <div className="grid-2">
        <Card title="Evolución del período" subtitle="Contactos, mensajes y ventas por día (SQL real)">
          {series.isLoading && !useDemo ? <LoadingState /> : hasChart ? (
            <LineChart
              labels={chartLabels.length ? chartLabels : (seriesData?.messages ?? []).map((row: any) => formatDate(row.day))}
              series={[
                { name: 'Contactos nuevos', color: '#3b82f6', points: contactPoints },
                { name: 'Mensajes enviados', color: '#8b5cf6', points: messagePoints },
                { name: 'Ventas (BOB)', color: '#22c55e', points: salePoints },
              ]}
            />
          ) : (
            <EmptyState title="Todavía no hay series" description="Las gráficas se llenan con contactos, mensajes y ventas reales a medida que se registran." />
          )}
        </Card>

        <Card title="Distribución de contactos" subtitle="Clasificación determinista de la base de datos">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              { label: 'Calientes', value: dashboardData.contacts.hot, color: '#f59e0b' },
              { label: 'Compradores', value: dashboardData.contacts.buyers, color: '#22c55e' },
              { label: 'Fríos', value: dashboardData.contacts.cold, color: '#3b82f6' },
              { label: 'Recuperados', value: dashboardData.contacts.recovered, color: '#8b5cf6' },
              { label: 'VIP', value: dashboardData.contacts.vip, color: '#ec4899' },
            ].map((row) => (
              <div key={row.label} className="progress-row">
                <span style={{ minWidth: 90, textAlign: 'left' }}>{row.label}</span>
                <div className="progress">
                  <span style={{ width: `${dashboardData.contacts.total ? (row.value / dashboardData.contacts.total) * 100 : 0}%`, background: row.color }} />
                </div>
                <span>{formatNumber(row.value)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid-2">
        <Card
          title="Actividad reciente"
          subtitle="Últimos registros de tu espacio de trabajo"
          action={<button className="btn btn-sm" type="button" onClick={() => router.push('/contactos')}>Ver contactos <ArrowRight size={13} /></button>}
        >
          {activity.isLoading && !useDemo ? <LoadingState /> : activityData?.newContacts?.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Contacto</th><th>WhatsApp</th><th>Alta</th></tr></thead>
                <tbody>
                  {activityData?.newContacts?.map((item: any) => (
                    <tr key={item.id} onClick={() => router.push(`/contactos?q=${encodeURIComponent(item.phoneE164)}`)}>
                      <td style={{ fontWeight: 600 }}>{item.name ?? 'Sin nombre'}</td>
                      <td>{item.phoneE164}</td>
                      <td>{relativeTime(item.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="Sin actividad reciente" description=" Aquí aparecerán los contactos capturados automáticamente por el webhook de WhatsApp." />
          )}
        </Card>

        <Card title="Estado del embudo" subtitle="Mensajes entregados y conversión">
          {[
            { label: 'Enviados', value: dashboardData.messages.sent, color: '#3b82f6' },
            { label: 'Entregados', value: dashboardData.messages.delivered, color: '#8b5cf6' },
            { label: 'Leídos', value: dashboardData.messages.read, color: '#22c55e' },
            { label: 'Fallidos', value: dashboardData.messages.failed, color: '#ef4444' },
          ].map((row) => (
            <div key={row.label} className="progress-row" style={{ marginBottom: 11 }}>
              <span style={{ minWidth: 90, textAlign: 'left' }}>{row.label}</span>
              <div className="progress">
                <span style={{ width: `${dashboardData.messages.sent ? (row.value / dashboardData.messages.sent) * 100 : 0}%`, background: row.color }} />
              </div>
              <span>{formatNumber(row.value)}</span>
            </div>
          ))}
          {!useDemo && activity.isError ? (
            <Notice>No se pudo cargar la actividad reciente. {activity.error instanceof Error ? activity.error.message : 'Intenta actualizar.'}</Notice>
          ) : null}
        </Card>
      </div>

      {activityData?.errors?.length ? (
        <Card title="Eventos con error" subtitle="Incidencias del webhook">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {activityData?.errors?.map((item: any) => (
              <div key={item.id} style={{ fontSize: 11, display: 'flex', gap: 8, alignItems: 'center' }}>
                <Pill color="red">{item.eventType}</Pill>
                <span style={{ color: 'var(--muted)' }}>{item.error}</span>
                <span style={{ marginLeft: 'auto', color: 'var(--muted)', fontSize: 10 }}>{formatDate(item.createdAt, true)}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </>
  );
}
