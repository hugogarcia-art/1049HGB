import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { BillingIntentInput, BillingProvider, CreatePaymentResult, HeaderMap, PaymentEventType, VerifiedPaymentEvent } from '../billing.types';
import { appPublicUrl, decimalString, headerValue, hmacSha256Hex, parseJson, readRate, resolveCharge, safeEqualHex } from '../billing.utils';

@Injectable()
export class StripeBillingProvider implements BillingProvider {
  readonly key = 'card' as const;
  readonly label = 'Tarjeta (Stripe)';

  configured(): boolean {
    return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  }

  missingConfig(): string[] {
    const missing: string[] = [];
    if (!process.env.STRIPE_SECRET_KEY?.trim()) missing.push('STRIPE_SECRET_KEY');
    if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) missing.push('STRIPE_WEBHOOK_SECRET');
    return missing;
  }

  private charge(intent: BillingIntentInput) {
    try {
      return resolveCharge(
        intent.amount,
        intent.currency,
        process.env.STRIPE_CURRENCY?.trim() || 'usd',
        readRate('STRIPE_FX_RATE'),
      );
    } catch (error) {
      throw new ServiceUnavailableException((error as Error).message);
    }
  }

  async createPayment(intent: BillingIntentInput): Promise<CreatePaymentResult> {
    const charge = this.charge(intent);
    const unitAmount = Math.round(charge.amount * 100);
    if (unitAmount < 50) {
      throw new BadRequestException(`El monto convertido (${decimalString(charge.amount)} ${charge.currency}) es menor al mínimo de Stripe`);
    }

    const appUrl = appPublicUrl();
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('payment_method_types[0]', 'card');
    form.set('success_url', `${appUrl}/facturacion?payment=success&intent=${intent.id}`);
    form.set('cancel_url', `${appUrl}/facturacion?payment=cancelled&intent=${intent.id}`);
    form.set('client_reference_id', intent.id);
    form.set('metadata[intentId]', intent.id);
    form.set('metadata[tenantId]', intent.tenantId);
    form.set('metadata[planKey]', intent.planKey);
    form.set('metadata[reference]', intent.reference);
    form.set('line_items[0][quantity]', '1');
    form.set('line_items[0][price_data][currency]', charge.currency.toLowerCase());
    form.set('line_items[0][price_data][unit_amount]', String(unitAmount));
    form.set('line_items[0][price_data][product_data][name]', `${intent.planName} — ReenWhats`);
    if (intent.email) form.set('customer_email', intent.email);

    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY ?? ''}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(20_000),
    });

    const json: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new ServiceUnavailableException(`Stripe: ${json?.error?.message ?? response.status}`);
    }

    return {
      externalId: json.id,
      checkoutUrl: json.url,
      metadata: { stripeSessionId: json.id, chargeAmount: charge.amount, chargeCurrency: charge.currency },
      instructions: [`Se abrirá la pasarela para pagar con tarjeta ${decimalString(charge.amount)} ${charge.currency}.`],
    };
  }

  private mapEvent(type: string, object: any): PaymentEventType {
    if (type === 'checkout.session.completed') return object?.payment_status === 'paid' ? 'paid' : 'pending';
    if (type === 'checkout.session.async_payment_succeeded') return 'paid';
    if (type === 'checkout.session.async_payment_failed' || type === 'checkout.session.expired' || type === 'payment_intent.payment_failed') return 'failed';
    return 'ignored';
  }

  async verifyWebhook(rawBody: string, headers: HeaderMap): Promise<VerifiedPaymentEvent> {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!secret) throw new ServiceUnavailableException('STRIPE_WEBHOOK_SECRET no está configurado');

    const signatureHeader = headerValue(headers, 'stripe-signature');
    const parts = signatureHeader.split(',').reduce<Record<string, string>>((acc, part) => {
      const [key, value] = part.split('=');
      if (key && value) acc[key.trim()] = value.trim();
      return acc;
    }, {});
    const timestamp = parts.t;
    const received = parts.v1;
    if (!timestamp || !received) throw new Error('Cabecera Stripe-Signature inválida');
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) throw new Error('El webhook de Stripe está fuera de la ventana permitida');

    const expected = hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
    if (!safeEqualHex(expected, received)) throw new Error('La firma del webhook de Stripe no es válida');

    const event = parseJson<any>(rawBody);
    const type = String(event.type ?? '');
    const object = event.data?.object ?? {};

    return {
      eventId: String(event.id ?? `${type}:${object.id ?? Date.now()}`),
      type: this.mapEvent(type, object),
      intentId: object.client_reference_id ?? object.metadata?.intentId ?? undefined,
      externalId: object.id ?? object.payment_intent ?? undefined,
      reference: object.metadata?.reference ?? undefined,
      metadata: {
        stripeEventType: type,
        paymentStatus: object.payment_status,
        amountTotal: object.amount_total,
        currency: object.currency,
      },
    };
  }
}
