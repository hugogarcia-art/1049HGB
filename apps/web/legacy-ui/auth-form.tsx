'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Loader2, LockKeyhole, Mail, Building2, User } from 'lucide-react';
import { clientApi, errorMessage } from '@/lib/api';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    email: '',
    password: '',
    fullName: '',
    companyName: '',
    slug: '',
  });

  const isRegister = mode === 'register';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = isRegister
        ? form
        : { email: form.email, password: form.password };
      await clientApi(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(payload) });
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function field(name: keyof typeof form, label: string, type = 'text', icon?: React.ReactNode) {
    return (
      <div>
        <label className="label">{label}</label>
        <div className="relative">
          {icon ? <span className="text-muted absolute top-1/2 left-3 -translate-y-1/2">{icon}</span> : null}
          <input
            className={`input ${icon ? 'pl-9' : ''}`}
            type={type}
            value={form[name]}
            onChange={(e) => setForm({ ...form, [name]: e.target.value })}
            required
            autoComplete={name === 'password' ? 'current-password' : undefined}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="glass-strong animate-in w-full max-w-md overflow-hidden">
        <div className="border-b border-[var(--border)] p-6 md:p-8">
          <p className="eyebrow">SMART REMARKETING</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight">
            {isRegister ? 'Crea tu espacio de trabajo' : 'Bienvenido de nuevo'}
          </h1>
          <p className="text-muted mt-2 text-xs">
            {isRegister
              ? 'Configura tu empresa en menos de un minuto. Sin datos ficticios.'
              : 'Ingresa a tu panel de captación y remarketing.'}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4 p-6 md:p-8">
          {isRegister ? (
            <>
              {field('companyName', 'Empresa', 'text', <Building2 size={14} />)}
              {field('slug', 'Identificador (slug)', 'text')}
              {field('fullName', 'Nombre completo', 'text', <User size={14} />)}
            </>
          ) : null}
          {field('email', 'Correo electrónico', 'email', <Mail size={14} />)}
          {field('password', 'Contraseña', 'password', <LockKeyhole size={14} />)}

          {error ? (
            <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
              {error}
            </div>
          ) : null}

          <button className="btn btn-primary w-full" disabled={loading}>
            {loading ? <Loader2 size={15} className="animate-spin" /> : null}
            {isRegister ? 'Crear cuenta' : 'Ingresar'}
            {!loading ? <ArrowRight size={15} /> : null}
          </button>

          <p className="text-muted text-center text-[11px]">
            {isRegister ? '¿Ya tienes cuenta?' : '¿Aún no tienes cuenta?'}{' '}
            <Link className="text-blue-400 hover:underline" href={isRegister ? '/login' : '/register'}>
              {isRegister ? 'Inicia sesión' : 'Regístrate'}
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
