'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LogOut,
  Menu,
  Moon,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { api, type AuthUser } from '@/lib/api';
import { useTheme, useToast } from './Providers';
import { useI18n, normalizeLang } from '@/lib/i18n';
import { initials } from '@/lib/format';
import { SECTIONS } from '@/lib/sections';
import { DashboardModule } from './modules/Dashboard';
import { ContactsModule } from './modules/Contacts';
import { CrmModule } from './modules/Crm';
import { CampaignsModule } from './modules/Campaigns';
import { RemarketingModule } from './modules/Remarketing';
import { AutomationsModule } from './modules/Automations';
import { SegmentsModule } from './modules/Segments';
import { AnalyticsModule } from './modules/Analytics';
import { MediaModule, WhatsappModule, TeamModule, SettingsModule, BillingModule, AiAgentModule, ProductsModule } from './modules/Operations';
import { ProfileModule } from './modules/Profile';
import { ReenAdsModule } from './modules/ReenAds';
import { ReenManagerModule } from './modules/ReenManager';
import { AdminModule } from './modules/Admin';
import { LoadingState } from './ui';
import { GlobalSearch } from './GlobalSearch';

export { type Section } from '@/lib/sections';

export function AppShell({ section, initialSearch = '', initialSegment = '' }: { section: string; initialSearch?: string; initialSegment?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { theme, toggle } = useTheme();
  const { notify } = useToast();
  const { t, lang, setLang } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');

  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<AuthUser>('/auth/me'),
    retry: false,
  });

  useEffect(() => {
    if (me.isError) router.replace('/login');
  }, [me.isError, router]);

  useEffect(() => {
    const next = normalizeLang((me.data as any)?.preferredLanguage || window.localStorage.getItem('sr-lang') || 'es');
    setLang(next);
  }, [me.data, setLang]);

  useEffect(() => setMenuOpen(false), [section]);

  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch {
      // La sesión se limpia localmente aunque la petición falle.
    }
    queryClient.clear();
    router.replace('/login');
  }

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const value = search.trim();
    router.push(value ? `/contactos?q=${encodeURIComponent(value)}` : '/contactos');
  }

  const current = SECTIONS.find((item) => item.slug === section) ?? SECTIONS[0];

  function renderModule() {
    switch (section) {
      case 'dashboard':
        return <DashboardModule />;
      case 'perfil':
        return <ProfileModule />;
      case 'contactos':
        return <ContactsModule initialSearch={initialSearch} />;
      case 'crm':
        return <CrmModule />;
      case 'campanas':
        return <CampaignsModule initialSegment={initialSegment} />;
      case 'remarketing':
        return <RemarketingModule />;
      case 'automatizaciones':
        return <AutomationsModule />;
      case 'segmentos':
        return <SegmentsModule />;
      case 'analitica':
        return <AnalyticsModule />;
      case 'archivos':
        return <MediaModule />;
      case 'whatsapp':
        return <WhatsappModule />;
      case 'agente-ia':
        return <AiAgentModule />;
      case 'productos':
        return <ProductsModule />;
      case 'equipo':
        return <TeamModule />;
      case 'configuracion':
        return <SettingsModule />;
      case 'facturacion':
        return <BillingModule />;
      case 'reenads':
        return <ReenAdsModule />;
      case 'reenmanager':
        return <ReenManagerModule />;
      case 'administracion':
        return <AdminModule />;
      default:
        return null;
    }
  }

  if (me.isLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <LoadingState label={t("common.verifyingSession")} />
      </div>
    );
  }
  if (!me.data) return null;

  const user = me.data;
  const visibleSections = user.isSuperAdmin ? SECTIONS : SECTIONS.filter((item) => item.slug !== 'administracion');
  const groups = Array.from(new Set(visibleSections.map((item) => item.group)));

  return (
    <div className="app-shell">
      {menuOpen ? <div className="mobile-nav-overlay" onClick={() => setMenuOpen(false)} /> : null}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><Sparkles size={19} /></span>
          <div>
            <div className="brand-name">ReenWhats</div>
            <div className="brand-sub">Intelligence Suite</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label={t('common.mainNav')}>
          {groups.map((group) => (
            <div key={group}>
              <div className="sidebar-section">{t(`nav.group.${group}`, group)}</div>
              {visibleSections.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = item.slug === section;
                return (
                  <a
                    key={item.slug}
                    href={`/${item.slug}`}
                    className={`nav-item ${active ? 'active' : ''}`}
                    onClick={(event) => {
                      event.preventDefault();
                      setMenuOpen(false);
                      router.push(`/${item.slug}`);
                    }}
                  >
                    <Icon size={16} />
                    <span>{t(`nav.${item.slug}.label`, item.label)}</span>
                  </a>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="glass-subtle" style={{ padding: 10, display: 'flex', gap: 9, alignItems: 'center' }}>
            <span className="avatar">{initials(user.fullName, 'U')}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.fullName}</div>
              <div style={{ fontSize: 9, color: 'var(--muted)', textTransform: 'capitalize' }}>{user.role}</div>
            </div>
            <button type="button" className="btn btn-sm" onClick={logout} title="Cerrar sesión" aria-label={t('common.logout')}>
              <LogOut size={13} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <button
            className="btn btn-sm mobile-only"
            type="button"
            onClick={() => setMenuOpen((value) => !value)}
            aria-label="Abrir menú"
          >
            {menuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="eyebrow">{current.group}</div>
            <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(`nav.${current.slug}.label`, current.label)}</div>
          </div>
          <form className="search-box desktop-only" onSubmit={submitSearch}>
            <Search size={14} />
            <input
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar contacto por nombre o WhatsApp…"
              aria-label="Buscar contactos"
            />
          </form>
          <span className="badge badge-violet desktop-only">{user.tenant?.name ?? 'Plataforma'}</span>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => {
              toggle();
              notify(`Tema ${theme === 'dark' ? 'claro' : 'oscuro'} activado`);
            }}
            aria-label="Cambiar tema"
            title={t('common.changeTheme')}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <span className="avatar desktop-only">{initials(user.fullName, 'U')}</span>
        </header>
        <div className="page-content">{renderModule()}</div>
      </div>
      <GlobalSearch />
    </div>
  );
}
