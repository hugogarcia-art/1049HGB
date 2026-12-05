'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Plus, Wallet } from 'lucide-react';
import { api, type AuthUser } from '@/lib/api';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { AMERICAN_CURRENCIES } from '@sr/shared';
import { useToast } from '../Providers';
import { Card, EmptyState, Field, LoadingState, Modal, Pill } from '../ui';

type Aggregate = { label: string; count: number; revenue: number };
type FinanceSummary = {
  currency: string;
  sales: {
    count: number;
    revenue: number;
    averageDaysToPurchase: number | null;
    byCity: Aggregate[];
    byGender: Aggregate[];
    byWeekday: Aggregate[];
    topBuyers: Array<{ contactId: string; name: string | null; phone: string | null; count: number; revenue: number }>;
  };
  payments: { received: number; pending: number; entries: number };
  expenses: { total: number; paid: number; pending: number; byCategory: Record<string, number> };
  netProfit: number;
  capital: { opening: number; openingCurrency: string; openingIncluded: boolean; asOf: string | null; available: number };
  transactions: Array<{
    id: string;
    type: string;
    category: string;
    amount: string;
    status: string;
    note: string | null;
    occurredAt: string;
  }>;
};
type FinanceOptions = {
  sales: Array<{ id: string; amount: string; currency: string; soldAt: string; name: string | null; phoneE164: string | null }>;
  campaigns: Array<{ id: string; name: string; status: string }>;
};
type MetaInsights = {
  periodDays: number;
  since: string;
  until: string;
  currency: string;
  adAccountId: string;
  adAccountName: string | null;
  totals: { spend: number; reach: number; impressions: number; clicks: number };
  campaigns: Array<{
    campaignId: string;
    name: string;
    reenAdsCampaignId: string | null;
    reenAdsCampaignName: string | null;
    spend: number;
    reach: number;
    impressions: number;
    clicks: number;
  }>;
  ads: MetaAdInsight[];
  launchedAds: Array<{
    adId: string;
    adName: string;
    campaignId: string;
    campaignName: string;
    reenAdsCampaignId: string;
    reenAdsCampaignName: string;
  }>;
};
type MetaAdInsight = {
  adId: string;
  adName: string;
  campaignId: string;
  campaignName: string;
  reenAdsCampaignId: string | null;
  reenAdsCampaignName: string | null;
  spend: number;
  reach: number;
  impressions: number;
  clicks: number;
  pixelPurchases: number;
  pixelLeads: number;
  pixelPurchaseValue: number;
};
type MetaConnection = {
  status: string;
  selectedAdAccountId?: string | null;
  adAccounts?: Array<{ id: string; accountId: string; name: string; currency?: string }>;
};
type MetaPixel = { pixelId: string | null; isActive: boolean };

const today = () => new Date().toISOString().slice(0, 10);
const expenseLabels: Record<string, string> = {
  product_cost: 'Costo de productos',
  shipping: 'Envíos',
  advertising: 'Publicidad',
  other: 'Otros gastos',
};
const genderLabels: Record<string, string> = {
  female: 'Mujer',
  male: 'Hombre',
  non_binary: 'No binario',
  prefer_not_to_say: 'Prefiere no decirlo',
  not_reported: 'No indicado',
};

export function FinancialTracking({ days }: { days: number }) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<AuthUser>('/auth/me') });
  const [entryOpen, setEntryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reportCurrencyOverride, setReportCurrencyOverride] = useState<string | null>(null);
  const [entry, setEntry] = useState({
    type: 'expense',
    category: 'other',
    amount: '',
    currency: '',
    status: 'paid',
    saleId: '',
    adCampaignId: '',
    note: '',
    date: today(),
  });
  const [settings, setSettings] = useState({ openingCapital: '', asOf: today() });
  const reportCurrency = reportCurrencyOverride ?? me.data?.preferredCurrency ?? 'BOB';
  const entryCurrency = entry.currency || me.data?.preferredCurrency || 'BOB';

  const summary = useQuery({
    queryKey: ['finance', 'summary', days, reportCurrency],
    queryFn: () => api.get<FinanceSummary>(`/finance/summary?days=${days}&currency=${reportCurrency}`),
  });
  const options = useQuery({
    queryKey: ['finance', 'options'],
    queryFn: () => api.get<FinanceOptions>('/finance/options'),
  });
  const adInsights = useQuery({
    queryKey: ['reenads', 'insights', days],
    queryFn: () => api.get<MetaInsights>(`/reenads/insights?days=${days}`),
    retry: false,
  });
  const metaConnection = useQuery({
    queryKey: ['meta-connection'],
    queryFn: () => api.get<MetaConnection>('/social/meta/connection'),
    retry: false,
  });
  const metaPixel = useQuery({
    queryKey: ['meta-pixel'],
    queryFn: () => api.get<MetaPixel>('/reenads/pixel'),
    retry: false,
  });
  const selectAdAccount = useMutation({
    mutationFn: (adAccountId: string) => api.patch('/social/meta/ad-account', { adAccountId }),
    onSuccess: async () => {
      notify('Cuenta publicitaria actualizada', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['meta-connection'] }),
        queryClient.invalidateQueries({ queryKey: ['reenads', 'insights'] }),
        queryClient.invalidateQueries({ queryKey: ['finance'] }),
      ]);
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['finance'] });
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
  };

  const createTransaction = useMutation({
    mutationFn: () => api.post('/finance/transactions', {
      type: entry.type,
      category: entry.type === 'income' ? 'sale_payment' : entry.category,
      amount: Number(entry.amount),
      currency: entryCurrency,
      status: entry.status,
      saleId: entry.saleId || undefined,
      adCampaignId: entry.adCampaignId || undefined,
      note: entry.note.trim() || undefined,
      occurredAt: new Date(`${entry.date}T12:00:00-04:00`).toISOString(),
    }),
    onSuccess: () => {
      setEntryOpen(false);
      setEntry({ type: 'expense', category: 'other', amount: '', currency: '', status: 'paid', saleId: '', adCampaignId: '', note: '', date: today() });
      notify('Movimiento financiero registrado', 'success');
      refresh();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const saveSettings = useMutation({
    mutationFn: () => api.put('/finance/settings', {
      openingCapital: Number(settings.openingCapital),
      asOf: new Date(`${settings.asOf}T00:00:00-04:00`).toISOString(),
    }),
    onSuccess: () => {
      setSettingsOpen(false);
      notify('Saldo inicial guardado', 'success');
      refresh();
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  if (summary.isLoading) return <LoadingState />;
  if (!summary.data) {
    return <EmptyState title="No se pudo cargar la analítica financiera" description={summary.error instanceof Error ? summary.error.message : 'Intenta actualizar la página.'} />;
  }

  const data = summary.data;
  const metaCurrencyMatches = Boolean(adInsights.data && adInsights.data.currency.toUpperCase() === data.currency.toUpperCase());
  const metaSpendIncluded = metaCurrencyMatches && adInsights.data ? adInsights.data.totals.spend : 0;
  const totalExpenses = data.expenses.total + metaSpendIncluded;
  const netProfit = data.netProfit - metaSpendIncluded;
  const normalizeAdAccountId = (id?: string | null) => (id ?? '').replace(/^act_/, '');
  const connectedAccounts = metaConnection.data?.adAccounts ?? [];
  const selectedAdAccountId = normalizeAdAccountId(metaConnection.data?.selectedAdAccountId ?? adInsights.data?.adAccountId);
  const adStatsById = new Map((adInsights.data?.ads ?? []).map((ad) => [ad.adId, ad]));
  const launchedAdIds = new Set((adInsights.data?.launchedAds ?? []).map((ad) => ad.adId));
  const analyticsAds: Array<{ adId: string; adName: string; campaignName: string; stats?: MetaAdInsight }> = [
    ...(adInsights.data?.launchedAds ?? []).map((ad) => ({
      adId: ad.adId,
      adName: adStatsById.get(ad.adId)?.adName ?? ad.adName,
      campaignName: ad.reenAdsCampaignName,
      stats: adStatsById.get(ad.adId),
    })),
    ...(adInsights.data?.ads ?? [])
      .filter((ad) => !launchedAdIds.has(ad.adId))
      .map((ad) => ({ adId: ad.adId, adName: ad.adName, campaignName: ad.campaignName, stats: ad })),
  ];
  const openSettings = () => {
    setSettings({
      openingCapital: String(data.capital.opening),
      asOf: data.capital.asOf ? data.capital.asOf.slice(0, 10) : today(),
    });
    setSettingsOpen(true);
  };

  return (
    <>
      <Card
        title="Finanzas y ventas"
        subtitle="Los importes se muestran por moneda, sin conversiones automáticas."
        action={
          <div style={{ display: 'flex', gap: 7 }}>
            <button className="btn btn-sm" type="button" onClick={openSettings}><Wallet size={13} /> Saldo inicial</button>
            <button className="btn btn-sm btn-primary" type="button" onClick={() => setEntryOpen(true)}><Plus size={13} /> Registrar movimiento</button>
          </div>
        }
      >
        <div className="finance-currency-filter">
          <div>
            <strong>Moneda del informe</strong>
            <span>Solo incluye registros en la moneda seleccionada.</span>
          </div>
          <select className="select" aria-label="Moneda del informe" value={reportCurrency} onChange={(event) => setReportCurrencyOverride(event.target.value)}>
            {AMERICAN_CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>
            ))}
          </select>
        </div>
        <div className="grid-stats">
          <Metric label="VENTAS REGISTRADAS" value={formatMoney(data.sales.revenue, data.currency)} foot={`${formatNumber(data.sales.count)} ventas`} />
          <Metric label="PAGOS RECIBIDOS" value={formatMoney(data.payments.received, data.currency)} foot={`${formatMoney(data.payments.pending, data.currency)} pendientes`} />
          <Metric label="EGRESOS DEL PERÍODO" value={formatMoney(totalExpenses, data.currency)} foot={`${formatMoney(data.expenses.paid, data.currency)} pagados${metaSpendIncluded ? ` · Meta: ${formatMoney(metaSpendIncluded, data.currency)}` : ''}`} />
          <Metric label="UTILIDAD NETA" value={formatMoney(netProfit, data.currency)} foot={metaCurrencyMatches && adInsights.data
            ? `Incluye Meta Ads: ${formatMoney(metaSpendIncluded, data.currency)}`
            : adInsights.data
              ? `Meta Ads no sumado: moneda ${adInsights.data.currency} distinta a ${data.currency}`
              : 'Cobros recibidos menos egresos registrados; Meta Ads no disponible'} />
          <Metric
            label="CAPITAL DISPONIBLE"
            value={formatMoney(data.capital.available, data.currency)}
            foot={data.capital.openingIncluded
              ? `Saldo inicial: ${formatMoney(data.capital.opening, data.capital.openingCurrency)}`
              : `Saldo inicial: ${formatMoney(data.capital.opening, data.capital.openingCurrency)} (no incluido: moneda distinta)`}
          />
        </div>

        <div className="grid-2" style={{ marginTop: 14 }}>
          <div className="glass-subtle" style={{ padding: 13 }}>
            <div className="stat-label">EGRESOS POR CATEGORÍA</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              {Object.entries(expenseLabels).map(([key, label]) => (
                <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11 }}>
                  <span>{label}</span>
                  <strong>{formatMoney(data.expenses.byCategory[key] ?? 0, data.currency)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="glass-subtle" style={{ padding: 13 }}>
            <div className="stat-label">VENTAS POR CIUDAD Y DÍA</div>
            <div style={{ display: 'flex', gap: 14, marginTop: 10 }}>
              <AggregateList title="Ciudades" rows={data.sales.byCity.slice(0, 5)} currency={data.currency} />
              <AggregateList title="Días" rows={data.sales.byWeekday} currency={data.currency} />
            </div>
            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 10 }}>
              {data.sales.averageDaysToPurchase == null
                ? 'Aún no hay datos suficientes para calcular los días hasta la compra.'
                : `Promedio hasta la compra: ${data.sales.averageDaysToPurchase} días`}
            </div>
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 14 }}>
          <div className="glass-subtle" style={{ padding: 13 }}>
            <div className="stat-label">COMPRAS POR GÉNERO DECLARADO</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              {data.sales.byGender.length ? data.sales.byGender.map((row) => (
                <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                  <span>{genderLabels[row.label] ?? row.label}</span>
                  <strong>{formatNumber(row.count)} compras · {formatMoney(row.revenue, data.currency)}</strong>
                </div>
              )) : <span style={{ fontSize: 10, color: 'var(--muted)' }}>Sin datos declarados para el período.</span>}
            </div>
            <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 9 }}>Solo usa información declarada voluntariamente; no se infiere.</div>
          </div>
          <div className="glass-subtle" style={{ padding: 13 }}>
            <div className="stat-label">CLIENTES QUE MÁS COMPRAN</div>
            {data.sales.topBuyers.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
                {data.sales.topBuyers.slice(0, 5).map((buyer) => (
                  <div key={buyer.contactId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 10 }}>
                    <span>{buyer.name ?? buyer.phone ?? 'Cliente'} · {buyer.count} compras</span>
                    <strong>{formatMoney(buyer.revenue, data.currency)}</strong>
                  </div>
                ))}
              </div>
            ) : <span style={{ display: 'block', fontSize: 10, color: 'var(--muted)', marginTop: 10 }}>No hay ventas asociadas a contactos en el período.</span>}
          </div>
        </div>

        <div className="glass-subtle" style={{ padding: 13, marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div className="stat-label">INVERSIÓN Y ALCANCE REPORTADOS POR META ADS</div>
              <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 5 }}>
                Cuenta activa: {adInsights.data?.adAccountName ?? '—'} · ID {adInsights.data?.adAccountId ?? (selectedAdAccountId || '—')}
              </div>
            </div>
            {connectedAccounts.length ? (
              <select
                className="select"
                aria-label="Cuenta publicitaria de Meta"
                value={selectedAdAccountId}
                disabled={metaConnection.data?.status !== 'connected' || selectAdAccount.isPending}
                onChange={(event) => selectAdAccount.mutate(event.target.value)}
                style={{ maxWidth: 300 }}
              >
                <option value="">Selecciona una cuenta publicitaria</option>
                {connectedAccounts.map((account) => (
                  <option key={account.id} value={normalizeAdAccountId(account.accountId || account.id)}>
                    {account.name} · {normalizeAdAccountId(account.accountId || account.id)}{account.currency ? ` · ${account.currency}` : ''}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 8 }}>
            Meta Pixel: {metaPixel.data?.isActive && metaPixel.data.pixelId
              ? `activo · ID ${metaPixel.data.pixelId}`
              : metaPixel.isError
                ? `no se pudo consultar · ${metaPixel.error instanceof Error ? metaPixel.error.message : 'error'}`
                : 'sin configurar o inactivo'}
          </div>
          {adInsights.isLoading ? <LoadingState label="Consultando Meta Ads…" /> : adInsights.data ? (
            <>
              <div className="grid-stats" style={{ marginTop: 10 }}>
                <Metric label="INVERSIÓN META" value={formatMoney(adInsights.data.totals.spend, adInsights.data.currency)} foot={`${adInsights.data.since} al ${adInsights.data.until}`} />
                <Metric label="PERSONAS ALCANZADAS" value={formatNumber(adInsights.data.totals.reach)} foot="Alcance único reportado por Meta" />
                <Metric label="IMPRESIONES" value={formatNumber(adInsights.data.totals.impressions)} foot={`${formatNumber(adInsights.data.totals.clicks)} clics`} />
              </div>
              {adInsights.data.campaigns.length ? (
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table className="table">
                    <thead><tr><th>Campaña / ID de Meta</th><th>Campaña ReenAds</th><th>Inversión</th><th>Alcance</th><th>Impresiones</th><th>Clics</th></tr></thead>
                    <tbody>
                      {adInsights.data.campaigns.map((campaign) => (
                        <tr key={campaign.campaignId}>
                          <td>{campaign.name}<div style={{ fontSize: 9, color: 'var(--muted)' }}>ID {campaign.campaignId}</div></td>
                          <td>{campaign.reenAdsCampaignName ?? 'No vinculada a ReenAds'}</td>
                          <td>{formatMoney(campaign.spend, adInsights.data!.currency)}</td>
                          <td>{formatNumber(campaign.reach)}</td>
                          <td>{formatNumber(campaign.impressions)}</td>
                          <td>{formatNumber(campaign.clicks)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 10 }}>Meta no devolvió campañas con actividad para este período.</div>}
              {analyticsAds.length ? (
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table className="table">
                    <thead><tr><th>Anuncio publicado / ID</th><th>Campaña</th><th>Inversión</th><th>Clics</th><th>Compras Pixel</th><th>Leads Pixel</th></tr></thead>
                    <tbody>
                      {analyticsAds.map((ad) => (
                        <tr key={ad.adId}>
                          <td>{ad.adName}<div style={{ fontSize: 9, color: 'var(--muted)' }}>ID {ad.adId}</div></td>
                          <td>{ad.campaignName}</td>
                          <td>{ad.stats ? formatMoney(ad.stats.spend, adInsights.data!.currency) : '—'}</td>
                          <td>{ad.stats ? formatNumber(ad.stats.clicks) : '—'}</td>
                          <td>{ad.stats ? `${formatNumber(ad.stats.pixelPurchases)}${ad.stats.pixelPurchaseValue ? ` · ${formatMoney(ad.stats.pixelPurchaseValue, adInsights.data!.currency)}` : ''}` : '—'}</td>
                          <td>{ad.stats ? formatNumber(ad.stats.pixelLeads) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : (
            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 8 }}>
              Meta Ads no está disponible: {adInsights.error instanceof Error ? adInsights.error.message : 'conecta una cuenta con permiso de lectura de anuncios.'}
            </div>
          )}
          <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 9 }}>
            La inversión de Meta se incluye en egresos y utilidad solo si usa la misma moneda. Evita registrar manualmente el mismo gasto de Meta para no duplicarlo.
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <div className="stat-label" style={{ marginBottom: 8 }}>MOVIMIENTOS RECIENTES</div>
          {data.transactions.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Fecha</th><th>Tipo</th><th>Categoría</th><th>Estado</th><th>Detalle</th><th>Monto</th></tr></thead>
                <tbody>
                  {data.transactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td>{formatDate(transaction.occurredAt)}</td>
                      <td>{transaction.type === 'income' ? 'Ingreso' : 'Egreso'}</td>
                      <td>{transaction.category === 'sale_payment' ? 'Pago de venta' : expenseLabels[transaction.category] ?? transaction.category}</td>
                      <td><Pill color={transaction.status === 'paid' ? 'green' : 'orange'}>{transaction.status === 'paid' ? 'Pagado' : 'Pendiente'}</Pill></td>
                      <td>{transaction.note ?? '—'}</td>
                      <td>{formatMoney(transaction.amount, data.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Sin movimientos" description="Registra pagos y gastos para que la analítica refleje tus finanzas reales." />}
        </div>
      </Card>

      {entryOpen ? (
        <Modal title="Registrar movimiento" subtitle={`Se guardará en ${entryCurrency}; no se aplican conversiones automáticas.`} onClose={() => setEntryOpen(false)}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); createTransaction.mutate(); }}>
            <Field label="Movimiento">
              <select className="select" value={entry.type} onChange={(event) => setEntry({
                ...entry,
                type: event.target.value,
                category: event.target.value === 'income' ? 'sale_payment' : 'other',
              })}>
                <option value="expense">Egreso</option>
                <option value="income">Pago recibido</option>
              </select>
            </Field>
            {entry.type === 'expense' ? (
              <Field label="Categoría">
                <select className="select" value={entry.category} onChange={(event) => setEntry({ ...entry, category: event.target.value })}>
                  <option value="product_cost">Costo de productos</option>
                  <option value="shipping">Envíos</option>
                  <option value="advertising">Publicidad</option>
                  <option value="other">Otro gasto</option>
                </select>
              </Field>
            ) : <Field label="Categoría"><input className="input" value="Pago de venta" readOnly /></Field>}
            <Field label="Moneda">
              <select className="select" value={entryCurrency} onChange={(event) => setEntry({ ...entry, currency: event.target.value })}>
                {AMERICAN_CURRENCIES.map((currency) => (
                  <option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>
                ))}
              </select>
            </Field>
            <Field label={`Monto (${entryCurrency}) *`}>
              <input className="input" type="number" min="0.01" step="0.01" required value={entry.amount} onChange={(event) => setEntry({ ...entry, amount: event.target.value })} />
            </Field>
            <Field label="Estado">
              <select className="select" value={entry.status} onChange={(event) => setEntry({ ...entry, status: event.target.value })}>
                <option value="paid">Pagado / recibido</option>
                <option value="pending">Pendiente</option>
              </select>
            </Field>
            {(entry.type === 'income' || entry.category === 'product_cost' || entry.category === 'shipping') ? (
              <Field label={entry.type === 'income' ? 'Venta relacionada' : 'Venta relacionada (opcional)'} full>
                <select className="select" value={entry.saleId} onChange={(event) => setEntry({ ...entry, saleId: event.target.value })}>
                  <option value="">Sin asociar</option>
                  {(options.data?.sales ?? []).map((sale) => (
                    <option key={sale.id} value={sale.id}>{sale.name ?? sale.phoneE164 ?? 'Venta'} · {formatMoney(sale.amount, sale.currency)} · {formatDate(sale.soldAt)}</option>
                  ))}
                </select>
              </Field>
            ) : null}
            {entry.type === 'expense' && entry.category === 'advertising' ? (
              <>
                <Field label="Campaña publicitaria" full>
                  <select className="select" value={entry.adCampaignId} onChange={(event) => setEntry({ ...entry, adCampaignId: event.target.value })}>
                    <option value="">Gasto sin campaña asociada</option>
                    {(options.data?.campaigns ?? []).map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
                  </select>
                </Field>
                <div className="full" style={{ fontSize: 10, color: 'var(--muted)' }}>
                  Si Meta Ads está conectado, su gasto se agrega automáticamente. No registres aquí el mismo gasto de Meta.
                </div>
              </>
            ) : null}
            <Field label="Fecha">
              <input className="input" type="date" required value={entry.date} onChange={(event) => setEntry({ ...entry, date: event.target.value })} />
            </Field>
            <Field label="Descripción" full>
              <input className="input" maxLength={500} value={entry.note} onChange={(event) => setEntry({ ...entry, note: event.target.value })} placeholder="Detalle del pago o gasto" />
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" type="button" onClick={() => setEntryOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={createTransaction.isPending}>
                <Banknote size={13} /> {createTransaction.isPending ? 'Guardando…' : 'Guardar movimiento'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {settingsOpen ? (
        <Modal title="Saldo inicial de empresa" subtitle="Este saldo se registra en BOB y solo se incluye en informes de esa moneda." onClose={() => setSettingsOpen(false)}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); saveSettings.mutate(); }}>
            <Field label="Capital inicial (BOB)">
              <input className="input" type="number" min="0" step="0.01" required value={settings.openingCapital} onChange={(event) => setSettings({ ...settings, openingCapital: event.target.value })} />
            </Field>
            <Field label="Fecha base">
              <input className="input" type="date" required value={settings.asOf} onChange={(event) => setSettings({ ...settings, asOf: event.target.value })} />
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" type="button" onClick={() => setSettingsOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={saveSettings.isPending}>{saveSettings.isPending ? 'Guardando…' : 'Guardar saldo inicial'}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}

function Metric({ label, value, foot }: { label: string; value: string; foot: string }) {
  return (
    <Card className="tight">
      <div className="stat-label">{label}</div>
      <div className="stat-value gradient-text" style={{ fontSize: 20 }}>{value}</div>
      <div className="stat-foot">{foot}</div>
    </Card>
  );
}

function AggregateList({ title, rows, currency }: { title: string; rows: Aggregate[]; currency: string }) {
  return (
    <div style={{ minWidth: 0, flex: 1 }}>
      <div style={{ fontSize: 9, color: 'var(--muted)', marginBottom: 7 }}>{title}</div>
      {rows.length ? rows.map((row) => (
        <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 9, marginBottom: 5 }}>
          <span style={{ textTransform: 'capitalize' }}>{row.label}</span>
          <strong>{row.count} · {formatMoney(row.revenue, currency)}</strong>
        </div>
      )) : <span style={{ fontSize: 9, color: 'var(--muted)' }}>Sin datos</span>}
    </div>
  );
}
