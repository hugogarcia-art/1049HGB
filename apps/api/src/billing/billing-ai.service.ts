import { Injectable, Logger } from '@nestjs/common';
import { IntegrationsService } from '../integrations/integrations.service';

export interface BillingRiskContext {
  tenantName: string;
  planName: string;
  subscriptionStatus: string;
  daysLeft: number | null;
  lastPaymentStatus?: string | null;
  lastPaymentAt?: Date | null;
  contacts: number;
  campaigns: number;
  totalPaid?: number;
}

export interface BillingRiskAssessment {
  score: number;
  level: 'low' | 'medium' | 'high';
  reasons: string[];
  recommendedAction: string;
  narrative?: string;
}

export interface RenewalMessageContext {
  tenantName: string;
  planName: string;
  amount: number;
  currency: string;
  dueDate: Date | null;
  daysLeft: number | null;
  reference: string;
  expired?: boolean;
}

export interface RenewalMessage {
  message: string;
  source: 'ai' | 'template';
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

export function assessChurnRisk(context: BillingRiskContext): BillingRiskAssessment {
  let score = 10;
  const reasons: string[] = [];
  const status = (context.subscriptionStatus ?? '').toLowerCase();

  if (status === 'suspended') {
    score += 50;
    reasons.push('La cuenta está suspendida');
  } else if (status === 'expired') {
    score += 45;
    reasons.push('La suscripción está vencida');
  } else if (status === 'past_due') {
    score += 35;
    reasons.push('Existe un pago pendiente');
  } else if (status === 'trialing') {
    score += 8;
    reasons.push('Está en periodo de prueba');
  } else if (status === 'active') {
    reasons.push('La suscripción está activa');
  }

  if (context.daysLeft !== null) {
    if (context.daysLeft <= 0) {
      score += 20;
      reasons.push('El periodo ya venció');
    } else if (context.daysLeft <= 3) {
      score += 12;
      reasons.push(`Vence en ${context.daysLeft} día(s)`);
    } else if (context.daysLeft <= 7) {
      score += 6;
      reasons.push(`Vence en ${context.daysLeft} días`);
    }
  }

  if (context.lastPaymentStatus === 'failed') {
    score += 15;
    reasons.push('El último intento de pago falló');
  } else if (context.lastPaymentStatus === 'pending') {
    score += 8;
    reasons.push('Hay un pago pendiente de confirmación');
  }

  if (!context.lastPaymentAt) {
    score += 12;
    reasons.push('No registra pagos confirmados');
  } else {
    const daysSincePayment = Math.floor((Date.now() - context.lastPaymentAt.getTime()) / (24 * 60 * 60 * 1000));
    if (daysSincePayment > 90) {
      score += 10;
      reasons.push('El último pago tiene más de 90 días');
    }
  }

  if (context.contacts < 5) {
    score += 8;
    reasons.push('Uso muy bajo de contactos');
  }
  if (context.campaigns < 1) {
    score += 5;
    reasons.push('Todavía no lanzó campañas');
  }
  if ((context.totalPaid ?? 0) > 0) {
    score -= 5;
    reasons.push('Tiene historial de pagos');
  }

  score = clamp(Math.round(score));
  const level: BillingRiskAssessment['level'] = score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low';
  const recommendedAction =
    level === 'high'
      ? 'Contactar hoy, ofrecer renovación o plan de pago y confirmar el pago antes de suspender.'
      : level === 'medium'
        ? 'Enviar recordatorio de renovación y verificar que el método de pago esté disponible.'
        : 'Sin acción urgente; mantener el seguimiento habitual.';

  return { score, level, reasons, recommendedAction };
}

function formatDate(date: Date | null): string {
  if (!date) return 'la fecha de renovación';
  return new Intl.DateTimeFormat('es-BO', {
    dateStyle: 'long',
    timeZone: 'America/La_Paz',
  }).format(date);
}

export function fallbackRenewalMessage(context: RenewalMessageContext): string {
  const amount = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(context.amount);
  const due = formatDate(context.dueDate);
  const state = context.expired
    ? `Tu plan ${context.planName} venció el ${due} y la cuenta quedó suspendida.`
    : context.daysLeft !== null && context.daysLeft <= 0
      ? `Tu plan ${context.planName} venció el ${due}.`
      : `Tu plan ${context.planName} vence el ${due}${context.daysLeft !== null ? ` (en ${context.daysLeft} día(s))` : ''}.`;

  return [
    `Hola ${context.tenantName},`,
    state,
    `El monto de renovación es ${amount} ${context.currency}.`,
    `Referencia de pago: ${context.reference}.`,
    'Puedes renovar desde el panel de ReenWhats. Si ya pagaste, envía tu comprobante para activar la cuenta nuevamente.',
  ].join(' ');
}

@Injectable()
export class BillingAiService {
  private readonly logger = new Logger(BillingAiService.name);

  constructor(private readonly integrations: IntegrationsService) {}

  async generateRenewalMessage(tenantId: string, context: RenewalMessageContext): Promise<RenewalMessage> {
    const fallback = fallbackRenewalMessage(context);
    try {
      const { apiKey, model } = await this.integrations.getOpenAiCredentials(tenantId);
      if (!apiKey) return { message: fallback, source: 'template' };
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Redacta un recordatorio breve de renovación para un cliente SaaS en español neutro. No inventes descuentos, fechas ni promesas. No amenaces. Responde SOLO JSON: {"message":"texto"}. Máximo 600 caracteres.',
            },
            {
              role: 'user',
              content: JSON.stringify({
                tenant: context.tenantName,
                plan: context.planName,
                amount: context.amount,
                currency: context.currency,
                dueDate: context.dueDate?.toISOString() ?? null,
                daysLeft: context.daysLeft,
                reference: context.reference,
                expired: Boolean(context.expired),
              }),
            },
          ],
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error(`OpenAI ${response.status}`);
      const json: any = await response.json();
      const parsed = JSON.parse(String(json?.choices?.[0]?.message?.content ?? '{}'));
      const message = String(parsed.message ?? '').trim();
      if (message.length < 20 || message.length > 1200) throw new Error('Respuesta de IA fuera de rango');
      return { message, source: 'ai' };
    } catch (error) {
      this.logger.warn(`IA no disponible para recordatorio, usando plantilla: ${(error as Error).message}`);
      return { message: fallback, source: 'template' };
    }
  }

  async explainRisk(tenantId: string, context: BillingRiskContext): Promise<BillingRiskAssessment> {
    const base = assessChurnRisk(context);
    try {
      const { apiKey, model } = await this.integrations.getOpenAiCredentials(tenantId);
      if (!apiKey) return base;
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'Analiza el riesgo de abandono de un cliente SaaS. Responde en máximo 2 frases, en español, sin inventar datos. No repitas cifras que no aparezcan en el contexto.',
            },
            {
              role: 'user',
              content: JSON.stringify({ ...context, lastPaymentAt: context.lastPaymentAt?.toISOString() ?? null, score: base.score, level: base.level }),
            },
          ],
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error(`OpenAI ${response.status}`);
      const json: any = await response.json();
      const narrative = String(json?.choices?.[0]?.message?.content ?? '').trim().slice(0, 400);
      return narrative ? { ...base, narrative } : base;
    } catch (error) {
      this.logger.warn(`IA no disponible para riesgo: ${(error as Error).message}`);
      return base;
    }
  }
}
