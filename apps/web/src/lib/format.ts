import {
  Archive,
  CircleCheck,
  CircleDot,
  Flame,
  Gift,
  PackageCheck,
  Snowflake,
  Sparkles,
  Star,
  Tag,
  UserPlus,
  Users,
} from 'lucide-react';

export const CLASSIFICATIONS = [
  { value: 'new', label: 'Contacto nuevo', color: 'blue', Icon: UserPlus },
  { value: 'hot', label: 'Cliente caliente', color: 'orange', Icon: Flame },
  { value: 'cold', label: 'Cliente frío', color: 'blue', Icon: Snowflake },
  { value: 'buyer', label: 'Comprador', color: 'green', Icon: CircleCheck },
  { value: 'interested', label: 'Interesado', color: 'violet', Icon: Sparkles },
  { value: 'in_follow_up', label: 'En seguimiento', color: 'violet', Icon: CircleDot },
  { value: 'pending_order', label: 'Pedido pendiente', color: 'orange', Icon: PackageCheck },
  { value: 'frequent', label: 'Cliente frecuente', color: 'green', Icon: Users },
  { value: 'vip', label: 'Cliente VIP', color: 'violet', Icon: Star },
  { value: 'inactive', label: 'Cliente inactivo', color: 'orange', Icon: Archive },
  { value: 'recovered', label: 'Cliente recuperado', color: 'green', Icon: Gift },
] as const;

export const STAGES = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] as const;

export const STAGE_LABELS: Record<string, string> = {
  new: 'Nuevo',
  contacted: 'Contactado',
  qualified: 'Calificado',
  proposal: 'Propuesta',
  negotiation: 'Negociación',
  won: 'Ganado',
  lost: 'Perdido',
};

export const STATUS_LABELS: Record<string, string> = {
  draft: 'Borrador',
  scheduled: 'Programada',
  running: 'En curso',
  paused: 'Pausada',
  completed: 'Completada',
  cancelled: 'Cancelada',
};

export function classificationMeta(value: string | null) {
  return CLASSIFICATIONS.find((item) => item.value === value) ?? { label: value ?? 'Sin clasificar', color: 'blue', Icon: Tag };
}

export function statusColor(value: string | null) {
  const map: Record<string, string> = {
    hot: 'orange',
    pending_order: 'orange',
    inactive: 'orange',
    failed: 'red',
    paused: 'orange',
    cold: 'blue',
    sent: 'blue',
    accepted: 'blue',
    buyer: 'green',
    frequent: 'green',
    vip: 'green',
    recovered: 'green',
    delivered: 'green',
    completed: 'green',
    running: 'green',
    interested: 'violet',
    in_follow_up: 'violet',
    draft: 'violet',
    scheduled: 'violet',
  };
  return map[value ?? ''] ?? 'blue';
}

export function formatMoney(value: number | string | null | undefined, currency = 'BOB') {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat('es-BO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatNumber(value: number | string | null | undefined) {
  return new Intl.NumberFormat('es-BO').format(Number(value ?? 0));
}

export function formatDate(value: string | Date | null | undefined, withTime = false) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-BO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date);
}

export function relativeTime(value: string | null | undefined) {
  if (!value) return 'Sin actividad';
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff)) return 'Sin actividad';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Ahora mismo';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `Hace ${days} d`;
  return formatDate(value);
}

export function initials(name: string | null | undefined, fallback = '?') {
  if (!name) return fallback;
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function bytes(value: number | string | null | undefined) {
  const size = Number(value ?? 0);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** Límites reales de WhatsApp Cloud API. El almacenamiento de la plataforma admite hasta 64 GB. */
export const STORAGE_MAX_LABEL = '64 GB';

export const WHATSAPP_LIMITS: Record<string, { max: number; label: string }> = {
  image: { max: 5 * 1024 * 1024, label: '5 MB' },
  video: { max: 16 * 1024 * 1024, label: '16 MB' },
  audio: { max: 16 * 1024 * 1024, label: '16 MB' },
  document: { max: 100 * 1024 * 1024, label: '100 MB' },
  sticker: { max: 500 * 1024, label: '500 KB' },
};

export function consentLabel(value: string) {
  return value === 'opted_in' ? 'Consentimiento vigente' : value === 'opted_out' ? 'Dado de baja' : 'Consentimiento desconocido';
}
