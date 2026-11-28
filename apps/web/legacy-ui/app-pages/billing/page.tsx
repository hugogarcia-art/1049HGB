'use client';

import { useEffect, useState } from 'react';
import { CreditCard, Check } from 'lucide-react';
import { clientApi, errorMessage } from '@/lib/api';
import { Badge, GlassCard, PageHeader, ProgressBar } from '@/components/ui';

interface Billing {
  subscription: { planKey: string; status: string };
  plan: { key: string; name: string; limits: Record<string, number | null>; features: string[]; currency: string | null; priceAmount: string | null } | null;
  availablePlans: Array<{ key: string; name: string; features: string[]; currency: string | null }>;
  usage: { users: number; contacts: number; campaigns: number; storageBytes: number };
  limits: Record<string, number | null>;
}

const LABELS: Record<string, string> = {
  users: 'Usuarios',
  contacts: 'Contactos',
  campaigns: 'Campañas',
  storageBytes: 'Almacenamiento',
};

export default function BillingPage() {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    try { setBilling(await clientApi<Billing>('/billing')); }
    catch (err) { setError(errorMessage(err)); }
  }

  useEffect(() => { load(); }, []);

  async function changePlan(key: string) {
    setError('');
    setNotice('');
    try {
      await clientApi('/billing/plan', { method: 'PATCH', body: JSON.stringify({ planKey: key }) });
      setNotice(`Plan cambiado a ${key}.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const formatValue = (key: string, value: number) =>
    key === 'storageBytes' ? `${(value / 1_000_000_000).toFixed(2)} GB` : value.toLocaleString('es-BO');

  return (
    <>
      <PageHeader title="Plan y facturación" subtitle="Límites configurables y consumo real. Precios finales se definen con el proveedor." />
      {error ? <div className="glass mb-4 border-red-400/30 p-4 text-xs text-red-300">{error}</div> : null}
      {notice ? <div className="glass mb-4 border-emerald-400/30 p-4 text-xs text-emerald-300">{notice}</div> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <GlassCard className="p-5 lg:col-span-2" strong>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Plan actual</p>
              <h2 className="mt-1 text-2xl font-extrabold">{billing?.plan?.name ?? billing?.subscription.planKey ?? '—'}</h2>
              <p className="text-muted mt-1 text-xs">Estado: {billing?.subscription.status ?? '—'}</p>
            </div>
            <Badge className="badge-violet"><CreditCard size={12} /> {billing?.plan?.currency ? `${billing.plan.currency} ${billing.plan.priceAmount ?? '—'}` : 'Precio por definir'}</Badge>
          </div>
          <div className="mt-5 space-y-4">
            {Object.entries(LABELS).map(([key, label]) => {
              const limit = billing?.limits[key] ?? null;
              const used = billing?.usage[key as keyof Billing['usage']] ?? 0;
              return (
                <div key={key}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold">{label}</span>
                    <span className="text-muted">{formatValue(key, used)} / {limit === null ? 'Ilimitado' : formatValue(key, limit)}</span>
                  </div>
                  {limit === null ? <div className="progress"><span style={{ width: '8%' }} /></div> : <ProgressBar value={used} max={limit} />}
                </div>
              );
            })}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <h2 className="mb-3 text-sm font-bold">Funciones incluidas</h2>
          <div className="space-y-2">
            {(billing?.plan?.features ?? []).map((feature) => (
              <div key={feature} className="flex items-center gap-2 text-xs"><Check size={14} className="text-emerald-400" /> {feature}</div>
            ))}
          </div>
        </GlassCard>
      </div>

      <GlassCard className="mt-5 p-5">
        <h2 className="mb-4 text-sm font-bold">Planes disponibles</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {(billing?.availablePlans ?? []).map((plan) => {
            const active = plan.key === billing?.subscription.planKey;
            return (
              <div key={plan.key} className={`glass-subtle flex flex-col p-4 ${active ? 'border-blue-400/40' : ''}`}>
                <div className="flex items-center justify-between"><p className="text-sm font-bold">{plan.name}</p>{active ? <Badge className="badge-blue">Actual</Badge> : null}</div>
                <p className="text-muted mt-1 text-[10px]">Precio: {plan.currency ?? 'por definir'}</p>
                <ul className="text-muted mt-3 flex-1 space-y-1 text-[10px]">
                  {plan.features.map((feature) => <li key={feature}>• {feature}</li>)}
                </ul>
                <button className="btn btn-sm mt-4" disabled={active} onClick={() => changePlan(plan.key)}>{active ? 'Plan activo' : 'Seleccionar'}</button>
              </div>
            );
          })}
        </div>
      </GlassCard>
    </>
  );
}
