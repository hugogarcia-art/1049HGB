'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw, TrendingUp } from 'lucide-react';
import { api } from '@/lib/api';
import { DEMO_MODE, demoSeries, demoSummary } from '@/lib/demo';
import { formatDate, formatMoney, formatNumber, STATUS_LABELS } from '@/lib/format';
import { BarChart, DonutChart, LineChart } from '../charts';
import { Card, DemoBadge, EmptyState, LoadingState, PageHeading, Pill } from '../ui';
import { FinancialTracking } from './FinancialTracking';

type Series = {
  contacts: Array<{ day: string; value: number }>;
  messages: Array<{ day: string; sent: number; delivered: number }>;
  sales: Array<{ day: string; value: string; count: number }>;
  campaigns: Array<{ id: string; name: string; status: string; total: number; sent: number; delivered: number; read: number }>;
};
type Summary = {
  contacts: { total: number; hot: number; cold: number; buyers: number; vip: number; recovered: number };
  messages: { sent: number; delivered: number; read: number; failed: number; responseRate: number };
  sales: { count: number; revenue: number };
};

export function AnalyticsModule() {
  const [days, setDays] = useState(30);
  const series = useQuery({ queryKey: ['analytics', 'series', days], queryFn: () => api.get<Series>(`/analytics/series?days=${days}`) });
  const summary = useQuery({ queryKey: ['dashboard', 'summary', days], queryFn: () => api.get<Summary>(`/dashboard/summary?days=${days}`) });

  const useDemo = DEMO_MODE;
  if (series.isLoading || summary.isLoading) return <LoadingState />;

  if (!DEMO_MODE && (!summary.data || summary.isError)) {
    return (
      <>
        <PageHeading eyebrow="Inteligencia de negocio" title="Analítica" description="Rendimiento de ventas, clientes y campañas según la actividad registrada." />
        <EmptyState
          title="No se pudo cargar la analítica"
          description={summary.error instanceof Error ? summary.error.message : 'Comprueba tu conexión e inténtalo de nuevo.'}
          action={
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => { series.refetch(); summary.refetch(); }}
            >
              Reintentar
            </button>
          }
        />
      </>
    );
  }

  const data = useDemo ? demoSeries : series.data;
  const summaryData = useDemo ? demoSummary : summary.data;
  const totalByDay = new Map<string, number>();
  for (const row of data?.sales ?? []) totalByDay.set(row.day, Number(row.value));
  for (const row of data?.contacts ?? []) totalByDay.set(row.day, (totalByDay.get(row.day) ?? 0) + Number(row.value));
  const labels = Array.from(totalByDay.keys()).sort().map((day) => formatDate(day));

  return (
    <>
      <PageHeading
        eyebrow="Inteligencia de negocio"
        title="Analítica"
        description="Rendimiento de ventas, clientes y campañas según la actividad registrada."
        actions={
          <>
            {useDemo ? <DemoBadge /> : null}
            <select className="select" value={days} onChange={(event) => setDays(Number(event.target.value))} aria-label="Período de analítica">
              <option value={7}>7 días</option>
              <option value={30}>30 días</option>
              <option value={90}>90 días</option>
            </select>
            <button className="btn" type="button" disabled={series.isFetching || summary.isFetching} onClick={() => { series.refetch(); summary.refetch(); }}>
              <RefreshCw size={14} /> {series.isFetching || summary.isFetching ? 'Actualizando…' : 'Actualizar'}
            </button>
          </>
        }
      />

      {!useDemo && series.isError ? (
        <Card>
          <div role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              No se pudieron cargar las series. {series.error instanceof Error ? series.error.message : 'Intenta actualizar.'}
            </span>
            <button className="btn btn-sm" type="button" onClick={() => series.refetch()}>Reintentar</button>
          </div>
        </Card>
      ) : null}

      {summaryData ? (
        <div className="grid-stats">
          <Card className="tight"><div className="stat-label">INGRESOS DEL PERÍODO</div><div className="stat-value gradient-text" style={{ fontSize: 23 }}>{formatMoney(summaryData.sales.revenue)}</div><div className="stat-foot">{summaryData.sales.count} ventas verificadas</div></Card>
          <Card className="tight"><div className="stat-label">TASA DE RESPUESTA</div><div className="stat-value gradient-text" style={{ fontSize: 23 }}>{summaryData.messages.responseRate}%</div><div className="stat-foot">{summaryData.messages.sent} mensajes enviados</div></Card>
          <Card className="tight"><div className="stat-label">TASA DE ENTREGA</div><div className="stat-value gradient-text" style={{ fontSize: 23 }}>{summaryData.messages.sent ? Math.round((summaryData.messages.delivered / summaryData.messages.sent) * 100) : 0}%</div><div className="stat-foot">{summaryData.messages.delivered} entregados</div></Card>
          <Card className="tight"><div className="stat-label">CONTACTOS NUEVOS</div><div className="stat-value gradient-text" style={{ fontSize: 23 }}>{formatNumber(summaryData.contacts.total)}</div><div className="stat-foot">Base acumulada</div></Card>
        </div>
      ) : null}

      <div className="grid-2">
        <Card title="Evolución diaria" subtitle="Contactos nuevos, mensajes y ventas">
          {labels.length ? (
            <LineChart
              labels={labels}
              series={[
                { name: 'Contactos', color: '#3b82f6', points: (data?.contacts ?? []).map((row) => Number(row.value)) },
                { name: 'Mensajes enviados', color: '#8b5cf6', points: (data?.messages ?? []).map((row) => Number(row.sent)) },
                { name: 'Mensajes entregados', color: '#22c55e', points: (data?.messages ?? []).map((row) => Number(row.delivered)) },
              ]}
            />
          ) : <EmptyState title="Sin series en el período" description="Cambia el rango de fechas o registra actividad real." />}
        </Card>

        <Card title="Distribución de clientes" subtitle="Clasificación actual de la base de datos">
          {summaryData ? (
            <DonutChart
              centerLabel="Contactos"
              items={[
                { label: 'Calientes', value: summaryData.contacts.hot, color: '#f59e0b' },
                { label: 'Compradores', value: summaryData.contacts.buyers, color: '#22c55e' },
                { label: 'Fríos', value: summaryData.contacts.cold, color: '#3b82f6' },
                { label: 'VIP', value: summaryData.contacts.vip, color: '#ec4899' },
                { label: 'Recuperados', value: summaryData.contacts.recovered, color: '#8b5cf6' },
              ]}
            />
          ) : null}
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Rendimiento por campaña" subtitle="Entregas reales registradas por destinatario">
          {data?.campaigns?.length ? (
            <BarChart items={data.campaigns.map((campaign) => ({ label: campaign.name, value: Number(campaign.delivered), color: '#3b82f6' }))} />
          ) : <EmptyState title="Sin campañas" description="Las campañas aparecerán aquí cuando tengan destinatarios." />}
        </Card>

        <Card title="Detalle de campañas" subtitle="Estado y volumen de cada envío" action={<Activity size={15} style={{ color: '#8b5cf6' }} />}>
          {data?.campaigns?.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Campaña</th><th>Estado</th><th>Destinatarios</th><th>Entregados</th><th>Leídos</th></tr></thead>
                <tbody>
                  {data.campaigns.map((campaign) => (
                    <tr key={campaign.id}>
                      <td style={{ fontWeight: 600 }}>{campaign.name}</td>
                      <td><Pill color={campaign.status === 'running' ? 'green' : 'violet'}>{STATUS_LABELS[campaign.status] ?? campaign.status}</Pill></td>
                      <td>{formatNumber(campaign.total)}</td>
                      <td>{formatNumber(campaign.delivered)}</td>
                      <td>{formatNumber(campaign.read)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Sin datos de campañas" description="Prepara destinatarios desde la sección Campañas." />}
        </Card>
      </div>

      {data?.sales?.length ? (
        <Card title="Ventas por día" subtitle="Montos reales de ventas verificadas" action={<TrendingUp size={15} style={{ color: '#22c55e' }} />}>
          <BarChart items={data.sales.map((sale) => ({ label: formatDate(sale.day), value: Number(sale.value), color: '#22c55e' }))} />
        </Card>
      ) : null}

      <FinancialTracking days={days} />
    </>
  );
}
