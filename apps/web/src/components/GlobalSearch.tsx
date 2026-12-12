'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { api, type Paged } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Card, LoadingState } from './ui';

type Result = { type: string; id: string; title: string; subtitle: string; href: string };

export function GlobalSearch() {
  const router = useRouter();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const contacts = useQuery({ queryKey: ['contacts', 'search'], queryFn: () => api.get<Paged<any>>('/contacts?pageSize=200'), enabled: open });
  const campaigns = useQuery({ queryKey: ['campaigns'], queryFn: () => api.get<any[]>('/campaigns'), enabled: open });
  const segments = useQuery({ queryKey: ['segments'], queryFn: () => api.get<any[]>('/segments'), enabled: open });

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
    else setQuery('');
  }, [open]);

  const results: Result[] = [];
  const q = query.trim().toLowerCase();
  if (q) {
    for (const c of contacts.data?.items ?? []) {
      if ((c.name ?? '').toLowerCase().includes(q) || (c.phoneE164 ?? '').includes(q)) {
        results.push({ type: 'Contacto', id: c.id, title: c.name ?? 'Sin nombre', subtitle: c.phoneE164, href: `/contactos?q=${encodeURIComponent(c.phoneE164)}` });
      }
    }
    for (const c of campaigns.data ?? []) {
      if ((c.name ?? '').toLowerCase().includes(q)) {
        results.push({ type: 'Campaña', id: c.id, title: c.name, subtitle: c.status, href: `/campanas` });
      }
    }
    for (const s of segments.data ?? []) {
      if ((s.name ?? '').toLowerCase().includes(q)) {
        results.push({ type: 'Segmento', id: s.id, title: s.name, subtitle: s.description ?? '', href: `/segmentos` });
      }
    }
  }

  if (!open) return null;

  return (
    <div className="modal-backdrop" onMouseDown={() => setOpen(false)}>
      <div className="card animate-in" style={{ width: 'min(560px, 100%)', maxHeight: '80vh', overflowY: 'auto' }} onMouseDown={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Search size={16} style={{ color: 'var(--muted)' }} />
          <input
            ref={inputRef}
            className="input"
            placeholder="Buscar contactos, campañas, segmentos… (Esc para cerrar)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ border: 'none', background: 'transparent', padding: 0 }}
          />
          <button className="btn btn-sm" type="button" onClick={() => setOpen(false)}><X size={14} /></button>
        </div>
        {contacts.isLoading || campaigns.isLoading || segments.isLoading ? (
          <LoadingState label="Buscando…" />
        ) : results.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {results.slice(0, 20).map((r) => (
              <button
                key={`${r.type}-${r.id}`}
                type="button"
                className="glass-subtle"
                style={{ padding: 10, textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-soft)', background: 'var(--glass)', color: 'var(--text)' }}
                onClick={() => { setOpen(false); router.push(r.href); }}
              >
                <div style={{ fontSize: 9, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{r.type}</div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{r.title}</div>
                <div style={{ fontSize: 10, color: 'var(--muted)' }}>{r.subtitle}</div>
              </button>
            ))}
          </div>
        ) : query.trim() ? (
          <div style={{ fontSize: 12, color: 'var(--muted)', padding: 12 }}>Sin resultados para "{query}".</div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--muted)', padding: 12 }}>Escribe para buscar contactos, campañas y segmentos.</div>
        )}
      </div>
    </div>
  );
}
