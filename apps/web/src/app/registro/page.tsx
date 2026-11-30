'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2, CheckCircle2, Mail, Sparkles, UserRound } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ companyName: '', fullName: '', email: '', username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const slug = form.companyName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  function set(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (slug.length < 2) {
      setError('El nombre de la empresa debe permitir un identificador válido');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/register', { ...form, slug });
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo crear el espacio de trabajo');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <aside className="auth-visual">
          <div className="auth-visual-content">
            <div className="auth-visual-badge"><Sparkles size={14} /> ReenWhats</div>
            <h2 className="auth-visual-title">Empieza a recuperar clientes hoy</h2>
            <p className="auth-visual-text">
              Registra tu empresa en menos de un minuto y conecta tu WhatsApp Business para capturar, clasificar y vender más.
            </p>
            <div className="auth-visual-points">
              <div><CheckCircle2 size={16} /> 14 días gratis, sin tarjeta</div>
              <div><CheckCircle2 size={16} /> 1 Agente de IA incluido</div>
              <div><CheckCircle2 size={16} /> Exporta hasta 500 contactos</div>
            </div>
            <div className="auth-mascot" aria-hidden>
              <svg viewBox="0 0 120 120" width="120" height="120">
                <circle cx="60" cy="40" r="22" fill="#fcd34d" />
                <rect x="38" y="62" width="44" height="46" rx="14" fill="#f59e0b" />
                <circle cx="52" cy="36" r="3" fill="#0f172a" />
                <circle cx="68" cy="36" r="3" fill="#0f172a" />
                <path d="M52 46 Q60 52 68 46" stroke="#0f172a" strokeWidth="2" fill="none" strokeLinecap="round" />
                <g className="mascot-arm">
                  <rect x="82" y="68" width="26" height="8" rx="4" fill="#3b82f6" />
                  <circle cx="108" cy="72" r="6" fill="#93c5fd" />
                </g>
              </svg>
              <div className="auth-mascot-bubble">¡Bienvenido! 🚀</div>
            </div>
          </div>
        </aside>
        <div className="auth-card glass-strong animate-in" style={{ width: 'min(500px, 100%)' }}>
          <div className="brand-mark" style={{ width: 44, height: 44 }}>
            <Sparkles size={22} />
          </div>
          <div className="eyebrow" style={{ marginTop: 16 }}>Comienza gratis</div>
          <h1>Crea tu espacio de trabajo</h1>
          <p>Registra tu empresa, conecta tu WhatsApp Business y empieza a recuperar clientes hoy mismo.</p>

          {error ? <div className="notice" style={{ marginBottom: 14 }}>{error}</div> : null}

          <form onSubmit={submit} style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="label">Nombre de la empresa</label>
            <div style={{ position: 'relative' }}>
              <Building2 size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
              <input className="input" style={{ paddingLeft: 36 }} required minLength={2} value={form.companyName} onChange={(e) => set('companyName', e.target.value)} placeholder="Mi negocio" />
            </div>
            <div className="field-help">Identificador: {slug || '—'}</div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="label">Tu nombre completo</label>
            <div style={{ position: 'relative' }}>
              <UserRound size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
              <input className="input" style={{ paddingLeft: 36 }} required minLength={2} value={form.fullName} onChange={(e) => set('fullName', e.target.value)} placeholder="Nombre y apellido" />
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="label">Nombre de usuario (opcional)</label>
            <input className="input" value={form.username} onChange={(e) => set('username', e.target.value)} placeholder="mi_usuario" />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="label">Correo electrónico</label>
            <div style={{ position: 'relative' }}>
              <Mail size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
              <input className="input" style={{ paddingLeft: 36 }} type="email" required value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="tu@empresa.com" />
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="label">Contraseña</label>
            <div style={{ position: 'relative' }}>
              <input className="input" type={showPassword ? 'text' : 'password'} required minLength={8} value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="Mínimo 8 caracteres" style={{ paddingRight: 40 }} />
              <button type="button" onClick={() => setShowPassword((v) => !v)} style={{ position: 'absolute', right: 8, top: 9, background: 'none', border: 0, color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
                {showPassword ? 'Ocultar' : 'Ver'}
              </button>
            </div>
          </div>
          <button className="btn btn-primary" type="submit" disabled={loading} style={{ gridColumn: '1 / -1', padding: '12px 16px', marginTop: 4 }}>
            {loading ? 'Creando espacio…' : 'Crear cuenta'} <ArrowRight size={15} />
          </button>
        </form>
        <div className="auth-foot">¿Ya tienes cuenta? <Link href="/login">Iniciar sesión</Link></div>
      </div>
      </div>
    </main>
  );
}
