export interface PaymentProvider {
  readonly name: string;
  createCheckout(params: { tenantId: string; planKey: string; amount: number; currency: string; reference: string }): Promise<{ checkoutUrl: string; reference: string }>;
  verifyWebhook(payload: unknown): Promise<{ tenantId: string; planKey: string; status: 'paid' | 'failed' } | null>;
}

/** Proveedor genérico: redirige a una URL de checkout externa configurable. */
export class HostedCheckoutProvider implements PaymentProvider {
  readonly name = 'hosted';
  constructor(private readonly baseUrl: string) {}
  async createCheckout(params: { tenantId: string; planKey: string; amount: number; currency: string; reference: string }) {
    const url = `${this.baseUrl}?reference=${encodeURIComponent(params.reference)}&plan=${encodeURIComponent(params.planKey)}&amount=${params.amount}&currency=${params.currency}&tenant=${params.tenantId}`;
    return { checkoutUrl: url, reference: params.reference };
  }
  async verifyWebhook() { return null; }
}

/** Registro de proveedores disponibles. */
export const PAYMENT_PROVIDERS: Record<string, (config: Record<string, string>) => PaymentProvider> = {
  manual: () => new HostedCheckoutProvider('https://example.com/manual-checkout'),
  qr_simple: () => new HostedCheckoutProvider('https://example.com/qr-simple'),
  paypal: () => new HostedCheckoutProvider('https://www.paypal.com/checkout'),
  binance: () => new HostedCheckoutProvider('https://pay.binance.com'),
  oxxo: () => new HostedCheckoutProvider('https://example.com/oxxo'),
  mercadopago: () => new HostedCheckoutProvider('https://www.mercadopago.com/checkout'),
  card: () => new HostedCheckoutProvider('https://example.com/card-checkout'),
};