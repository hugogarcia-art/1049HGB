'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [isLocal, setIsLocal] = useState(false);

  useEffect(() => setIsLocal(window.location.hostname === 'localhost'), []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/login', { identifier, password });
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo iniciar sesión');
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
            <h2 className="auth-visual-title">No pierdas ni un solo cliente más</h2>
            <p className="auth-visual-text">
              Cada mensaje de WhatsApp se convierte en una venta recuperada. Captura, clasifica con IA y lanza campañas masivas — todo en un solo lugar.
            </p>
            <div className="auth-visual-points">
              <div><CheckCircle2 size={16} /> Captura automática 24/7</div>
              <div><CheckCircle2 size={16} /> IA que detecta quién quiere comprar</div>
              <div><CheckCircle2 size={16} /> Remarketing masivo por WhatsApp</div>
            </div>
            <div className="auth-mascot" aria-hidden>
              <svg viewBox="0 0 120 120" width="120" height="120">
                <circle cx="60" cy="40" r="22" fill="#93c5fd" />
                <rect x="38" y="62" width="44" height="46" rx="14" fill="#3b82f6" />
                <circle cx="52" cy="36" r="3" fill="#0f172a" />
                <circle cx="68" cy="36" r="3" fill="#0f172a" />
                <path d="M52 46 Q60 52 68 46" stroke="#0f172a" strokeWidth="2" fill="none" strokeLinecap="round" />
                <g className="mascot-arm">
                  <rect x="82" y="68" width="26" height="8" rx="4" fill="#f59e0b" />
                  <circle cx="108" cy="72" r="6" fill="#fcd34d" />
                </g>
              </svg>
              <div className="auth-mascot-bubble">¡Hola! 👋</div>
            </div>
          </div>
        </aside>
        <div className="auth-card glass-strong animate-in">
          <div className="brand-mark" style={{ width: 44, height: 44 }}>
            <Sparkles size={22} />
          </div>
          <div className="eyebrow" style={{ marginTop: 16 }}>ReenWhats</div>
          <h1>Bienvenido de nuevo</h1>
          <p>Ingresa a tu espacio de trabajo para capturar contactos, clasificar clientes y lanzar campañas de remarketing.</p>

          {error ? <div className="notice" style={{ marginBottom: 14 }}>{error}</div> : null}

          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div>
              <label className="label">Correo, usuario o ID</label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
                <input
                  className="input"
                  style={{ paddingLeft: 36 }}
                  type="email"
                  required
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  placeholder="tu@empresa.com, usuario o 150000"
                  autoComplete="username"
                />
              </div>
            </div>
            <div>
              <label className="label">Contraseña</label>
              <div style={{ position: 'relative' }}>
                <LockKeyhole size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
                <input
                  className="input"
                  style={{ paddingLeft: 36, paddingRight: 40 }}
                  type={show ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShow((value) => !value)}
                  style={{ position: 'absolute', right: 8, top: 9, background: 'none', border: 0, color: 'var(--muted)', cursor: 'pointer', padding: 4 }}
                  aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
            <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: 5, padding: '12px 16px' }}>
              {loading ? 'Verificando…' : 'Entrar a la plataforma'} <ArrowRight size={15} />
            </button>
          </form>

          {isLocal ? (
            <div className="glass-subtle" style={{ marginTop: 16, padding: 12, fontSize: 10, lineHeight: 1.7 }}>
              <strong>Entorno local:</strong> espacio de demostración<br />
              <span style={{ color: 'var(--muted)' }}>demo@reenwhats.local · Demo12345!</span>
            </div>
          ) : null}

          <div className="auth-foot">
            ¿Aún no tienes cuenta? <Link href="/registro">Crear espacio de trabajo</Link>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 18, color: 'var(--muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 9 }}>
              <ShieldCheck size={12} /> Multiempresa
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 9 }}>
              <Zap size={12} /> Tiempo real
            </span>
          </div>
        </div>
      </div>
    </main>
  );
}
