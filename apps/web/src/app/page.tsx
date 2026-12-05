'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';

const benefits = [
  { icon: MessageCircle, title: 'Cada conversación, en contexto', text: 'Los mensajes entrantes ayudan a completar el historial del contacto para que tu equipo dé seguimiento con contexto.' },
  { icon: Zap, title: 'Prioriza el seguimiento', text: 'Clasifica contactos como calientes, fríos o compradores y organiza las próximas acciones comerciales.' },
  { icon: Users, title: 'Todo el historial en un clic', text: 'Fichas detalladas, notas, etapas y conversaciones. Cierra ventas más rápido con contexto real.' },
  { icon: TrendingUp, title: 'Prepara campañas segmentadas', text: 'Organiza audiencias y plantillas aprobadas, y revisa los destinatarios antes de una campaña.' },
  { icon: BarChart3, title: 'Consulta tus métricas', text: 'Revisa la actividad disponible de mensajes, anuncios y ventas que hayas registrado.' },
  { icon: ShieldCheck, title: 'Acceso organizado', text: 'Gestiona espacios de trabajo y roles, y consulta el registro de actividad de tu equipo.' },
];

const steps = [
  { n: '01', title: 'Conecta WhatsApp', text: 'Vincula tu número de WhatsApp Business para recibir conversaciones.' },
  { n: '02', title: 'Organiza contactos', text: 'Consulta los datos y el historial de los clientes que escriben.' },
  { n: '03', title: 'Prepara audiencias', text: 'Crea segmentos y revisa la elegibilidad de tus contactos.' },
  { n: '04', title: 'Revisa métricas', text: 'Consulta los datos disponibles de tus conversaciones e integraciones.' },
];

const trustPoints = [
  { title: 'Métricas con contexto', text: 'La información visible depende de los mensajes, ventas e integraciones que registres o conectes.' },
  { title: 'Audiencias revisables', text: 'Consulta las condiciones y contactos elegibles de un segmento antes de preparar una campaña.' },
  { title: 'Anuncios bajo tu control', text: 'Los anuncios creados con ReenAds quedan pausados para que los revises antes de activarlos en Meta.' },
];

function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setVisible(true); },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, visible };
}

export default function LandingPage() {
  const hero = useReveal();
  const benefitsSection = useReveal();
  const stepsSection = useReveal();
  const featuresSection = useReveal();
  const trustSection = useReveal();
  const pricingSection = useReveal();
  const cta = useReveal();

  return (
    <main className="landing">
      <div className="landing-bg" aria-hidden />

      <header className="landing-nav">
        <div className="landing-brand">
          <span className="brand-mark"><Sparkles size={18} /></span>
          <span className="brand-name">ReenWhats</span>
        </div>
        <div className="landing-nav-actions">
          <Link href="/login" className="btn btn-sm">Iniciar sesión</Link>
          <Link href="/registro" className="btn btn-primary btn-sm">Crear cuenta gratis</Link>
        </div>
      </header>

      {/* Hero */}
      <section ref={hero.ref} className={`landing-hero ${hero.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ color: '#93c5fd' }}>Integración para WhatsApp Business</div>
        <h1 className="landing-title">
          Deja de perder clientes <br />
          <span className="gradient-text">por falta de seguimiento</span>
        </h1>
        <p className="landing-subtitle">
          ReenWhats organiza contactos y conversaciones entrantes, facilita el seguimiento comercial y ayuda a preparar audiencias y campañas. El envío masivo automatizado por WhatsApp aún no está disponible.
        </p>
        <div className="landing-cta">
          <Link href="/registro" className="btn btn-primary" style={{ padding: '14px 26px', fontSize: 14 }}>
            Empezar ahora <ArrowRight size={17} />
          </Link>
          <Link href="/login" className="btn" style={{ padding: '14px 26px', fontSize: 14 }}>
            Ya tengo cuenta
          </Link>
        </div>
        <div className="landing-stats">
          <div><strong>WhatsApp</strong><span>Cloud API</span></div>
          <div><strong>CRM</strong><span>seguimiento comercial</span></div>
          <div><strong>Audiencias</strong><span>segmentos revisables</span></div>
          <div><strong>Meta</strong><span>cuentas conectadas</span></div>
        </div>
      </section>

      {/* Beneficios */}
      <section ref={benefitsSection.ref} className={`landing-benefits ${benefitsSection.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ textAlign: 'center' }}>Beneficios</div>
        <h2 className="landing-section-title">Todo lo que tu negocio necesita para no perder clientes</h2>
        <div className="landing-grid">
          {benefits.map((benefit, index) => {
            const Icon = benefit.icon;
            return (
              <div key={benefit.title} className="landing-card" style={{ animationDelay: `${Math.min(index, 4) * 40}ms` }}>
                <span className="landing-card-icon"><Icon size={22} /></span>
                <h3>{benefit.title}</h3>
                <p>{benefit.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Cómo funciona */}
      <section ref={stepsSection.ref} className={`landing-steps ${stepsSection.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ textAlign: 'center' }}>Cómo funciona</div>
        <h2 className="landing-section-title">En 4 pasos, organiza tus conversaciones</h2>
        <div className="landing-steps-grid">
          {steps.map((step, index) => (
            <div key={step.n} className="landing-step" style={{ animationDelay: `${Math.min(index, 3) * 45}ms` }}>
              <div className="landing-step-number">{step.n}</div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Plataforma completa */}
      <section ref={featuresSection.ref} className={`landing-features ${featuresSection.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ textAlign: 'center' }}>Plataforma completa</div>
        <h2 className="landing-section-title">Todo lo que ReenWhats pone a tu disposición</h2>
        <div className="landing-features-grid">
          {[
            'Captura automática de contactos desde WhatsApp',
            'Clasificación con IA (calientes, fríos, compradores)',
            'CRM con fichas, notas y etapas comerciales',
            'Preparación de campañas y audiencias',
            'Segmentos dinámicos por condiciones',
            'Automatizaciones con disparadores y acciones',
            'Analítica de mensajes y ventas registradas',
            'Gestión de archivos multimedia (hasta 200 MB)',
            'Multiempresa con roles y permisos',
            'Auditoría y trazabilidad de actividad',
            'Exportación de contactos y estadísticas',
            'Modo claro y oscuro · Responsive',
          ].map((feature, index) => (
            <div key={feature} className="landing-feature-item" style={{ animationDelay: `${Math.min(index, 4) * 30}ms` }}>
              <CheckCircle2 size={16} style={{ color: '#22c55e', flex: '0 0 auto' }} />
              <span>{feature}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Transparencia */}
      <section ref={trustSection.ref} className={`landing-testimonials ${trustSection.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ textAlign: 'center' }}>Control y transparencia</div>
        <h2 className="landing-section-title">Información clara para tomar decisiones</h2>
        <div className="landing-testimonials-grid">
          {trustPoints.map((point, index) => (
            <div key={point.title} className="landing-testimonial" style={{ animationDelay: `${index * 45}ms` }}>
              <ShieldCheck size={20} style={{ color: '#3b82f6', marginBottom: 10 }} />
              <div className="landing-testimonial-author">
                <strong>{point.title}</strong>
                <span>{point.text}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Planes */}
      <section ref={pricingSection.ref} className={`landing-pricing ${pricingSection.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ textAlign: 'center' }}>Planes</div>
        <h2 className="landing-section-title">Elige el plan que impulsa tu negocio</h2>
        <div className="landing-pricing-grid">
          {/* Free */}
          <div className="landing-price-card">
            <div className="landing-price-name">Free</div>
            <div className="landing-price-amount">0 <span>Bs</span></div>
            <div className="landing-price-period">14 días de prueba</div>
            <ul className="landing-price-features">
              <li><CheckCircle2 size={14} /> Preparación de audiencias para campañas</li>
              <li><CheckCircle2 size={14} /> Descargar y exportar hasta 500 contactos</li>
              <li><CheckCircle2 size={14} /> Guardar contactos no registrados con 1 clic</li>
              <li><CheckCircle2 size={14} /> Clasificación automática de contactos</li>
              <li><CheckCircle2 size={14} /> CRM básico con fichas y notas</li>
              <li><CheckCircle2 size={14} /> Captura automática de contactos</li>
            </ul>
            <Link href="/registro" className="btn" style={{ width: '100%', justifyContent: 'center' }}>Comenzar gratis</Link>
          </div>

          {/* Business */}
          <div className="landing-price-card featured popular">
            <div className="landing-price-badge">Recomendado</div>
            <div className="landing-price-name">Business</div>
            <div className="landing-price-amount">
              119 <span>Bs/mes</span>
            </div>
            <div className="landing-price-period">
              Facturación mensual
            </div>
            <ul className="landing-price-features">
              <li><CheckCircle2 size={14} /> Clasificación automática con IA</li>
              <li><CheckCircle2 size={14} /> Preparación de campañas segmentadas</li>
              <li><CheckCircle2 size={14} /> Contactos de clientes se guardan automáticamente</li>
              <li><CheckCircle2 size={14} /> Exportar contactos ilimitado</li>
              <li><CheckCircle2 size={14} /> Segmentos dinámicos y automatizaciones</li>
              <li><CheckCircle2 size={14} /> Métricas de mensajes y ventas registradas</li>
            </ul>
            <Link href="/checkout?plan=business" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>Activar Business</Link>
          </div>

          {/* Premium */}
          <div className="landing-price-card">
            <div className="landing-price-badge">Para equipos</div>
            <div className="landing-price-name">Premium</div>
            <div className="landing-price-amount">
              599 <span>Bs/mes</span>
            </div>
            <div className="landing-price-period">
              Facturación mensual
            </div>
            <ul className="landing-price-features">
              <li><CheckCircle2 size={14} /> Herramientas de IA para clasificar contactos</li>
              <li><CheckCircle2 size={14} /> Exportar contactos ilimitado</li>
              <li><CheckCircle2 size={14} /> Preparación de audiencias y campañas</li>
              <li><CheckCircle2 size={14} /> Guardar contactos automáticamente</li>
              <li><CheckCircle2 size={14} /> CRM completo con multiusuario</li>
              <li><CheckCircle2 size={14} /> Automatizaciones avanzadas</li>
              <li><CheckCircle2 size={14} /> Analítica avanzada y reportes</li>
            </ul>
            <Link href="/checkout?plan=premium" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>Activar Premium</Link>
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section ref={cta.ref} className={`landing-cta-final ${cta.visible ? 'is-visible' : ''}`}>
        <div className="glass-strong landing-cta-box">
          <h2>¿Listo para recuperar tus clientes?</h2>
          <p>Crea tu espacio de trabajo en menos de un minuto. Sin datos ficticios, sin tarjeta de crédito.</p>
          <div className="landing-cta">
            <Link href="/registro" className="btn btn-primary" style={{ padding: '14px 26px', fontSize: 14 }}>
              Crear cuenta gratis <ArrowRight size={17} />
            </Link>
            <Link href="/login" className="btn" style={{ padding: '14px 26px', fontSize: 14 }}>
              Ya tengo cuenta
            </Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <span>© 2026 ReenWhats. Plataforma SaaS para WhatsApp Business.</span>
      </footer>
    </main>
  );
}
