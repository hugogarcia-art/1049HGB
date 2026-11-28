import { DEFAULT_RATE_LIMIT_PER_MINUTE, MAX_RATE_LIMIT_PER_MINUTE } from './constants';
import type { EligibilityResult, SegmentConditions } from './types';

export interface ContactForEligibility {
  id: string;
  consentStatus: string;
  archived: boolean;
  classification: string | null;
  tagNames: string[];
  productInterest: string | null;
  campaignOrigin: string | null;
  lastInteractionAt: Date | string | null;
  hasPurchase: boolean;
  excluded: boolean;
}

/**
 * Filtro de elegibilidad previo a cualquier envío. El consentimiento y las bajas se
 * comprueban aquí, antes de crear destinatarios de campaña.
 */
export function evaluateEligibility(
  contact: ContactForEligibility,
  conditions: SegmentConditions,
  now = new Date(),
): EligibilityResult {
  const reasons: string[] = [];

  if (contact.archived) reasons.push('Contacto archivado');
  if (contact.excluded) reasons.push('Contacto en lista de exclusión');
  if (conditions.consentRequired !== false && contact.consentStatus !== 'opted_in') {
    reasons.push('Sin consentimiento vigente');
  }

  if (conditions.classifications?.length && !conditions.classifications.includes(contact.classification as never)) {
    reasons.push('Clasificación fuera del segmento');
  }
  if (conditions.tags?.length && !conditions.tags.some((tag) => contact.tagNames.includes(tag))) {
    reasons.push('Sin etiquetas coincidentes');
  }
  if (conditions.productInterest?.length && !contact.productInterest) {
    reasons.push('Sin producto de interés');
  } else if (
    conditions.productInterest?.length &&
    contact.productInterest &&
    !conditions.productInterest.includes(contact.productInterest)
  ) {
    reasons.push('Producto de interés distinto');
  }
  if (conditions.campaignOrigin?.length && !contact.campaignOrigin) {
    reasons.push('Sin campaña de origen');
  } else if (
    conditions.campaignOrigin?.length &&
    contact.campaignOrigin &&
    !conditions.campaignOrigin.includes(contact.campaignOrigin)
  ) {
    reasons.push('Campaña de origen distinta');
  }
  if (conditions.hasPurchased === true && !contact.hasPurchase) reasons.push('Sin compra verificada');
  if (conditions.hasPurchased === false && contact.hasPurchase) reasons.push('Ya realizó una compra');

  if (conditions.inactiveDays !== undefined && conditions.inactiveDays > 0) {
    if (!contact.lastInteractionAt) {
      reasons.push('Sin fecha de interacción');
    } else {
      const last = new Date(contact.lastInteractionAt).getTime();
      const days = (now.getTime() - last) / 86_400_000;
      if (days < conditions.inactiveDays) reasons.push('Interacción reciente');
    }
  }

  return { eligible: reasons.length === 0, reasons };
}

/** Normaliza el ritmo de envío a los límites oficiales (nunca los evade). */
export function clampRateLimit(value: number | undefined | null): number {
  if (!Number.isFinite(value ?? NaN)) return DEFAULT_RATE_LIMIT_PER_MINUTE;
  return Math.min(Math.max(Math.round(value as number), 1), MAX_RATE_LIMIT_PER_MINUTE);
}

/**
 * Número máximo de destinatarios nuevos que pueden iniciarse en un día según
 * el tier del portafolio. Fuera de la ventana de servicio solo se cuentan
 * usuarios únicos; la ventana de 24 h es móvil.
 */
export function tierToDailyCap(tier: string | null | undefined): number | null {
  switch (tier) {
    case 'TIER_250':
      return 250;
    case 'TIER_2K':
      return 2_000;
    case 'TIER_10K':
      return 10_000;
    case 'TIER_100K':
      return 100_000;
    case 'TIER_UNLIMITED':
      return null;
    default:
      return 250;
  }
}
