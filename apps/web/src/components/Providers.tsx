'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { I18nProvider } from '@/lib/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CheckCircle2, X, XCircle } from 'lucide-react';

type Theme = 'dark' | 'light';
type Toast = { id: number; message: string; kind: 'success' | 'error' | 'info' };

const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: 'dark', toggle: () => undefined });
const ToastContext = createContext<{ notify: (message: string, kind?: Toast['kind']) => void }>({ notify: () => undefined });

export function useTheme() {
  return useContext(ThemeContext);
}

export function useToast() {
  return useContext(ToastContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );
  const [theme, setTheme] = useState<Theme>('dark');
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const stored = window.localStorage.getItem('sr-theme');
    const initial: Theme = stored === 'light' || stored === 'dark' ? stored : 'dark';
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
  }, []);

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      window.localStorage.setItem('sr-theme', next);
      return next;
    });
  }, []);

  const notify = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, message, kind }]);
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 4800);
  }, []);

  const themeValue = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  const toastValue = useMemo(() => ({ notify }), [notify]);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider value={themeValue}>
        <ToastContext.Provider value={toastValue}>
          <I18nProvider>
          {children}
          <div className="toast-stack">
            {toasts.map((toast) => (
              <div key={toast.id} className={`toast ${toast.kind === 'error' ? 'error' : toast.kind === 'success' ? 'success' : ''}`}>
                <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start' }}>
                  {toast.kind === 'success' ? (
                    <CheckCircle2 size={15} color="#22c55e" style={{ flexShrink: 0 }} />
                  ) : toast.kind === 'error' ? (
                    <XCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
                  ) : null}
                  <span style={{ flex: 1, lineHeight: 1.5 }}>{toast.message}</span>
                  <button
                    type="button"
                    onClick={() => setToasts((list) => list.filter((item) => item.id !== toast.id))}
                    style={{ background: 'none', border: 0, color: 'var(--muted)', cursor: 'pointer', padding: 0 }}
                    aria-label="Cerrar notificación"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          </I18nProvider>
        </ToastContext.Provider>
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}
