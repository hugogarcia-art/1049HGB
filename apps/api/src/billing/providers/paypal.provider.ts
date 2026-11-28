import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { BillingIntentInput, BillingProvider, CreatePaymentResult, HeaderMap, PaymentEventType, VerifiedPaymentEvent } from '../billing.types';
import { appPublicUrl, decimalString, headerValue, parseJson, readRate, resolveCharge } from '../billing.utils';

interface PayPalToken {
  value: string;
  expiresAt: number;
}

@Injectable()
export class PayPalBillingProvider implements BillingProvider {
  readonly key = 'paypal' as const;
  readonly label = 'PayPal';
  private token: PayPalToken | null = null;

  configured(): boolean {
    return Boolean(process.env.PAYPAL_CLIENT_ID?.trim() && process.env.PAYPAL_CLIENT_SECRET?.trim());
  }

  missingConfig(): string[] {
    const missing: string[] = [];
    if (!process.env.PAYPAL_CLIENT_ID?.trim()) missing.push('PAYPAL_CLIENT_ID');
    if (!process.env.PAYPAL_CLIENT_SECRET?.trim()) missing.push('PAYPAL_CLIENT_SECRET');
    if (!process.env.PAYPAL_WEBHOOK_ID?.trim()) missing.push('PAYPAL_WEBHOOK_ID');
    return missing;
  }

  private base(): string {
    return (process.env.PAYPAL_MODE ?? 'sandbox').toLowerCase() === 'live'
      ? 'https://api-m.paypal.com'
      : 'https://api-m.sandbox.paypal.com';
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    const credentials = Buffer.from(`${process.env.PAYPAL_CLIENT_ID ?? ''}:${process.env.PAYPAL_CLIENT_SECRET ?? ''}`).toString('base64');
    const response = await fetch(`${this.base()}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(15_000),
    });
    const json: any = await response.json().catch(() => ({}));
    if (!response.ok || !json.access_token) {
      throw new ServiceUnavailableException(`PayPal no pudo autenticar: ${json.error_description ?? response.status}`);
    }
    this.token = {
      value: String(json.access_token),
      expiresAt: Date.now() + Math.max(60, Number(json.expires_in ?? 300)) * 1000,
    };
    return this.token.value;
  }

  private async request(path: string, init: RequestInit = {}): Promise<any> {
    const token = await this.accessToken();
    const response = await fetch(`${this.base()}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(20_000),
    });
    const json: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = json?.message ?? json?.error_description ?? `PayPal respondió ${response.status}`;
      throw new ServiceUnavailableException(`PayPal: ${message}`);
    }
    return json;
  }

  private charge(intent: BillingIntentInput) {
    try {
      return resolveCharge(
        intent.amount,
        intent.currency,
        process.env.PAYPAL_CURRENCY?.trim() || intent.currency,
        readRate('PAYPAL_FX_RATE'),
      );
    } catch (error) {
      throw new ServiceUnavailableException((error as Error).message);
    }
  }

  async createPayment(intent: BillingIntentInput): Promise<CreatePaymentResult> {
    const charge = this.charge(intent);
    const appUrl = appPublicUrl();
    const order = await this.request('/v2/checkout/orders', {
      method: 'POST',
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: intent.id,
            custom_id: intent.id,
            invoice_id: intent.reference,
            description: intent.description.slice(0, 127),
            amount: { currency_code: charge.currency, value: decimalString(charge.amount) },
          },
        ],
        application_context: {
          brand_name: 'ReenWhats',
          shipping_preference: 'NO_SHIPPING',
          user_action: 'PAY_NOW',
          return_url: `${appUrl}/facturacion?payment=paypal-return&intent=${intent.id}`,
          cancel_url: `${appUrl}/facturacion?payment=cancelled&intent=${intent.id}`,
        },
      }),
    });

    const approve = Array.isArray(order.links)
      ? order.links.find((link: any) => link.rel === 'approve' || link.rel === 'payer-action')?.href
      : undefined;

    return {
      externalId: order.id,
      checkoutUrl: approve,
      metadata: { paypalOrderId: order.id, chargeAmount: charge.amount, chargeCurrency: charge.currency },
      instructions: [
        `Se abrirá PayPal para pagar ${decimalString(charge.amount)} ${charge.currency}.`,
        'Al completar el pago, la suscripción se activa automáticamente.',
      ],
    };
  }

  private async captureOrder(orderId: string): Promise<any> {
    return this.request(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: 'POST',
      body: '{}',
    });
  }

  private mapEvent(eventType: string): PaymentEventType {
    if (eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.COMPLETED') return 'paid';
    if (eventType === 'PAYMENT.CAPTURE.DENIED' || eventType === 'PAYMENT.CAPTURE.REVERSED' || eventType === 'CHECKOUT.ORDER.VOIDED') return 'failed';
    if (eventType === 'CHECKOUT.ORDER.APPROVED') return 'pending';
    return 'ignored';
  }

  async verifyWebhook(rawBody: string, headers: HeaderMap): Promise<VerifiedPaymentEvent> {
    const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
    if (!webhookId) throw new ServiceUnavailableException('PAYPAL_WEBHOOK_ID no está configurado');

    const event = parseJson<any>(rawBody);
    const verification = await this.request('/v1/notifications/verify-webhook-signature', {
      method: 'POST',
      body: JSON.stringify({
        auth_algo: headerValue(headers, 'paypal-auth-algo'),
        cert_url: headerValue(headers, 'paypal-cert-url'),
        transmission_id: headerValue(headers, 'paypal-transmission-id'),
        transmission_sig: headerValue(headers, 'paypal-transmission-sig'),
        transmission_time: headerValue(headers, 'paypal-transmission-time'),
        webhook_id: webhookId,
        webhook_event: event,
      }),
    });

    if (verification.verification_status !== 'SUCCESS') {
      throw new Error('La firma del webhook de PayPal no es válida');
    }

    const eventId = String(event.id ?? `${event.event_type ?? 'unknown'}:${event.resource?.id ?? Date.now()}`);
    const eventType = String(event.event_type ?? '');
    let type = this.mapEvent(eventType);
    let externalId = String(event.resource?.supplementary_data?.related_ids?.order_id ?? event.resource?.id ?? '');
    let metadata: Record<string, unknown> = { paypalEventType: eventType };

    if (eventType === 'CHECKOUT.ORDER.APPROVED') {
      const orderId = String(event.resource?.id ?? '');
      const captured = await this.captureOrder(orderId);
      if (captured?.status === 'COMPLETED') {
        type = 'paid';
        externalId = orderId;
        metadata = { ...metadata, paypalCaptured: true, paypalStatus: captured.status };
      } else {
        type = 'pending';
      }
    }

    const resource = event.resource ?? {};
    const intentId = String(resource.custom_id ?? resource.purchase_units?.[0]?.custom_id ?? '');
    const reference = String(resource.invoice_id ?? resource.purchase_units?.[0]?.invoice_id ?? '');

    return {
      eventId,
      type,
      intentId: intentId || undefined,
      externalId: externalId || undefined,
      reference: reference || undefined,
      metadata,
    };
  }
}
