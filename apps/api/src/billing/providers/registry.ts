import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { BillingProvider, BillingProviderKey, ProviderStatus } from '../billing.types';
import { QrBillingProvider } from './qr.provider';
import { PayPalBillingProvider } from './paypal.provider';
import { BinancePayBillingProvider } from './binance.provider';
import { StripeBillingProvider } from './stripe.provider';

const ALIASES: Record<string, BillingProviderKey> = {
  qr: 'qr',
  manual: 'qr',
  transferencia: 'qr',
  paypal: 'paypal',
  binance: 'binance',
  binance_pay: 'binance',
  'binance-pay': 'binance',
  card: 'card',
  tarjeta: 'card',
  stripe: 'card',
};

@Injectable()
export class BillingProviders {
  private readonly providers: BillingProvider[];

  constructor(qr: QrBillingProvider, paypal: PayPalBillingProvider, binance: BinancePayBillingProvider, stripe: StripeBillingProvider) {
    this.providers = [qr, paypal, binance, stripe];
  }

  normalize(key: string): BillingProviderKey {
    const normalized = ALIASES[String(key ?? '').trim().toLowerCase()];
    if (!normalized) throw new BadRequestException(`Medio de pago no soportado: ${key}`);
    return normalized;
  }

  get(key: string): BillingProvider {
    const normalized = this.normalize(key);
    const provider = this.providers.find((item) => item.key === normalized);
    if (!provider) throw new BadRequestException(`Medio de pago no soportado: ${key}`);
    return provider;
  }

  assertConfigured(provider: BillingProvider): void {
    if (provider.configured()) return;
    throw new ServiceUnavailableException(
      `${provider.label} no está configurado. Faltan: ${provider.missingConfig().join(', ')}`,
    );
  }

  status(): ProviderStatus[] {
    return this.providers.map((provider) => ({
      key: provider.key,
      label: provider.label,
      configured: provider.configured(),
      missing: provider.missingConfig(),
    }));
  }
}
