import type { Classification } from './types';

export interface ClassificationInput {
  messages: string[];
  lastInteractionAt: Date | string | null;
  purchaseVerified: boolean;
  purchaseCount: number;
  totalSpent: number;
  previousClassification: Classification | null;
  now?: Date;
}

export interface ClassificationResult {
  classification: Classification;
  interestLevel: number; // 0 - 100
  score: number; // 0 - 1000
  reason: string;
}

const HOT_PATTERNS: Array<{ re: RegExp; label: string; weight: number }> = [
  { re: /\b(precio|cu[aá]nto cuesta|cu[aá]nto vale|coste|costo|valor)\b/i, label: 'consulta de precio', weight: 26 },
  { re: /\b(disponible|hay stock|tienen? existencia|stock)\b/i, label: 'consulta de disponibilidad', weight: 22 },
  { re: /\b(comprar|pedir|pedido|ordenar|llevo|me llevo|quiero comprar)\b/i, label: 'intención de compra', weight: 30 },
  { re: /\b(pago|pagar|transferencia|efectivo|tarjeta|cuotas|cr[eé]dito)\b/i, label: 'consulta de formas de pago', weight: 18 },
  { re: /\b(env[ií]o|entrega|delivery|transporte|flete|despacho)\b/i, label: 'consulta de envíos', weight: 16 },
  { re: /\b(talla|talle|color|colores|medida|tama[nñ]o|modelo|variante)\b/i, label: 'consulta de características', weight: 14 },
  { re: /\b(descuento|oferta|promoci[oó]n|coupon|cup[oó]n)\b/i, label: 'consulta de promociones', weight: 10 },
];

const PURCHASE_CONFIRMATION_PATTERNS = [
  /(?:^|\s)(ya pagu[eé]|pago confirmado|compra confirmada|recib[ií] el pedido|pedido entregado|transferencia enviada)(?=\s|[?.,!]|$)/i,
];

/**
 * Clasificación determinista. Nunca infiere una compra confirmed por preguntas
 * de precio o interés: requiere `purchaseVerified` (integración o registro
 * verificable). Una capa LLM opcional puede aportar señales adicionales, pero
 * no puede convertir una consulta en venta.
 */
export function classifyContact(input: ClassificationInput): ClassificationResult {
  const text = input.messages.join('\n');
  const hits = HOT_PATTERNS.filter((pattern) => pattern.re.test(text));
  const verifiedPurchase = input.purchaseVerified === true;
  let interestLevel = 0;
  let score = 0;
  const reasons: string[] = [];

  for (const hit of hits) {
    interestLevel += hit.weight;
    score += hit.weight * 3;
    reasons.push(hit.label);
  }

  interestLevel = Math.min(100, Math.max(0, interestLevel + Math.min(20, input.messages.length * 2)));
  score = Math.min(1000, score + Math.min(120, input.messages.length * 4));

  const now = input.now ?? new Date();
  const last = input.lastInteractionAt ? new Date(input.lastInteractionAt).getTime() : null;
  const inactiveDays = last === null ? null : (now.getTime() - last) / 86_400_000;

  if (verifiedPurchase) {
    const isVip = input.totalSpent >= 1000 || input.purchaseCount >= 5;
    const frequent = input.purchaseCount >= 2;
    const classification: Classification = isVip ? 'vip' : frequent ? 'frequent' : 'buyer';
    return {
      classification,
      interestLevel: Math.max(interestLevel, 60),
      score: Math.min(1000, score + 250 + input.purchaseCount * 25),
      reason: `Compra verificada (${input.purchaseCount} compras, ${input.totalSpent} acumulado). ${reasons.join(', ')}`.trim(),
    };
  }

  // Frases que parecen confirmación pero no hay evidencia verificable: no se
  // aceptan como compra; se registra la intención y se pide verificación.
  if (PURCHASE_CONFIRMATION_PATTERNS.some((re) => re.test(text))) {
    reasons.push('posible confirmación declarada, pendiente de verificación');
    score += 40;
  }

  if (inactiveDays !== null && inactiveDays >= 30) {
    return {
      classification: input.previousClassification === 'buyer' ? 'inactive' : 'cold',
      interestLevel: Math.max(0, interestLevel - 40),
      score: Math.max(0, score - 200),
      reason: `${Math.floor(inactiveDays)} días sin interacción. ${reasons.join(', ')}`.trim() || 'Inactividad prolongada',
    };
  }

  if (hits.length > 0 && interestLevel >= 30) {
    return {
      classification: 'hot',
      interestLevel,
      score: score + 100,
      reason: `Intención comercial detectada: ${reasons.join(', ')}`,
    };
  }

  if (input.messages.length > 0) {
    return {
      classification: 'interested',
      interestLevel,
      score,
      reason: reasons.length
      ? `Interés inicial sin señales claras de compra. ${reasons.join(', ')}`
      : 'Interés inicial sin señales claras de compra',
    };
  }

  if (inactiveDays !== null && inactiveDays >= 7 && input.previousClassification) {
    return {
      classification: 'cold',
      interestLevel: 0,
      score: 0,
      reason: 'Sin mensajes recientes y sin conversión',
    };
  }

  return {
    classification: 'new',
    interestLevel: 0,
    score: 0,
    reason: 'Contacto registrado sin señales comerciales',
  };
}

/** Extrae el producto de interés de un mensaje dado un catálogo de nombres. */
export function detectProductInterest(text: string, products: string[]): string | null {
  const normalized = text.toLowerCase();
  return products.find((product) => normalized.includes(product.toLowerCase())) ?? null;
}
