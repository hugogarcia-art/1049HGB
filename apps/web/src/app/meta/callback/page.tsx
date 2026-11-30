'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { LoadingState, Notice } from '@/components/ui';

const STATE_KEY = 'reenwhats.meta.oauth.state';
const RETURN_TO_KEY = 'reenwhats.meta.oauth.returnTo';
const CALLBACK_PATH = '/meta/callback';

function getReturnPath() {
  const stored = window.sessionStorage.getItem(RETURN_TO_KEY);
  return stored === '/reenads' || stored === '/reenmanager' ? stored : '/reenmanager';
}

function clearOAuthState() {
  window.sessionStorage.removeItem(STATE_KEY);
  window.sessionStorage.removeItem(RETURN_TO_KEY);
  window.history.replaceState(null, '', CALLBACK_PATH);
}

export default function MetaCallbackPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const processed = useRef(false);
  const [message, setMessage] = useState('Verificando autorización de Facebook…');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (processed.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const returnedState = params.get('state');
    const oauthError = params.get('error_description') ?? params.get('error');
    const returnPath = getReturnPath();

    if (!code && !oauthError) {
      processed.current = true;
      setFailed(true);
      setMessage('No se recibió el código de autorización de Facebook.');
      return;
    }

    processed.current = true;
    if (oauthError) {
      clearOAuthState();
      setFailed(true);
      setMessage(`Facebook no completó la autorización: ${oauthError}`);
      return;
    }

    const expectedState = window.sessionStorage.getItem(STATE_KEY);
    if (!expectedState || returnedState !== expectedState) {
      clearOAuthState();
      setFailed(true);
      setMessage('La autorización no coincide con esta sesión. Vuelve a iniciar la conexión desde ReenAds o ReenManager.');
      return;
    }

    clearOAuthState();
    setMessage('Conectando páginas, Instagram y cuenta publicitaria…');
    const redirectUri = `${window.location.origin}${CALLBACK_PATH}`;
    api.post('/social/meta/exchange', { code, redirectUri })
      .then(async () => {
        await queryClient.invalidateQueries({ queryKey: ['meta-connection'] });
        notify('Facebook se conectó con ReenWhats.', 'success');
        router.replace(returnPath);
      })
      .catch((error: Error) => {
        setFailed(true);
        setMessage(error.message || 'No se pudo completar la conexión con Facebook.');
      });
  }, [notify, queryClient, router]);

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div style={{ width: 'min(100%, 520px)' }}>
        {failed ? <Notice>{message}</Notice> : <LoadingState label={message} />}
        {failed ? (
          <button className="btn" type="button" style={{ marginTop: 14 }} onClick={() => router.replace(getReturnPath())}>
            Volver a ReenWhats
          </button>
        ) : null}
      </div>
    </main>
  );
}
