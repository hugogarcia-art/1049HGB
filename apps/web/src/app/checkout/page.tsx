'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { api } from '@/lib/api';

function CheckoutForm() {
  const params = useSearchParams();
  const plan = params.get('plan') ?? 'business';
  const [form, setForm] = useState({ email: '', password: '', fullName: '' });
  const [card, setCard] = useState({ number: '', name: '', expiry: '', cvv: '' });
  const [provider, setProvider] = useState('manual');
  const [intentId, setIntentId] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [sandboxCode, setSandboxCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verified, setVerified] = useState(false);

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result: any = await api.post('/billing/checkout/start', { ...form, planKey: plan, provider });
      setIntentId(result.intentId);
      setSandboxCode(result.sandboxCode ?? null);
      setCheckoutUrl(result.checkoutUrl ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar el checkout');
    } finally {
      setLoading(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!intentId) return;
    setError('');
    setLoading(true);
    try {
      await api.post('/billing/checkout/verify', { intentId, code });
      setVerified(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código inválido');
    } finally {
      setLoading(false);
    }
  }

  if (verified) {
    return (
      <main className="auth-page">
        <div className="auth-card glass-strong animate-in" style={{ textAlign: 'center' }}>
          <CheckCircle2 size={48} style={{ color: '#22c55e', margin: '0 auto 12px' }} />
          <h1>¡Plan activado!</h1>
          <p>Tu pago fue verificado y tu suscripción está activa. Inicia sesión para continuar.</p>
          <Link href="/login" className="btn btn-primary" style={{ marginTop: 16 }}>Ir a iniciar sesión</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <div className="auth-card glass-strong animate-in" style={{ width: 'min(480px, 100%)' }}>
        <div className="eyebrow" style={{ marginTop: 16 }}>Checkout sandbox</div>
        <h1>Activar plan {plan}</h1>
        <p>Crea tu cuenta o inicia sesión. Te enviaremos un código de verificación al correo.</p>

        {error ? <div className="notice" style={{ marginBottom: 14 }}>{error}</div> : null}
        {sandboxCode ? <div className="notice" style={{ marginBottom: 14 }}>Sandbox: código de verificación = <strong>{sandboxCode}</strong></div> : null}
        {intentId && (sandboxCode ? null : null)}

        {!intentId ? (
          <form onSubmit={start} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label">Nombre completo</label>
              <div style={{ position: 'relative' }}>
                <UserRound size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
                <input className="input" style={{ paddingLeft: 36 }} required minLength={2} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Tu nombre" />
              </div>
            </div>
            <div>
              <label className="label">Correo electrónico</label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
                <input className="input" style={{ paddingLeft: 36 }} type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="tu@empresa.com" />
              </div>
            </div>
            <div>
              <label className="label">Contraseña</label>
              <div style={{ position: 'relative' }}>
                <LockKeyhole size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
                <input className="input" style={{ paddingLeft: 36 }} type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Mínimo 8 caracteres" />
              </div>
            </div>

            <div>
              <label className="label">Proveedor de pago</label>
              <select className="select" value={provider} onChange={(e) => setProvider(e.target.value)}>
                <option value="manual">Manual (sandbox)</option>
                <option value="qr_simple">QR Simple</option>
                <option value="paypal">PayPal</option>
                <option value="binance">Binance Pay</option>
                <option value="oxxo">OXXO</option>
                <option value="mercadopago">MercadoPago</option>
                <option value="card">Tarjeta (pasarela)</option>
              </select>
            </div>

            <div className="glass-subtle" style={{ padding: 12, marginTop: 4 }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>Datos de tarjeta (sandbox)</div>
              <div style={{ display: 'grid', gap: 8 }}>
                <input className="input" placeholder="Número de tarjeta" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} />
                <input className="input" placeholder="Nombre en la tarjeta" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input className="input" placeholder="MM/AA" value={card.expiry} onChange={(e) => setCard({ ...card, expiry: e.target.value })} />
                  <input className="input" placeholder="CVV" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value })} />
                </div>
              </div>
              <div className="field-help" style={{ marginTop: 6 }}>En producción se redirige a la pasarela de pago segura (PCI-DSS). Aquí es solo demostración.</div>
            </div>

            <button className="btn btn-primary" type="submit" disabled={loading} style={{ padding: '12px 16px' }}>
              {loading ? 'Enviando código…' : 'Enviar código de verificación'} <ArrowRight size={15} />
            </button>
          </form>
        ) : (
          <>
            {checkoutUrl ? (
              <div className="glass-subtle" style={{ padding: 12, marginBottom: 12, fontSize: 11 }}>
                Proveedor: <strong>{provider}</strong><br />
                <a href={checkoutUrl} target="_blank" rel="noreferrer" className="btn btn-sm" style={{ marginTop: 8 }}>
                  Ir a pagar en la pasarela
                </a>
              </div>
            ) : null}
            <form onSubmit={verify} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label">Código de verificación</label>
              <input className="input" required minLength={6} maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
            </div>
            <button className="btn btn-primary" type="submit" disabled={loading} style={{ padding: '12px 16px' }}>
              {loading ? 'Verificando…' : 'Verificar y activar plan'} <ArrowRight size={15} />
            </button>
          </form>
          </>
        )}

        <div className="auth-foot" style={{ marginTop: 16 }}>
          ¿Ya tienes cuenta? <Link href="/login">Iniciar sesión</Link>
        </div>
      </div>
    </main>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<main className="auth-page"><div className="auth-card glass-strong animate-in"><p>Cargando…</p></div></main>}>
      <CheckoutForm />
    </Suspense>
  );
}
