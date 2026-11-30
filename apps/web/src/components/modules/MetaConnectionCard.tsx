'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Facebook, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, LoadingState, Notice } from '../ui';

const STATE_KEY = 'reenwhats.meta.oauth.state';
const RETURN_TO_KEY = 'reenwhats.meta.oauth.returnTo';
const CALLBACK_PATH = '/meta/callback';

type MetaConnection = {
  status: string;
  displayName?: string | null;
  hasToken?: boolean;
  pages?: Array<{ id: string; name: string }>;
  adAccounts?: Array<{ id: string; accountId: string; name: string }>;
  instagramAccounts?: Array<{ id: string; username?: string; pageName?: string }>;
  missing?: string[];
};

type ConnectUrlResponse = {
  configured: boolean;
  missing?: string[];
  url: string | null;
};

export function MetaConnectionCard() {
  const { notify } = useToast();
  const connection = useQuery({
    queryKey: ['meta-connection'],
    queryFn: () => api.get<MetaConnection>('/social/meta/connection'),
    retry: false,
  });

  const connect = useMutation({
    mutationFn: async () => {
      const redirectUri = `${window.location.origin}${CALLBACK_PATH}`;
      const query = new URLSearchParams({ redirectUri });
      const response = await api.get<ConnectUrlResponse>(`/social/meta/connect-url?${query}`);
      if (!response.configured || !response.url) {
        throw new Error(`Meta no está configurado. Faltan: ${(response.missing ?? []).join(', ') || 'META_APP_ID'}`);
      }

      const oauthUrl = new URL(response.url);
      const state = oauthUrl.searchParams.get('state');
      if (!state) throw new Error('Meta no generó el estado de autorización requerido.');

      window.sessionStorage.setItem(STATE_KEY, state);
      window.sessionStorage.setItem(RETURN_TO_KEY, window.location.pathname);
      window.location.assign(response.url);
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const data = connection.data;
  const connected = data?.status === 'connected';

  return (
    <Card title="Conectar Facebook e Instagram" subtitle="Autoriza páginas, cuentas publicitarias e Instagram Business">
      {connection.isLoading ? <LoadingState /> : null}
      {connection.isError ? (
        <Notice>No se pudo consultar la conexión de Meta. Comprueba que tu sesión y espacio de trabajo estén activos.</Notice>
      ) : null}
      {data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {connected ? (
            <div className="glass-subtle" style={{ padding: 12, fontSize: 11, lineHeight: 1.7 }}>
              <strong>{data.displayName ?? 'Cuenta de Facebook conectada'}</strong>
              <div>{data.pages?.length ?? 0} páginas · {data.instagramAccounts?.length ?? 0} cuentas de Instagram · {data.adAccounts?.length ?? 0} cuentas publicitarias</div>
              {data.missing?.length ? <div style={{ color: 'var(--muted)' }}>Falta configurar para anuncios: {data.missing.join(', ')}</div> : null}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 11, color: 'var(--muted)', lineHeight: 1.6 }}>
              Facebook solicitará autorización para las páginas y cuentas disponibles para tu usuario. Los permisos avanzados deben estar aprobados por Meta para usarlos fuera de los roles de prueba.
            </p>
          )}
          <button className="btn btn-primary" type="button" disabled={connect.isPending} onClick={() => connect.mutate()}>
            {connected ? <RefreshCw size={14} /> : <Facebook size={14} />}
            {connect.isPending ? 'Abriendo Facebook…' : connected ? 'Actualizar conexión de Meta' : 'Conectar Facebook'}
          </button>
        </div>
      ) : null}
    </Card>
  );
}
