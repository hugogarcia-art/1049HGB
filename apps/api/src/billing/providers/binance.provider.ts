import { randomBytes } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { BillingIntentInput, BillingProvider, CreatePaymentResult, HeaderMap, PaymentEventType, VerifiedPaymentEvent } from '../billing.types';
import { decimalString, headerValue, hmacSha256Hex, parseJson, readRate, resolveCharge, safeEqualHex, shortReference } from '../billing.utils';

@Injectable()
export class BinancePayBillingProvider implements BillingProvider {
  readonly key = 'binance' as const;
  readonly label = 'Binance Pay';

  configured(): boolean {
    return Boolean(
      process.env.BINANCE_PAY_API_KEY?.trim() &&
        process.env.BINANCE_PAY_API_SECRET?.trim() &&
        process.env.BINANCE_PAY_CERT_SN?.trim(),
    );
  }

  missingConfig(): string[] {
    const missing: string[] = [];
    if (!process.env.BINANCE_PAY_API_KEY?.trim()) missing.push('BINANCE_PAY_API_KEY');
    if (!process.env.BINANCE_PAY_API_SECRET?.trim()) missing.push('BINANCE_PAY_API_SECRET');
    if (!process.env.BINANCE_PAY_CERT_SN?.trim()) missing.push('BINANCE_PAY_CERT_SN');
    return missing;
  }

  private base(): string {
    return (process.env.BINANCE_PAY_BASE_URL ?? 'https://bpay.binanceapi.com').replace(/\/+$/, '');
  }

  private signature(secret: string, timestamp: string, nonce: string, body: string): string {
    return hmacSha256Hex(secret, `${timestamp}\n${nonce}\n${body}\n`).toUpperCase();
  }

  private charge(intent: BillingIntentInput) {
    try {
      return resolveCharge(
        intent.amount,
        intent.currency,
        process.env.BINANCE_PAY_CURRENCY?.trim() || 'USDT',
        readRate('BINANCE_PAY_FX_RATE'),
      );
    } catch (error) {
      throw new ServiceUnavailableException((error as Error).message);
    }
  }

  async createPayment(intent: BillingIntentInput): Promise<CreatePaymentResult> {
    const charge = this.charge(intent);
    const timestamp = Date.now().toString();
    const nonce = randomBytes(16).toString('hex');
    const body = JSON.stringify({
      env: { terminalType: 'WEB' },
      merchantTradeNo: shortReference(intent.reference, 32),
      orderAmount: decimalString(charge.amount),
      currency: charge.currency,
      description: intent.description.slice(0, 100),
      goods: {
        goodsType: '01',
        goodsCategory: 'Z000',
        referenceGoodsId: intent.planKey,
        goodsName: intent.planName.slice(0, 100),
      },
    });

    const response = await fetch(`${this.base()}/binancepay/openapi/v3/order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'BinancePay-Timestamp': timestamp,
        'BinancePay-Nonce': nonce,
        'BinancePay-Certificate-SN': process.env.BINANCE_PAY_CERT_SN ?? '',
        'BinancePay-Signature': this.signature(process.env.BINANCE_PAY_API_SECRET ?? '', timestamp, nonce, body),
      },
      body,
      signal: AbortSignal.timeout(20_000),
    });

    const json: any = await response.json().catch(() => ({}));
    if (!response.ok || (json.status && json.status !== 'SUCCESS') || (json.code && json.code !== '000000')) {
      const message = json.errorMessage ?? json.message ?? `Binance Pay respondió ${response.status}`;
      throw new ServiceUnavailableException(`Binance Pay: ${message}`);
    }

    const data = json.data ?? {};
    return {
      externalId: String(data.prepayId ?? data.transactionId ?? '') || undefined,
      checkoutUrl: data.universalUrl ?? data.checkoutUrl ?? data.deeplink,
      metadata: {
        binancePrepayId: data.prepayId,
        merchantTradeNo: shortReference(intent.reference, 32),
        chargeAmount: charge.amount,
        chargeCurrency: charge.currency,
      },
      instructions: [
        `Paga ${decimalString(charge.amount)} ${charge.currency} desde Binance Pay.`,
        'Conserva el comprobante. La suscripción se activa cuando Binance confirma el pago.',
      ],
    };
  }

  private mapStatus(status: string): PaymentEventType {
    const normalized = status.toUpperCase();
    if (normalized === 'PAY_SUCCESS') return 'paid';
    if (['PAY_FAIL', 'PAY_CLOSE', 'PAY_CLOSED', 'PAY_ERROR', 'PAY_EXPIRED'].includes(normalized)) return 'failed';
    if (['PAY_PENDING', 'PAY_CREATED', 'PAY_PROCESSING'].includes(normalized)) return 'pending';
    return 'ignored';
  }

  async verifyWebhook(rawBody: string, headers: HeaderMap): Promise<VerifiedPaymentEvent> {
    const secret = process.env.BINANCE_PAY_API_SECRET?.trim();
    if (!secret) throw new ServiceUnavailableException('BINANCE_PAY_API_SECRET no está configurado');

    const timestamp = headerValue(headers, 'binancepay-timestamp');
    const nonce = headerValue(headers, 'binancepay-nonce');
    const received = headerValue(headers, 'binancepay-signature');
    if (!timestamp || !nonce || !received) throw new Error('Faltan cabeceras de firma de Binance Pay');

    const expected = this.signature(secret, timestamp, nonce, rawBody);
    if (!safeEqualHex(expected, received)) throw new Error('La firma del webhook de Binance Pay no es válida');

    const event = parseJson<any>(rawBody);
    const data = typeof event.data === 'string' ? parseJson<any>(event.data) : event.data ?? {};
    const bizStatus = String(event.bizStatus ?? event.data?.bizStatus ?? '');
    const merchantTradeNo = String(data.merchantTradeNo ?? '');
    const transactionId = String(data.transactionId ?? event.transactionId ?? '');
    const prepayId = String(data.prepayId ?? event.prepayId ?? '');

    return {
      eventId: `${transactionId || merchantTradeNo}:${bizStatus || 'unknown'}`,
      type: this.mapStatus(bizStatus),
      externalId: prepayId || transactionId || undefined,
      reference: merchantTradeNo || undefined,
      metadata: {
        bizStatus,
        transactionId,
        prepayId,
        amount: data.totalFee ?? data.orderAmount,
        currency: data.currency,
      },
    };
  }
}
