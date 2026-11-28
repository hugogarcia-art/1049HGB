'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Megaphone,
  MessageCircle,
  CreditCard,
  Settings2,
  LogOut,
  Menu,
  X,
  Sparkles,
} from 'lucide-react';
import { ApiError, clientApi } from '@/lib/api';
import { ThemeToggle } from './theme-toggle';

const NAV = [
  { href: '/dashboard', label: 'Panel', icon: LayoutDashboard },
  { href: '/contacts', label: 'Contactos', icon: Users },
  { href: '/campaigns', label: 'Campañas', icon: Megaphone },
  { href: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { href: '/billing', label: 'Plan y facturación', icon: CreditCard },
  { href: '/settings', label: 'Configuración', icon: Settings2 },
];

interface Me {
  email: string;
  fullName: string;
  role: string;
  tenant?: { name: string } | null;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    clientApi<Me>('/auth/me')
      .then((data) => alive && setMe(data))
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) {
          router.replace('/login');
        }
      });
    return () => {
      alive = false;
    };
  }, [router]);

  async function logout() {
    await clientApi('/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  const sidebar = (
    <div className="flex h-full flex-col p-4">
      <Link href="/dashboard" className="mb-7 flex items-center gap-3 px-2" onClick={() => setOpen(false)}>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 shadow-lg shadow-blue-500/25">
          <Sparkles size={19} className="text-white" />
        </span>
        <span>
          <span className="block text-[13px] font-extrabold tracking-tight">SMART</span>
          <span className="gradient-text block text-[13px] font-extrabold tracking-tight">REMARKETING</span>
        </span>
      </Link>

      <nav className="flex-1 space-y-1">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={`nav-item ${active ? 'active' : ''}`}
            >
              <Icon size={16} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-4 border-t border-[var(--border)] pt-4">
        <div className="glass-subtle mb-3 p-3">
          <p className="eyebrow">Espacio de trabajo</p>
          <p className="mt-1 truncate text-xs font-semibold">{me?.tenant?.name ?? 'Cargando…'}</p>
          <p className="text-muted mt-1 truncate text-[10px]">{me?.fullName ?? me?.email ?? ''}</p>
        </div>
        <button className="btn w-full" onClick={logout}>
          <LogOut size={14} /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="desktop-only fixed inset-y-0 left-0 z-40 w-[248px] border-r border-[var(--border)] bg-[var(--glass)] backdrop-blur-2xl">
        {sidebar}
      </aside>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="glass-strong absolute inset-y-0 left-0 w-[260px]">
            {sidebar}
            <button className="btn btn-sm absolute top-4 right-4" onClick={() => setOpen(false)} aria-label="Cerrar menú">
              <X size={15} />
            </button>
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/70 px-4 backdrop-blur-xl md:px-7">
          <button className="btn btn-sm lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menú">
            <Menu size={16} />
          </button>
          <div className="hidden md:block">
            <p className="eyebrow">Workspace</p>
            <p className="text-xs font-semibold">{me?.tenant?.name ?? 'SMART REMARKETING'}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="badge badge-blue hidden sm:inline-flex">{me?.role ?? '—'}</span>
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] p-4 md:p-7">{children}</main>
      </div>
    </div>
  );
}
