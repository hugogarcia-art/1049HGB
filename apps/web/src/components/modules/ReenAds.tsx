'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Plus, Send, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, EmptyState, LoadingState, Notice, PageHeading, Pill } from '../ui';
import { MetaConnectionCard } from './MetaConnectionCard';

const ReenAdsLocationMap = dynamic(() => import('./ReenAdsLocationMap'), {
  ssr: false,
  loading: () => <div className="glass-subtle" style={{ height: 300, display: 'grid', placeItems: 'center' }}>Cargando mapa…</div>,
});

const OBJECTIVES = [
  { value: 'OUTCOME_ENGAGEMENT', label: 'Interacción' },
  { value: 'OUTCOME_TRAFFIC', label: 'Tráfico' },
  { value: 'OUTCOME_SALES', label: 'Ventas' },
  { value: 'OUTCOME_LEADS', label: 'Clientes potenciales' },
  { value: 'OUTCOME_AWARENESS', label: 'Reconocimiento' },
];

const PLACEMENTS = [
  { value: 'facebook_feed', label: 'Facebook · Feed' },
  { value: 'facebook_stories', label: 'Facebook · Historias' },
  { value: 'facebook_reels', label: 'Facebook · Reels' },
  { value: 'instagram_feed', label: 'Instagram · Feed' },
  { value: 'instagram_stories', label: 'Instagram · Historias' },
  { value: 'instagram_reels', label: 'Instagram · Reels' },
];

type AdCampaign = {
  id: string;
  prompt: string;
  name?: string;
  imageUrl?: string;
  primaryText?: string;
  status: string;
  objective?: string;
  createdAt: string;
};

type MetaConnection = {
  status: string;
  selectedAdAccountId?: string | null;
  selectedPageId?: string | null;
  adAccounts?: Array<{ id: string; accountId: string; name: string; currency?: string; accountStatus?: number }>;
  pages?: Array<{ id: string; name: string }>;
  instagramAccounts?: Array<{ id: string; pageId?: string; username?: string }>;
};

type AdCopy = {
  id?: string;
  headline?: string | null;
  primaryText?: string | null;
  description?: string | null;
  cta?: string | null;
  isSelected?: boolean;
};

type CampaignVariant = {
  id: string;
  name: string;
  angle?: string | null;
  headline?: string | null;
  primaryText?: string | null;
  description?: string | null;
  cta?: string | null;
  copies: AdCopy[];
};

type CampaignDraft = AdCampaign & {
  targetUrl?: string | null;
  budget?: { mode?: 'daily' | 'lifetime'; dailyBudget?: number; lifetimeBudget?: number; currency?: string; durationDays?: number };
  generatedByAi?: boolean;
  metadata?: { creativeType?: string; publishToPage?: boolean; assetMediaIds?: string[] };
  variants: CampaignVariant[];
};

type GeoSearchResult = {
  key: string;
  name: string;
  type: string;
  countryCode: string | null;
  countryName: string | null;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
};

type GeoSelection = GeoSearchResult & {
  source: 'meta' | 'map';
  id: string;
  radiusKm?: number;
};

const BOLIVIA_LOCATION: GeoSearchResult = {
  key: 'BO',
  name: 'Bolivia',
  type: 'country',
  countryCode: 'BO',
  countryName: 'Bolivia',
  region: null,
  latitude: null,
  longitude: null,
};

function buildAudience(locations: GeoSelection[]) {
  const countries = new Set<string>();
  const regions: Array<{ key: string }> = [];
  const cities: Array<{ key: string; radius: number; distance_unit: 'kilometer' }> = [];
  const customLocations: Array<{ latitude: number; longitude: number; radius: number; distance_unit: 'kilometer' }> = [];

  for (const location of locations) {
    if (location.source === 'map') {
      if (location.latitude !== null && location.longitude !== null) {
        customLocations.push({ latitude: location.latitude, longitude: location.longitude, radius: location.radiusKm ?? 10, distance_unit: 'kilometer' });
      }
    } else if (location.type.toLowerCase() === 'country') {
      if (location.countryCode) countries.add(location.countryCode);
    } else if (location.type.toLowerCase() === 'city') {
      cities.push({ key: location.key, radius: location.radiusKm ?? 10, distance_unit: 'kilometer' });
    } else {
      regions.push({ key: location.key });
    }
  }

  const geoLocations = {
    ...(countries.size ? { countries: [...countries] } : {}),
    ...(regions.length ? { regions } : {}),
    ...(cities.length ? { cities } : {}),
    ...(customLocations.length ? { custom_locations: customLocations } : {}),
  };
  if (!Object.keys(geoLocations).length) throw new Error('Selecciona al menos una ubicación para segmentar');
  return { geo_locations: geoLocations };
}

export function ReenAdsModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [generated, setGenerated] = useState<CampaignDraft | null>(null);
  const [objective, setObjective] = useState('OUTCOME_TRAFFIC');
  const [adAccountId, setAdAccountId] = useState('');
  const [pageId, setPageId] = useState('');
  const [creativeType, setCreativeType] = useState<'single_image' | 'carousel' | 'video'>('single_image');
  const [dailyBudget, setDailyBudget] = useState('50');
  const [lifetimeBudget, setLifetimeBudget] = useState('350');
  const [budgetMode, setBudgetMode] = useState<'daily' | 'lifetime'>('daily');
  const [durationDays, setDurationDays] = useState('7');
  const [targetUrl, setTargetUrl] = useState('');
  const [publishToPage, setPublishToPage] = useState(false);
  const [placementIds, setPlacementIds] = useState<string[]>(['facebook_feed']);
  const [locationQuery, setLocationQuery] = useState('');
  const [selectedLocations, setSelectedLocations] = useState<GeoSelection[]>([]);
  const [pendingMapPoint, setPendingMapPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [isAddingLocation, setIsAddingLocation] = useState(true);
  const [radiusKm, setRadiusKm] = useState('10');

  const campaigns = useQuery({
    queryKey: ['reenads'],
    queryFn: () => api.get<AdCampaign[]>('/reenads/campaigns'),
    retry: false,
  });
  const metaConnection = useQuery({
    queryKey: ['meta-connection'],
    queryFn: () => api.get<MetaConnection>('/social/meta/connection'),
    retry: false,
  });
  const normalizedLocationQuery = locationQuery.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const isBoliviaQuery = normalizedLocationQuery === 'bolivia';
  const locationSearch = useQuery({
    queryKey: ['reenads-locations', locationQuery],
    queryFn: () => api.get<GeoSearchResult[]>(`/reenads/locations?q=${encodeURIComponent(locationQuery.trim())}`),
    enabled: metaConnection.data?.status === 'connected' && locationQuery.trim().length >= 2 && !isBoliviaQuery,
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    const connection = metaConnection.data;
    if (!connection) return;
    const bolivianAccounts = (connection.adAccounts ?? []).filter((account) => account.currency?.toUpperCase() === 'BOB');
    if (adAccountId && !bolivianAccounts.some((account) => account.accountId === adAccountId)) {
      setAdAccountId('');
    } else if (!adAccountId && bolivianAccounts.length) {
      const selectedAccount = bolivianAccounts.find((account) =>
        account.accountId === connection.selectedAdAccountId || account.id === connection.selectedAdAccountId);
      setAdAccountId(selectedAccount?.accountId ?? bolivianAccounts[0].accountId);
    }
    if (!pageId && connection.pages?.length) {
      setPageId(connection.selectedPageId ?? connection.pages[0].id);
    }
  }, [metaConnection.data, adAccountId, pageId]);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  const bolivianAccounts = (metaConnection.data?.adAccounts ?? []).filter((account) => account.currency?.toUpperCase() === 'BOB');
  const selectedAccount = bolivianAccounts.find((account) => account.accountId === adAccountId);
  const locationResults = isBoliviaQuery ? [BOLIVIA_LOCATION] : (locationSearch.data ?? []);
  const mapLocations = selectedLocations.reduce<Array<{ id: string; latitude: number; longitude: number; radiusKm: number }>>((result, location) => {
    if (location.latitude !== null && location.longitude !== null) {
      result.push({
        id: location.id,
        latitude: location.latitude,
        longitude: location.longitude,
        radiusKm: location.radiusKm ?? 10,
      });
    }
    return result;
  }, []);
  const selectedPage = metaConnection.data?.pages?.find((page) => page.id === pageId);
  const hasInstagram = metaConnection.data?.instagramAccounts?.some((account) => account.pageId === pageId) ?? false;
  const canCreate = metaConnection.data?.status === 'connected' && Boolean(adAccountId && pageId);

  useEffect(() => {
    if (!hasInstagram) setPlacementIds((current) => current.filter((placement) => !placement.startsWith('instagram_')));
  }, [hasInstagram]);

  const generate = useMutation({
    mutationFn: async () => {
      if (!files.length) throw new Error('Selecciona el material creativo');
      if (!adAccountId || !pageId) throw new Error('Selecciona una cuenta publicitaria y una página');
      if (!targetUrl.trim()) throw new Error('Indica la URL de destino del anuncio');
      if (!selectedLocations.length) throw new Error('Selecciona una ubicación o marca un punto en el mapa');
      if (creativeType === 'carousel' && (files.length < 2 || files.length > 10)) throw new Error('La secuencia necesita entre 2 y 10 imágenes');
      if (creativeType !== 'carousel' && files.length !== 1) throw new Error('Selecciona un solo archivo para este formato');
      const uploaded = await Promise.all(files.map((file) =>
        api.upload<{ id: string }>('/media', file, { kind: creativeType === 'video' ? 'video' : 'image' }),
      ));
      return api.post<CampaignDraft>('/reenads/campaigns/generate', {
        prompt,
        imageMediaId: uploaded[0].id,
        assetMediaIds: uploaded.map((media) => media.id),
        creativeType,
        adAccountId,
        pageId,
        objective,
        targetUrl: targetUrl.trim(),
        budgetMode,
        budget: {
          mode: budgetMode,
          dailyBudget: Number(dailyBudget),
          lifetimeBudget: Number(lifetimeBudget),
          durationDays: Number(durationDays),
          currency: 'BOB',
        },
        audience: buildAudience(selectedLocations),
        placements: placementIds,
        publishToPage,
      });
    },
    onSuccess: (result) => {
      setGenerated(result);
      notify(result.generatedByAi ? 'Campaña generada con IA' : 'Campaña preparada; configura una clave de IA para generar copy con IA.', result.generatedByAi ? 'success' : 'info');
      queryClient.invalidateQueries({ queryKey: ['reenads'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const publish = useMutation({
    mutationFn: async (campaign: CampaignDraft) => {
      await api.patch(`/reenads/campaigns/${campaign.id}`, {
        variants: campaign.variants.map((variant) => ({
          id: variant.id,
          copies: variant.copies.map((copy) => ({ id: copy.id, isSelected: Boolean(copy.isSelected) })),
        })),
      });
      return api.post<{ note?: string; pagePublishError?: string }>(`/reenads/campaigns/${campaign.id}/publish`, {
        adAccountId,
        pageId,
        publishToPage,
      });
    },
    onSuccess: (result: any) => {
      notify(result?.note ?? 'Anuncios creados en Meta y dejados pausados para revisión.', result?.pagePublishError ? 'error' : 'success');
      setGenerated(null);
      queryClient.invalidateQueries({ queryKey: ['reenads'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  function handleFiles(fileList: FileList | null) {
    if (!fileList) return;
    const selected = Array.from(fileList);
    setFiles(creativeType === 'carousel' ? selected.slice(0, 10) : selected.slice(0, 1));
  }

  function addMetaLocation(location: GeoSearchResult) {
    if (selectedLocations.length >= 25) {
      notify('Puedes agregar hasta 25 ubicaciones por campaña.', 'error');
      return;
    }
    const selection: GeoSelection = {
      ...location,
      source: 'meta',
      id: `meta:${location.key}`,
      ...(location.type.toLowerCase() === 'city' ? { radiusKm: Math.max(1, Number(radiusKm) || 10) } : {}),
    };
    if (selectedLocations.some((item) => item.id === selection.id)) {
      notify('Esa ubicación ya está agregada.', 'info');
      return;
    }
    setSelectedLocations((current) => current.some((item) => item.id === selection.id) ? current : [...current, selection]);
    setLocationQuery('');
    setPendingMapPoint(null);
    setIsAddingLocation(false);
  }

  function addMapLocation() {
    if (!pendingMapPoint) return;
    if (selectedLocations.length >= 25) {
      notify('Puedes agregar hasta 25 ubicaciones por campaña.', 'error');
      return;
    }
    const point = pendingMapPoint;
    const selection: GeoSelection = {
      key: '',
      name: `Punto ${point.latitude.toFixed(4)}, ${point.longitude.toFixed(4)}`,
      type: 'custom',
      countryCode: null,
      countryName: null,
      region: null,
      latitude: point.latitude,
      longitude: point.longitude,
      source: 'map',
      id: `map:${point.latitude.toFixed(4)}:${point.longitude.toFixed(4)}`,
      radiusKm: Math.max(1, Number(radiusKm) || 10),
    };
    if (selectedLocations.some((item) => item.id === selection.id)) {
      notify('Ese punto ya está agregado.', 'info');
      return;
    }
    setSelectedLocations((current) => [...current, selection]);
    setPendingMapPoint(null);
    setLocationQuery('');
    setIsAddingLocation(false);
  }

  function togglePlacement(placement: string) {
    setPlacementIds((current) => current.includes(placement)
      ? current.filter((item) => item !== placement)
      : [...current, placement]);
  }

  function selectCopy(variantId: string, copyId: string) {
    setGenerated((current) => current ? {
      ...current,
      variants: current.variants.map((variant) => variant.id !== variantId ? variant : {
        ...variant,
        copies: variant.copies.map((copy) => ({ ...copy, isSelected: copy.id === copyId })),
      }),
    } : current);
  }

  function confirmPublish() {
    if (!generated) return;
    if (generated.metadata?.creativeType === 'video') {
      notify('El formato de vídeo está en vista previa solamente por ahora.', 'info');
      return;
    }
    if (publishToPage && !window.confirm(`Se publicará contenido orgánico en “${selectedPage?.name ?? 'la página seleccionada'}” y se crearán los anuncios en estado pausado. ¿Continuar?`)) return;
    publish.mutate(generated);
  }

  return (
    <>
      <PageHeading
        eyebrow="Marketing con IA"
        title="ReenAds"
        description="Configura objetivo, presupuesto y zona; crea anuncios en pausa para revisión antes de activar gasto."
      />

      <MetaConnectionCard />

      <div className="grid-2">
        <Card title="1. Configuración de campaña" subtitle="Selecciona las cuentas conectadas antes de generar">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label" htmlFor="reenads-ad-account">Cuenta publicitaria</label>
              <select id="reenads-ad-account" className="input" value={adAccountId} onChange={(event) => setAdAccountId(event.target.value)} disabled={Boolean(generated) || !bolivianAccounts.length}>
                <option value="">Selecciona una cuenta publicitaria</option>
                {bolivianAccounts.map((account) => (
                  <option key={account.id} value={account.accountId}>{account.name} · {account.accountId} · Bolivianos (BOB)</option>
                ))}
              </select>
              {metaConnection.data?.status === 'connected' && !bolivianAccounts.length ? (
                <Notice>No hay cuentas publicitarias en bolivianos (BOB) conectadas. Conecta una cuenta de Meta cuya moneda sea BOB para crear campañas en Bs.</Notice>
              ) : null}
            </div>
            <div>
              <label className="label" htmlFor="reenads-page">Página que representa el anuncio</label>
              <select id="reenads-page" className="input" value={pageId} onChange={(event) => setPageId(event.target.value)} disabled={Boolean(generated) || !metaConnection.data?.pages?.length}>
                <option value="">Selecciona una página</option>
                {(metaConnection.data?.pages ?? []).map((page) => (
                  <option key={page.id} value={page.id}>{page.name} · ID {page.id}</option>
                ))}
              </select>
              {metaConnection.data?.status === 'connected' && (!metaConnection.data.adAccounts?.length || !metaConnection.data.pages?.length) ? (
                <div style={{ marginTop: 6, color: 'var(--muted)', fontSize: 10 }}>
                  No se encontraron cuentas publicitarias o páginas. Actualiza la conexión de Meta y concede los permisos solicitados.
                </div>
              ) : null}
            </div>
            <div>
              <label className="label" htmlFor="reenads-objective">Objetivo de la campaña</label>
              <select id="reenads-objective" className="input" value={objective} onChange={(event) => setObjective(event.target.value)} disabled={Boolean(generated)}>
                {OBJECTIVES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              {objective === 'OUTCOME_SALES' || objective === 'OUTCOME_LEADS'
                ? <Notice>Para publicar esta campaña, configura y activa el Meta Pixel en la sección inferior.</Notice>
                : null}
            </div>
            <div className="grid-2">
              <div>
                <label className="label" htmlFor="reenads-budget-mode">Tipo de presupuesto</label>
                <select id="reenads-budget-mode" className="input" value={budgetMode} onChange={(event) => setBudgetMode(event.target.value as 'daily' | 'lifetime')} disabled={Boolean(generated)}>
                  <option value="daily">Presupuesto diario</option>
                  <option value="lifetime">Presupuesto total de campaña</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="reenads-budget">{budgetMode === 'daily' ? 'Importe diario' : 'Importe total'} (Bolivianos · Bs)</label>
                <input id="reenads-budget" className="input" type="number" min="1" step="1" value={budgetMode === 'daily' ? dailyBudget : lifetimeBudget} onChange={(event) => budgetMode === 'daily' ? setDailyBudget(event.target.value) : setLifetimeBudget(event.target.value)} disabled={Boolean(generated)} />
              </div>
            </div>
            {budgetMode === 'lifetime' ? (
              <div>
                <label className="label" htmlFor="reenads-duration">Duración de campaña en días</label>
                <input id="reenads-duration" className="input" type="number" min="1" max="90" value={durationDays} onChange={(event) => setDurationDays(event.target.value)} disabled={Boolean(generated)} />
              </div>
            ) : null}
            <div>
              <label className="label" htmlFor="reenads-target-url">URL de destino</label>
              <input id="reenads-target-url" className="input" type="url" value={targetUrl} onChange={(event) => setTargetUrl(event.target.value)} placeholder="https://tu-tienda.com/producto" disabled={Boolean(generated)} />
            </div>
          </div>
        </Card>

        <Card title="2. Ubicaciones geográficas" subtitle="Agrega hasta 25 ubicaciones y define un radio para cada ciudad o punto">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {selectedLocations.length ? (
              <div>
                <div className="label">Ubicaciones agregadas ({selectedLocations.length}/25)</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {selectedLocations.map((location) => (
                    <button
                      key={location.id}
                      className="pill"
                      type="button"
                      disabled={Boolean(generated)}
                      onClick={() => setSelectedLocations((items) => items.filter((item) => item.id !== location.id))}
                      title="Quitar ubicación"
                    >
                      {location.name}{location.type.toLowerCase() === 'country' ? ' · país completo' : location.type.toLowerCase() === 'city' || location.source === 'map' ? ` · radio ${location.radiusKm} km` : ' · región completa'} ×
                    </button>
                  ))}
                </div>
              </div>
            ) : <div style={{ color: 'var(--muted)', fontSize: 10 }}>Aún no hay ubicaciones seleccionadas.</div>}
            {selectedLocations.length > 0 && !isAddingLocation ? (
              <button className="btn btn-ghost" type="button" disabled={Boolean(generated) || selectedLocations.length >= 25} onClick={() => setIsAddingLocation(true)}>
                <Plus size={14} /> Agregar otra ubicación ({selectedLocations.length}/25)
              </button>
            ) : null}
            {isAddingLocation ? (
              <>
                <div>
                  <label className="label" htmlFor="reenads-location-search">Buscar país, departamento, provincia o ciudad</label>
                  <input id="reenads-location-search" className="input" value={locationQuery} onChange={(event) => setLocationQuery(event.target.value)} placeholder="Ej.: Bolivia, Cochabamba, Quillacollo" disabled={Boolean(generated) || !canCreate || selectedLocations.length >= 25} />
                  {locationSearch.isLoading ? <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 6 }}>Buscando ubicaciones de Meta…</div> : null}
                  {locationSearch.isError ? <Notice>No se pudieron consultar ubicaciones. Comprueba la conexión de Meta e inténtalo de nuevo.</Notice> : null}
                  {locationQuery.trim().length >= 2 && locationResults.length ? (
                    <div className="glass-subtle" style={{ maxHeight: 180, overflowY: 'auto', marginTop: 6 }}>
                      {locationResults.map((location) => (
                        <button key={location.key} className="btn btn-ghost" type="button" disabled={Boolean(generated) || selectedLocations.length >= 25} onClick={() => addMetaLocation(location)} style={{ width: '100%', justifyContent: 'flex-start', borderRadius: 0 }}>
                          <Plus size={13} /> {location.name} · {location.type.toLowerCase() === 'country' ? 'País completo' : `${location.type}${location.region ? ` · ${location.region}` : ''}${location.countryName ? ` · ${location.countryName}` : ''}`}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="grid-2">
                  <div>
                    <label className="label" htmlFor="reenads-radius">Radio para la próxima ciudad o punto (km)</label>
                    <input id="reenads-radius" className="input" type="number" min="1" max="100" value={radiusKm} onChange={(event) => setRadiusKm(event.target.value)} disabled={Boolean(generated) || selectedLocations.length >= 25} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'end', color: 'var(--muted)', fontSize: 10, lineHeight: 1.5 }}>
                    El país o departamento usa su límite completo. El radio se guarda por separado para cada ciudad o punto agregado.
                  </div>
                </div>
                {pendingMapPoint ? (
                  <button className="btn btn-ghost" type="button" disabled={Boolean(generated) || selectedLocations.length >= 25} onClick={addMapLocation}>
                    <Plus size={14} /> Agregar punto con radio de {Math.max(1, Number(radiusKm) || 1)} km
                  </button>
                ) : null}
                {selectedLocations.length > 0 ? (
                  <button className="btn btn-ghost" type="button" onClick={() => { setPendingMapPoint(null); setIsAddingLocation(false); }}>Listo</button>
                ) : null}
              </>
            ) : null}
            <div style={{ pointerEvents: generated || !isAddingLocation ? 'none' : 'auto', opacity: generated || !isAddingLocation ? 0.7 : 1 }}>
              <ReenAdsLocationMap
                locations={mapLocations}
                pendingPoint={pendingMapPoint}
                pendingRadiusKm={Math.max(1, Number(radiusKm) || 1)}
                onSelect={setPendingMapPoint}
              />
            </div>
            <div style={{ fontSize: 10, color: 'var(--muted)' }}>
              {isAddingLocation ? 'Haz clic en el mapa para marcar un punto y agrégalo con el radio configurado.' : 'Las ubicaciones con radio agregado se muestran en el mapa. Usa “Agregar otra ubicación” para editar.'}
            </div>
            <div>
              <label className="label">Dónde aparecerá el anuncio</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {PLACEMENTS.map((placement) => {
                  const isInstagram = placement.value.startsWith('instagram_');
                  return (
                    <label key={placement.value} className="check-label" style={{ opacity: isInstagram && !hasInstagram ? 0.55 : 1 }}>
                      <input
                        type="checkbox"
                        disabled={Boolean(generated) || (isInstagram && !hasInstagram)}
                        checked={placementIds.includes(placement.value)}
                        onChange={() => togglePlacement(placement.value)}
                      />
                      {placement.label}
                    </label>
                  );
                })}
              </div>
              {pageId && !hasInstagram ? <div style={{ marginTop: 6, color: 'var(--muted)', fontSize: 10 }}>Instagram está desactivado porque la página seleccionada no tiene una cuenta Business vinculada.</div> : null}
            </div>
          </div>
        </Card>

        <Card title="3. Formato y contenido" subtitle="ReenAds prepara cinco variantes y cinco combinaciones de copy por variante">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label" htmlFor="reenads-format">Tipo de anuncio</label>
              <select
                id="reenads-format"
                className="input"
                value={creativeType}
                disabled={Boolean(generated)}
                onChange={(event) => {
                  const next = event.target.value as 'single_image' | 'carousel' | 'video';
                  setCreativeType(next);
                  setFiles([]);
                }}
              >
                <option value="single_image">Imagen única</option>
                <option value="carousel">Secuencia / carrusel (2 a 10 imágenes)</option>
                <option value="video">Vídeo (solo vista previa por ahora)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="reenads-assets">
                {creativeType === 'video' ? 'Vídeo para previsualizar' : creativeType === 'carousel' ? 'Imágenes de la secuencia' : 'Imagen del anuncio'}
              </label>
              <input
                id="reenads-assets"
                type="file"
                disabled={Boolean(generated)}
                accept={creativeType === 'video' ? 'video/*' : 'image/*'}
                multiple={creativeType === 'carousel'}
                onChange={(event) => handleFiles(event.target.files)}
              />
              {creativeType === 'video' ? <div style={{ marginTop: 5, color: 'var(--muted)', fontSize: 10 }}>La API no crea vídeo; puedes previsualizar un archivo subido, pero aún no se enviará a Meta.</div> : null}
              {previews.length ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  {previews.map((url, index) => creativeType === 'video'
                    ? <video key={url} src={url} controls style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 10 }} />
                    : <img key={url} src={url} alt={`Vista previa ${index + 1}`} style={{ width: creativeType === 'carousel' ? 100 : '100%', maxWidth: creativeType === 'carousel' ? 100 : 420, borderRadius: 10, border: '1px solid var(--border)', objectFit: 'cover' }} />)}
                </div>
              ) : null}
            </div>
            <div>
              <label className="label" htmlFor="reenads-prompt">Prompt / descripción del producto y la oferta</label>
              <textarea
                id="reenads-prompt"
                className="input"
                rows={4}
                value={prompt}
                disabled={Boolean(generated)}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe el producto, público, beneficios y oferta. Ej.: descuento del 30%; antes 170 Bs, hoy 120 Bs."
                style={{ resize: 'vertical' }}
              />
            </div>
            <label className="check-label">
              <input type="checkbox" checked={publishToPage} onChange={(event) => setPublishToPage(event.target.checked)} />
              Publicar también el contenido en la página seleccionada
            </label>
            {publishToPage ? <Notice>Si confirmas al final, la publicación orgánica aparecerá de inmediato en la página; los anuncios se crearán pausados.</Notice> : null}
            <div style={{ fontSize: 10, color: 'var(--muted)' }}>
              Cuenta: {selectedAccount?.name ?? 'sin seleccionar'} · Página: {selectedPage?.name ?? 'sin seleccionar'} · Instagram: {hasInstagram ? 'vinculado' : 'no vinculado'}
            </div>
            <button
              className="btn btn-primary"
              type="button"
              disabled={Boolean(generated) || generate.isPending || !files.length || !prompt.trim() || !canCreate || !selectedLocations.length || !placementIds.length}
              onClick={() => generate.mutate()}
            >
              <Sparkles size={14} /> {generate.isPending ? 'Generando variantes…' : 'Generar contenido'}
            </button>
          </div>
        </Card>

        <Card title="4. Vista previa y copy generado" subtitle="Escoge una de las cinco combinaciones para cada variante">
          {!generated ? (
            <EmptyState title="Sin campaña generada" description="Completa la configuración y genera el contenido para revisar las variantes." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {previews.length ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {previews.map((url, index) => creativeType === 'video'
                    ? <video key={url} src={url} controls style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 10 }} />
                    : <img key={url} src={url} alt={`Material ${index + 1}`} style={{ width: creativeType === 'carousel' ? 90 : '100%', maxWidth: creativeType === 'carousel' ? 90 : 420, borderRadius: 8 }} />)}
                </div>
              ) : null}
              <div className="glass-subtle" style={{ padding: 10, fontSize: 10, color: 'var(--muted)' }}>
                {OBJECTIVES.find((item) => item.value === generated.objective)?.label ?? generated.objective} · {budgetMode === 'daily' ? `Bs ${dailyBudget} / día` : `Bs ${lifetimeBudget} total`} · {selectedPage?.name}
              </div>
              {generated.variants.map((variant, index) => (
                <div key={variant.id} className="glass-subtle" style={{ padding: 10 }}>
                  <strong style={{ fontSize: 11 }}>Variante {index + 1}: {variant.angle ?? variant.name}</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8 }}>
                    {variant.copies.map((copy, copyIndex) => (
                      <label key={copy.id ?? copyIndex} className="glass-subtle" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: 9, cursor: 'pointer', border: copy.isSelected ? '1px solid rgba(59,130,246,.65)' : '1px solid var(--border-soft)' }}>
                        <input
                          type="radio"
                          name={`reenads-copy-${variant.id}`}
                          checked={Boolean(copy.isSelected)}
                          onChange={() => copy.id && selectCopy(variant.id, copy.id)}
                        />
                        <span style={{ fontSize: 10, lineHeight: 1.5 }}>
                          <strong>{copy.headline}</strong>
                          <br />{copy.primaryText}
                          <br /><span style={{ color: 'var(--muted)' }}>{copy.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              {generated.metadata?.creativeType === 'video' ? <Notice>El vídeo se puede revisar aquí, pero la publicación del formato de vídeo aún no está habilitada.</Notice> : null}
              <button className="btn btn-ghost" type="button" onClick={() => setGenerated(null)}>Editar configuración y generar otro borrador</button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={publish.isPending || !canCreate || generated.metadata?.creativeType === 'video'}
                onClick={confirmPublish}
              >
                <Send size={14} /> {publish.isPending ? 'Enviando a Meta…' : generated.metadata?.creativeType === 'video' ? 'Vídeo solo vista previa' : 'Crear anuncios pausados en Meta'}
              </button>
            </div>
          )}
        </Card>
      </div>

      <div style={{ marginTop: 18 }}>
        <Card title="Meta Pixel" subtitle="Código de seguimiento para Meta">
          <PixelForm />
        </Card>
      </div>

      <div style={{ marginTop: 18 }}>
        <Card title="Campañas generadas" subtitle="Historial de anuncios creados">
        {campaigns.isLoading ? <LoadingState /> : campaigns.isError ? (
          <EmptyState
            title="No se pudieron cargar las campañas"
            description="Comprueba tu conexión e inténtalo de nuevo."
            action={<button className="btn btn-sm" type="button" onClick={() => campaigns.refetch()}>Reintentar</button>}
          />
        ) : !campaigns.data?.length ? (
          <EmptyState title="Sin campañas" description="Las campañas generadas aparecerán aquí." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Prompt</th><th>Copy</th><th>Estado</th><th>Fecha</th></tr></thead>
              <tbody>
                {campaigns.data.map((c) => (
                  <tr key={c.id}>
                    <td style={{ fontSize: 11, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.prompt}</td>
                    <td style={{ fontSize: 11, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.primaryText ?? '—'}</td>
                    <td><Pill color={c.status === 'published' ? 'green' : 'orange'}>{c.status}</Pill></td>
                    <td style={{ fontSize: 10, color: 'var(--muted)' }}>{new Date(c.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      </div>
    </>
  );
}

function PixelForm() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [pixel, setPixel] = useState('');
  const status = useQuery({
    queryKey: ['meta-pixel'],
    queryFn: () => api.get<{ pixelCode: string | null }>('/reenads/pixel'),
    retry: false,
  });

  const save = useMutation({
    mutationFn: () => api.put('/reenads/pixel', { pixelCode: pixel }),
    onSuccess: () => { notify('Pixel guardado', 'success'); queryClient.invalidateQueries({ queryKey: ['meta-pixel'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  useEffect(() => { if (status.data?.pixelCode) setPixel(status.data.pixelCode); }, [status.data]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {status.isError ? (
        <Notice>
          No se pudo consultar la configuración del Pixel.{' '}
          <button className="btn btn-sm" type="button" onClick={() => status.refetch()}>Reintentar</button>
        </Notice>
      ) : null}
      <p style={{ fontSize: 11, color: 'var(--muted)', margin: 0 }}>
        Pega aquí el código del Pixel de Meta. Se inyectará en toda la plataforma para que Meta tenga acceso a los eventos de ReenAds y la app.
      </p>
      <textarea
        className="input"
        rows={4}
        value={pixel}
        onChange={(e) => setPixel(e.target.value)}
        placeholder="<script>...fbq('init', 'PIXEL_ID')...</script>"
        style={{ resize: 'vertical', fontFamily: 'monospace', fontSize: 10 }}
      />
      <button className="btn btn-primary" type="button" disabled={save.isPending || !pixel.trim()} onClick={() => save.mutate()}>
        {save.isPending ? 'Guardando…' : 'Guardar Pixel de Meta'}
      </button>
    </div>
  );
}
