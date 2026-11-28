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
  Clock,
  HeartHandshake,
} from 'lucide-react';

const benefits = [
  { icon: MessageCircle, title: 'Nunca más pierdas un mensaje', text: 'Cada WhatsApp que recibes se convierte automáticamente en un contacto listo para vender. Sin copiar, sin pegar, sin olvidar.' },
  { icon: Zap, title: 'La IA detecta quién quiere comprar', text: 'Calientes, fríos, compradores: la inteligencia artificial clasifica y prioriza por ti, 24/7.' },
  { icon: Users, title: 'Todo el historial en un clic', text: 'Fichas detalladas, notas, etapas y conversaciones. Cierra ventas más rápido con contexto real.' },
  { icon: TrendingUp, title: 'Reactiva a miles con un envío', text: 'Campañas segmentadas por WhatsApp con plantillas aprobadas por Meta. Tus clientes vuelven a comprar.' },
  { icon: BarChart3, title: 'Mide cada venta recuperada', text: 'Envíos, entregas, lecturas y ventas atribuidas. Sabes exactamente qué funciona.' },
  { icon: ShieldCheck, title: 'Tu negocio, protegido', text: 'Multiempresa, roles, cifrado y auditoría. Tus datos y los de tus clientes, siempre seguros.' },
];

const steps = [
  { n: '01', title: 'Conecta tu WhatsApp', text: 'Vincula tu número oficial de WhatsApp Business en minutos.' },
  { n: '02', title: 'Captura automática', text: 'Cada cliente que escribe queda registrado y clasificado.' },
  { n: '03', title: 'Lanza campañas', text: 'Reactiva a tus clientes con mensajes que sí leen.' },
  { n: '04', title: 'Vende más', text: 'Mide resultados y optimiza tu remarketing.' },
];

const testimonials = [
  { name: 'María Q.', role: 'Boutique de ropa', text: 'Recuperé clientes que creía perdidos. En un mes vendí un 40% más.' },
  { name: 'Carlos M.', role: 'Electrónica', text: 'La IA me dice a quién llamar primero. Ahorro horas cada día.' },
  { name: 'Lucía F.', role: 'Cosméticos', text: 'Las campañas por WhatsApp funcionan mejor que cualquier red social.' },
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
  const testimonialsSection = useReveal();
  const pricingSection = useReveal();
  const cta = useReveal();
  const [annual, setAnnual] = useState(false);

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
        <div className="eyebrow" style={{ color: '#93c5fd' }}>Plataforma oficial para WhatsApp Business</div>
        <h1 className="landing-title">
          Deja de perder clientes <br />
          <span className="gradient-text">por falta de seguimiento</span>
        </h1>
        <p className="landing-subtitle">
          ReenWhats convierte cada conversación de WhatsApp en una venta recuperada. Captura, clasifica con IA, gestiona tu CRM y lanza campañas masivas — todo en un solo lugar.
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
          <div><strong>100%</strong><span>oficial Meta</span></div>
          <div><strong>24/7</strong><span>captura automática</span></div>
          <div><strong>IA</strong><span>clasificación inteligente</span></div>
          <div><strong>+40%</strong><span>ventas recuperadas</span></div>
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
              <div key={benefit.title} className="landing-card" style={{ animationDelay: `${index * 80}ms` }}>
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
        <h2 className="landing-section-title">En 4 pasos, de la conversación a la venta</h2>
        <div className="landing-steps-grid">
          {steps.map((step, index) => (
            <div key={step.n} className="landing-step" style={{ animationDelay: `${index * 120}ms` }}>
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
            'Campañas de remarketing masivo por WhatsApp',
            'Segmentos dinámicos por condiciones',
            'Automatizaciones con disparadores y acciones',
            'Analítica real (envíos, entregas, lecturas, ventas)',
            'Gestión de archivos multimedia (hasta 200 MB)',
            'Multiempresa con roles y permisos',
            'Auditoría y trazabilidad de actividad',
            'Exportación de contactos y estadísticas',
            'Modo claro y oscuro · Responsive',
          ].map((feature, index) => (
            <div key={feature} className="landing-feature-item" style={{ animationDelay: `${index * 60}ms` }}>
              <CheckCircle2 size={16} style={{ color: '#22c55e', flex: '0 0 auto' }} />
              <span>{feature}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Testimonios */}
      <section ref={testimonialsSection.ref} className={`landing-testimonials ${testimonialsSection.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ textAlign: 'center' }}>Testimonios</div>
        <h2 className="landing-section-title">Negocios que ya recuperan clientes</h2>
        <div className="landing-testimonials-grid">
          {testimonials.map((t, index) => (
            <div key={t.name} className="landing-testimonial" style={{ animationDelay: `${index * 100}ms` }}>
              <HeartHandshake size={20} style={{ color: '#8b5cf6', marginBottom: 10 }} />
              <p>"{t.text}"</p>
              <div className="landing-testimonial-author">
                <strong>{t.name}</strong>
                <span>{t.role}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Planes */}
      <section ref={pricingSection.ref} className={`landing-pricing ${pricingSection.visible ? 'is-visible' : ''}`}>
        <div className="eyebrow" style={{ textAlign: 'center' }}>Planes</div>
        <h2 className="landing-section-title">Elige el plan que impulsa tu negocio</h2>
        <div className="landing-billing-toggle">
          <span className={!annual ? 'active' : ''}>Mensual</span>
          <button type="button" className={`toggle ${annual ? 'on' : ''}`} onClick={() => setAnnual((v) => !v)} aria-label="Alternar facturación anual">
            <span />
          </button>
          <span className={annual ? 'active' : ''}>Anual <em>-30%</em></span>
        </div>
        <div className="landing-pricing-grid">
          {/* Free */}
          <div className="landing-price-card">
            <div className="landing-price-name">Free</div>
            <div className="landing-price-amount">0 <span>Bs</span></div>
            <div className="landing-price-period">14 días de prueba</div>
            <ul className="landing-price-features">
              <li><CheckCircle2 size={14} /> Remarketing a miles de contactos con solo número</li>
              <li><CheckCircle2 size={14} /> Descargar y exportar hasta 500 contactos</li>
              <li><CheckCircle2 size={14} /> Guardar contactos no registrados con 1 clic</li>
              <li><CheckCircle2 size={14} /> 1 Agente de IA por 14 días</li>
              <li><CheckCircle2 size={14} /> CRM básico con fichas y notas</li>
              <li><CheckCircle2 size={14} /> Captura automática de contactos</li>
            </ul>
            <Link href="/registro" className="btn" style={{ width: '100%', justifyContent: 'center' }}>Comenzar gratis</Link>
          </div>

          {/* Business */}
          <div className="landing-price-card featured popular">
            <div className="landing-price-badge">Recomendado · 50% OFF</div>
            <div className="landing-price-name">Business</div>
            <div className="landing-price-amount">
              {annual ? Math.round(119 * 12 * 0.7) : 119} <span>Bs{annual ? '/año' : '/mes'}</span>
            </div>
            <div className="landing-price-period">
              {annual ? 'Antes 2856 Bs/año' : 'Antes 240 Bs/mes'} · Ahora {annual ? '999.60' : '119'} Bs
            </div>
            <ul className="landing-price-features">
              <li><CheckCircle2 size={14} /> 1 agente de IA</li>
              <li><CheckCircle2 size={14} /> Remarketing a 2000 contactos por semana</li>
              <li><CheckCircle2 size={14} /> Contactos de clientes se guardan automáticamente</li>
              <li><CheckCircle2 size={14} /> Exportar contactos ilimitado</li>
              <li><CheckCircle2 size={14} /> Segmentos dinámicos y automatizaciones</li>
              <li><CheckCircle2 size={14} /> Analítica real de envíos y ventas</li>
              <li><CheckCircle2 size={14} /> Soporte prioritario</li>
            </ul>
            <Link href="/checkout?plan=business" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>Activar Business</Link>
          </div>

          {/* Premium */}
          <div className="landing-price-card">
            <div className="landing-price-ribbon">MÁS POPULAR</div>
            <div className="landing-price-name">Premium</div>
            <div className="landing-price-amount">
              {annual ? Math.round(599 * 12 * 0.7) : 599} <span>Bs{annual ? '/año' : '/mes'}</span>
            </div>
            <div className="landing-price-period">
              {annual ? 'Antes 14388 Bs/año' : 'Antes 1200 Bs/mes'} · {annual ? 'Ahorra 30%' : ''}
            </div>
            <ul className="landing-price-features">
              <li><CheckCircle2 size={14} /> 5 agentes de IA 24/7</li>
              <li><CheckCircle2 size={14} /> Exportar contactos ilimitado</li>
              <li><CheckCircle2 size={14} /> Remarketing ilimitado</li>
              <li><CheckCircle2 size={14} /> Guardar contactos automáticamente</li>
              <li><CheckCircle2 size={14} /> CRM completo con multiusuario</li>
              <li><CheckCircle2 size={14} /> Automatizaciones avanzadas</li>
              <li><CheckCircle2 size={14} /> Analítica avanzada y reportes</li>
              <li><CheckCircle2 size={14} /> Soporte dedicado 24/7</li>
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
