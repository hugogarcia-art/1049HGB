import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { paymentIntents, plans, roles, subscriptions, tenantMemberships, tenants, users, withPlatform, withTenant } from '@sr/database';
import { BillingService } from '../billing/billing.service';

@Injectable()
export class PaymentService {
  constructor(private readonly billing: BillingService) {}

  async createCheckout(tenantId: string, planKey: string, provider = 'qr', actorId?: string, email?: string) {
    return this.billing.createCheckout({ tenantId, planKey, provider, actorId, email });
  }

  async confirmPayment(tenantId: string, intentId: string, actorId?: string, note?: string) {
    const intent = await withTenant(tenantId, (tx) =>
      tx
        .select({ id: paymentIntents.id })
        .from(paymentIntents)
        .where(and(eq(paymentIntents.id, intentId), eq(paymentIntents.tenantId, tenantId)))
        .limit(1),
    );
    if (!intent.length) throw new NotFoundException('Intento de pago no encontrado');
    return this.billing.confirmPayment(intentId, actorId ?? 'manual', note);
  }

  async listPayments(tenantId: string) {
    return this.billing.listPayments({ tenantId });
  }

  async providers() {
    return this.billing.providersStatus();
  }

  async startCheckout(input: { planKey: string; email: string; password: string; fullName?: string; provider?: string }) {
    const valid = await withPlatform((tx) => tx.select().from(plans).where(eq(plans.key, input.planKey)).limit(1));
    if (!valid.length) throw new NotFoundException('Plan no encontrado');

    const { tenantId, userId } = await withPlatform(async (tx) => {
      let [user] = await tx.select().from(users).where(eq(users.email, input.email.toLowerCase())).limit(1);
      let tenantId: string;

      if (!user) {
        const slug =
          (input.fullName ?? input.email.split('@')[0]).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'empresa';
        const [tenant] = await tx
          .insert(tenants)
          .values({ name: input.fullName ?? 'Empresa', slug: `${slug}-${Date.now()}` })
          .returning();
        tenantId = tenant.id;
        [user] = await tx
          .insert(users)
          .values({
            tenantId,
            email: input.email.toLowerCase(),
            fullName: input.fullName ?? input.email,
            passwordHash: await bcrypt.hash(input.password, 12),
          })
          .returning();
        const adminRole = await tx.select().from(roles).where(eq(roles.key, 'admin')).limit(1);
        if (adminRole[0]) {
          await tx.insert(tenantMemberships).values({ tenantId, userId: user.id, roleKey: 'admin' }).onConflictDoNothing();
        }
        await tx.insert(subscriptions).values({ tenantId, planKey: 'starter', status: 'trialing' });
      } else {
        if (!user.tenantId) throw new BadRequestException('Usuario sin espacio de trabajo');
        tenantId = user.tenantId;
        const ok = await bcrypt.compare(input.password, user.passwordHash);
        if (!ok) throw new UnauthorizedException('Credenciales inválidas');
      }

      return { tenantId, userId: user.id };
    });

    const checkout = await this.billing.createCheckout({
      tenantId,
      planKey: input.planKey,
      provider: input.provider ?? 'qr',
      actorId: userId,
      email: input.email.toLowerCase(),
    });

    return {
      intentId: checkout.intent.id,
      email: input.email,
      planKey: input.planKey,
      provider: checkout.provider,
      providerLabel: checkout.providerLabel,
      checkoutUrl: checkout.payment.checkoutUrl ?? checkout.intent.checkoutUrl,
      qrDataUrl: checkout.payment.qrDataUrl ?? null,
      instructions: checkout.payment.instructions ?? [],
      intent: checkout.intent,
    };
  }

  async verifyCheckout(intentId: string, code?: string) {
    const intent = await withPlatform((tx) => tx.select().from(paymentIntents).where(eq(paymentIntents.id, intentId)).limit(1));
    const row = intent[0];
    if (!row) throw new NotFoundException('Intento de pago no encontrado');

    if (row.provider === 'qr') {
      if (!code || row.verificationCode !== code) throw new BadRequestException('Código de verificación inválido');
      const confirmed = await this.billing.confirmPayment(intentId, 'checkout-qr-verification', 'Verificado por código QR');
      return { ...confirmed, status: 'paid' };
    }

    if (row.status === 'paid') return row;
    throw new BadRequestException(
      'Este medio de pago se confirma automáticamente por webhook. Si ya pagaste, espera unos segundos o contacta al administrador.',
    );
  }
}
