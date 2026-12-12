'use client';

import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, Inbox, Loader2, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';

export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-heading animate-in">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {title ? (
        <div className="card-head">
          <div>
            <h2 className="card-title">{title}</h2>
            {subtitle ? <div className="card-sub">{subtitle}</div> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = '#3b82f6',
  glow = 'rgba(59,130,246,.28)',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  accent?: string;
  glow?: string;
}) {
  return (
    <div className="card stat-card" style={{ ['--accent-glow' as string]: glow, ['--accent' as string]: accent }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <span className="stat-label">{label}</span>
        <span className="stat-icon" style={{ color: accent, background: glow }}>
          <Icon size={16} />
        </span>
      </div>
      <div className="stat-value gradient-text">{value}</div>
      {hint ? <div className="stat-foot">{hint}</div> : null}
    </div>
  );
}

export function Pill({ children, color = 'blue' }: { children: React.ReactNode; color?: string }) {
  return <span className={`badge badge-${color}`}>{children}</span>;
}

export function SoftPill({ children, color = '#3b82f6' }: { children: React.ReactNode; color?: string }) {
  return (
    <span className="badge-soft" style={{ color }}>
      <span className="dot" />
      {children}
    </span>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const { t } = useI18n();
  const text = label ?? t('common.loadingRealData');
  return (
    <div className="loading">
      <Loader2 className="spinner" />
      {text}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 12, radius = 8 }: { width?: string | number; height?: string | number; radius?: number }) {
  return (
    <div
      className="skeleton"
      style={{
        width: typeof width === 'number' ? `${width}px` : width,
        height: typeof height === 'number' ? `${height}px` : height,
        borderRadius: radius,
      }}
    />
  );
}

export function SkeletonCard() {
  return (
    <div className="card stat-card" style={{ minHeight: 122 }}>
      <Skeleton width="60%" height={10} />
      <div style={{ marginTop: 12 }}><Skeleton width="40%" height={28} /></div>
      <div style={{ marginTop: 10 }}><Skeleton width="80%" height={10} /></div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <Inbox size={26} />
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice">
      <AlertTriangle size={15} />
      <div>{children}</div>
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  width = 560,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="card animate-in"
        style={{ width: `min(${width}px, 100%)`, maxHeight: '90vh', overflowY: 'auto' }}
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="card-head">
          <div>
            <h2 className="card-title" style={{ fontSize: 15 }}>
              {title}
            </h2>
            {subtitle ? <div className="card-sub">{subtitle}</div> : null}
          </div>
          <button className="btn btn-sm" type="button" onClick={onClose} aria-label="Cerrar">
            <X size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  help,
  full = false,
  htmlFor,
}: {
  label: string;
  children: React.ReactNode;
  help?: string;
  full?: boolean;
  htmlFor?: string;
}) {
  return (
    <div className={full ? 'full' : undefined}>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {help ? <div className="field-help">{help}</div> : null}
    </div>
  );
}

export function DemoBadge() {
  return (
    <span
      className="badge badge-orange"
      title="Datos de demostración. Se reemplazarán por datos reales al conectar las APIs."
      style={{ fontSize: 9 }}
    >
      DEMO
    </span>
  );
}

export function Bar({ value, max, label }: { value: number; max: number; label?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress-row">
      <div className="progress">
        <span style={{ width: `${pct}%` }} />
      </div>
      {label ? <span>{label}</span> : null}
    </div>
  );
}
