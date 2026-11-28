import { BadRequestException, Injectable } from '@nestjs/common';
import QRCode from 'qrcode';
import type { BillingIntentInput, BillingProvider, CreatePaymentResult, HeaderMap, VerifiedPaymentEvent } from '../billing.types';
import { decimalString } from '../billing.utils';

/**
 * QR de cobro simple: no mueve dinero por sí solo. Genera un QR con la
 * referencia y el monto; un administrador verifica la transferencia y confirma
 * el pago. Es el único medio que funciona sin credenciales de pasarela.
 */
@Injectable()
export class QrBillingProvider implements BillingProvider {
  readonly key = 'qr' as const;
  readonly label = 'QR / transferencia';

  configured(): boolean {
    return Boolean(process.env.PAYMENT_QR_PAYLOAD?.trim());
  }

  missingConfig(): string[] {
    return this.configured() ? [] : ['PAYMENT_QR_PAYLOAD'];
  }

  private buildPayload(intent: BillingIntentInput): string {
    const template = process.env.PAYMENT_QR_PAYLOAD?.trim() ?? '';
    const values: Record<string, string> = {
      reference: intent.reference,
      amount: decimalString(intent.amount),
      currency: intent.currency,
      plan: intent.planKey,
      tenant: intent.tenantName,
      intent: intent.id,
    };

    if (template.includes('{')) {
      return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
    }

    if (/^https?:\/\//i.test(template)) {
      const separator = template.includes('?') ? '&' : '?';
      const params = new URLSearchParams({
        ref: intent.reference,
        amount: values.amount,
        currency: values.currency,
      });
      return `${template}${separator}${params.toString()}`;
    }

    // QR estático del comercio (por ejemplo, un QR bancario ya emitido).
    return template;
  }

  async createPayment(intent: BillingIntentInput): Promise<CreatePaymentResult> {
    const payload = this.buildPayload(intent);
    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 512,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    const bank = process.env.PAYMENT_QR_BANK_NAME?.trim();
    const account = process.env.PAYMENT_QR_ACCOUNT_NUMBER?.trim();
    const holder = process.env.PAYMENT_QR_ACCOUNT_NAME?.trim();

    return {
      qrDataUrl,
      metadata: { qrPayload: payload },
      instructions: [
        `Transfiere exactamente ${decimalString(intent.amount)} ${intent.currency}.`,
        `Usa como referencia: ${intent.reference}.`,
        ...(bank ? [`Banco: ${bank}.`] : []),
        ...(account ? [`Cuenta: ${account}.`] : []),
        ...(holder ? [`Titular: ${holder}.`] : []),
        'El pago quedará activo cuando un administrador verifique la transferencia.',
      ],
    };
  }

  async verifyWebhook(_rawBody: string, _headers: HeaderMap): Promise<VerifiedPaymentEvent> {
    throw new BadRequestException('El pago por QR se confirma desde el panel administrativo, no por webhook');
  }
}
