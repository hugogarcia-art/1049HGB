export type BillingProviderKey = 'qr' | 'paypal' | 'binance' | 'card';

export type PaymentEventType = 'paid' | 'failed' | 'expired' | 'pending' | 'ignored';

export type HeaderMap = Record<string, string | string[] | undefined>;

export interface BillingIntentInput {
  id: string;
  tenantId: string;
  tenantName: string;
  planKey: string;
  planName: string;
  amount: number;
  currency: string;
  reference: string;
  description: string;
  email?: string;
}

export interface CreatePaymentResult {
  externalId?: string;
  checkoutUrl?: string;
  qrDataUrl?: string;
  instructions?: string[];
  metadata?: Record<string, unknown>;
}

export interface VerifiedPaymentEvent {
  eventId: string;
  type: PaymentEventType;
  intentId?: string;
  externalId?: string;
  reference?: string;
  metadata?: Record<string, unknown>;
}

export interface BillingProvider {
  readonly key: BillingProviderKey;
  readonly label: string;
  configured(): boolean;
  missingConfig(): string[];
  createPayment(intent: BillingIntentInput): Promise<CreatePaymentResult>;
  verifyWebhook(rawBody: string, headers: HeaderMap): Promise<VerifiedPaymentEvent>;
}

export interface ProviderStatus {
  key: BillingProviderKey;
  label: string;
  configured: boolean;
  missing: string[];
}
