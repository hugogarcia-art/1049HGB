'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, Flame, Snowflake, ShoppingBag, Send, CheckCheck, Eye, AlertTriangle, TrendingUp } from 'lucide-react';
import { clientApi, errorMessage } from '@/lib/api';
import { Bars, EmptyState, GlassCard, PageHeader, Sparkline, StatCard } from '@/components/ui';

interface Summary {
  contacts: { total: number; new: number; hot: number; cold: number; buyers: number; vip: number; recovered: number };
  campaigns: { active: number; total: number };
  messages: { sent: number; delivered: number; read: number; failed: number; responseRate: number };
  sales: { count: number; revenue: number };
  periodDays: number;
}

interface Series {
  contacts: Array<{ day: string; value: number }>;
  messages: Array<{ day: string; sent: number; delivered: number }>;
  sales: Array<{ day: string; value: string; count: number }>;
}

export default function DashboardPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [series, setSeries] = useState<Series | null>(null);
  const [activity, setActivity] = useState<any>(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState(30);

  useEffect(() => {
    let alive = true;
    setError('');
    Promise.all([
      clientApi<Summary>(`/dashboard/summary?days=${days}`),
      clientApi<Series>(`/analytics/series?days=${days}`),
      clientApi<any>('/dashboard/activity'),
    ])
      .then(([s, se, ac]) => {
        if (!alive) return;
        setSummary(s);
        setSeries(se);
        setActivity(ac);
      })
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [days]);

  const contactBars =
    series?.contacts.map((point) => ({ label: point.day, value: Number(point.value) })) ?? [];
  const messageBars =
    series?.messages.map((point) => ({ label: point.day, value: Number(point.sent), secondary: Number(point.delivered) })) ?? [];
  const salesValues = series?.sales.map((point) => Number(point.value)) ?? [];

  return (
    <>
      <PageHeader
        title="Panel general"
        subtitle="Métricas reales de tu espacio de trabajo. No se muestran datos de demostración."
        actions={
          <>
            <select className="select w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={7}>Últimos 7 días</option>
              <option value={30}>Últimos 30 días</option>
              <option value={90}>Últimos 90 días</option>
            </select>
            <Link className="btn btn-primary" href="/campaigns">
              Nueva campaña
            </Link>
          </>
        }
      />

      {error ? <div className="glass mb-5 border-red-400/30 p-4 text-xs text-red-300">{error}</div> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Contactos" value={summary?.contacts.total ?? '—'} hint={`${summary?.contacts.new ?? 0} nuevos en el periodo`} icon={<Users size={18} />} tone="blue" />
        <StatCard label="Interesados" value={summary?.contacts.hot ?? '—'} hint={`${summary?.contacts.cold ?? 0} fríos`} icon={<Flame size={18} />} tone="orange" />
        <StatCard label="Compradores" value={summary?.contacts.buyers ?? '—'} hint={`${summary?.contacts.vip ?? 0} VIP · ${summary?.contacts.recovered ?? 0} recuperados`} icon={<ShoppingBag size={18} />} tone="green" />
        <StatCard label="Campañas activas" value={summary?.campaigns.active ?? '—'} hint={`${summary?.campaigns.total ?? 0} campañas en total`} icon={<TrendingUp size={18} />} tone="violet" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <GlassCard className="p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="eyebrow">Actividad</p>
              <h2 className="mt-1 text-sm font-bold">Contactos captados</h2>
            </div>
            <span className="text-muted text-[10px]">{days} días</span>
          </div>
          {contactBars.length ? <Bars data={contactBars} /> : <EmptyState title="Sin captaciones" description="Los contactos aparecerán aquí cuando lleguen mensajes o los importes." />}
        </GlassCard>

        <GlassCard className="p-5">
          <p className="eyebrow">Ingresos verificados</p>
          <p className="mt-2 text-3xl font-bold">Bs {Number(summary?.sales.revenue ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2 })}</p>
          <p className="text-muted mt-1 text-[10px]">{summary?.sales.count ?? 0} ventas registradas en el periodo</p>
          <div className="mt-4">
            <Sparkline values={salesValues} color="#22C55E" />
          </div>
        </GlassCard>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <GlassCard className="p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold">Mensajería</h2>
            <span className="badge badge-blue">Tasa de respuesta {summary?.messages.responseRate ?? 0}%</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="glass-subtle p-3"><p className="eyebrow">Enviados</p><p className="mt-1 text-lg font-semibold">{summary?.messages.sent ?? 0}</p></div>
            <div className="glass-subtle p-3"><p className="eyebrow">Entregados</p><p className="mt-1 text-lg font-semibold">{summary?.messages.delivered ?? 0}</p></div>
            <div className="glass-subtle p-3"><p className="eyebrow">Leídos</p><p className="mt-1 text-lg font-semibold">{summary?.messages.read ?? 0}</p></div>
            <div className="glass-subtle p-3"><p className="eyebrow">Fallidos</p><p className="mt-1 text-lg font-semibold">{summary?.messages.failed ?? 0}</p></div>
          </div>
          <div className="mt-4">{messageBars.length ? <Bars data={messageBars} /> : <p className="text-muted py-6 text-center text-xs">Sin mensajes en el periodo</p>}</div>
        </GlassCard>

        <GlassCard className="p-5">
          <h2 className="mb-3 text-sm font-bold">Actividad reciente</h2>
          <div className="space-y-3">
            {(activity?.newContacts ?? []).slice(0, 4).map((item: any) => (
              <div key={item.id} className="flex items-center gap-3">
                <span className="glass-subtle flex h-8 w-8 items-center justify-center rounded-lg"><Users size={14} /></span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{item.name || item.phoneE164}</p>
                  <p className="text-muted text-[10px]">Nuevo contacto</p>
                </div>
              </div>
            ))}
            {(activity?.campaigns ?? []).slice(0, 2).map((item: any) => (
              <div key={item.id} className="flex items-center gap-3">
                <span className="glass-subtle flex h-8 w-8 items-center justify-center rounded-lg"><Send size={14} /></span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{item.name}</p>
                  <p className="text-muted text-[10px]">Campaña {item.status}</p>
                </div>
              </div>
            ))}
            {(activity?.errors ?? []).slice(0, 2).map((item: any) => (
              <div key={item.id} className="flex items-center gap-3">
                <span className="glass-subtle flex h-8 w-8 items-center justify-center rounded-lg text-red-300"><AlertTriangle size={14} /></span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{item.eventType}</p>
                  <p className="truncate text-[10px] text-red-300">{item.error}</p>
                </div>
              </div>
            ))}
            {!activity?.newContacts?.length && !activity?.campaigns?.length && !activity?.errors?.length ? (
              <EmptyState title="Sin actividad" description="Cuando conectes WhatsApp y recibas mensajes, verás el detalle aquí." />
            ) : null}
          </div>
        </GlassCard>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <GlassCard className="p-4"><div className="flex items-center gap-3"><CheckCheck size={18} className="text-emerald-400" /><div><p className="eyebrow">Entregabilidad</p><p className="text-sm font-semibold">{summary?.messages.sent ? Math.round((summary.messages.delivered / summary.messages.sent) * 100) : 0}%</p></div></div></GlassCard>
        <GlassCard className="p-4"><div className="flex items-center gap-3"><Eye size={18} className="text-violet-300" /><div><p className="eyebrow">Lectura</p><p className="text-sm font-semibold">{summary?.messages.sent ? Math.round((summary.messages.read / summary.messages.sent) * 100) : 0}%</p></div></div></GlassCard>
        <GlassCard className="p-4"><div className="flex items-center gap-3"><Snowflake size={18} className="text-blue-300" /><div><p className="eyebrow">Contactos fríos</p><p className="text-sm font-semibold">{summary?.contacts.cold ?? 0}</p></div></div></GlassCard>
      </div>
    </>
  );
}
