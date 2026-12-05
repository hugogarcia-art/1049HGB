import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';
import {
  auditLogs,
  campaigns,
  contacts,
  paymentIntents,
  plans,
  subscriptions,
  tenants,
  webhookEvents,
  withPlatform,
  withTenant,
} from '@sr/database';
import type { BillingIntentInput, HeaderMap, VerifiedPaymentEvent } from './billing.types';
import { BillingProviders } from './providers/registry';
import { BillingAiService, assessChurnRisk, type BillingRiskContext, type RenewalMessage } from './billing-ai.service';
import { addDays, daysUntil, decimalString } from './billing.utils';

type Tx = any;
type PaymentIntentRow = typeof paymentIntents.$inferSelect;
type SubscriptionRow = typeof subscriptions.$inferSelect;

interface CreateCheckoutInput {
  tenantId: string;
  planKey: string;
  provider: string;
  actorId?: string;
  email?: string;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly providers: BillingProviders,
    private readonly ai: BillingAiService,
  ) {}

  providersStatus() {
    return this.providers.status();
  }

  private periodDays(): number {
    return Math.max(1, Number(process.env.BILLING_PERIOD_DAYS ?? 30));
  }

  private trialDays(): number {
    return Math.max(1, Number(process.env.TRIAL_DAYS ?? 14));
  }

  private graceDays(): number {
    return Math.max(0, Number(process.env.BILLING_GRACE_DAYS ?? 0));
  }

  private remindersEnabled(): boolean {
    return (process.env.BILLING_REMINDERS_ENABLED ?? 'true').toLowerCase() === 'true';
  }

  private async findPlan(tx: Tx, planKey: string) {
    const rows = await tx.select().from(plans).where(and(eq(plans.key, planKey), eq(plans.isActive, true))).limit(1);
    return rows[0] ?? null;
  }

  private async audit(
    tx: Tx,
    tenantId: string,
    actorId: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await tx.insert(auditLogs).values({
      tenantId,
      actorId: actorId ?? null,
      action,
      entity,
      entityId,
      metadata: metadata ?? {},
    });
  }

  /* --------------------------- Checkout ---------------------------- */

  async createCheckout(input: CreateCheckoutInput) {
    const provider = this.providers.get(input.provider);
    this.providers.assertConfigured(provider);

    const context = await withPlatform(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
      if (!tenant) throw new NotFoundException('Empresa no encontrada');
      const plan = await this.findPlan(tx, input.planKey);
      if (!plan) throw new NotFoundException('Plan no encontrado o inactivo');
      return { tenant, plan };
    });

    const amount = Number(context.plan.priceAmount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('El plan seleccionado no tiene un precio configurado');
    }

    const reference = `RW-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const [created] = await withTenant(input.tenantId, (tx) =>
      tx
        .insert(paymentIntents)
        .values({
          tenantId: input.tenantId,
          planKey: context.plan.key,
          amount: String(amount),
          currency: context.plan.currency ?? context.tenant.currency ?? 'BOB',
          provider: provider.key,
          status: 'pending',
          reference,
          metadata: { actorId: input.actorId ?? null, planName: context.plan.name },
        })
        .returning(),
    );

    const intentInput: BillingIntentInput = {
      id: created.id,
      tenantId: input.tenantId,
      tenantName: context.tenant.name,
      planKey: context.plan.key,
      planName: context.plan.name,
      amount,
      currency: created.currency,
      reference,
      description: `Suscripción ${context.plan.name} de ${context.tenant.name}`,
      email: input.email,
    };

    try {
      const payment = await provider.createPayment(intentInput);
      const [updated] = await withTenant(input.tenantId, (tx) =>
        tx
          .update(paymentIntents)
          .set({
            externalId: payment.externalId ?? null,
            checkoutUrl: payment.checkoutUrl ?? null,
            metadata: { ...(created.metadata ?? {}), ...(payment.metadata ?? {}) },
            updatedAt: new Date(),
          })
          .where(eq(paymentIntents.id, created.id))
          .returning(),
      );

      await withTenant(input.tenantId, (tx) =>
        this.audit(tx, input.tenantId, input.actorId ?? null, 'billing.checkout.created', 'payment_intents', created.id, {
          provider: provider.key,
          planKey: context.plan.key,
          amount,
          currency: created.currency,
        }),
      );

      return {
        intent: updated ?? created,
        provider: provider.key,
        providerLabel: provider.label,
        payment,
      };
    } catch (error) {
      const message = (error as Error).message;
      await withTenant(input.tenantId, (tx) =>
        tx
          .update(paymentIntents)
          .set({
            status: 'failed',
            metadata: { ...(created.metadata ?? {}), error: message },
            updatedAt: new Date(),
          })
          .where(eq(paymentIntents.id, created.id)),
      ).catch(() => undefined);
      await withTenant(input.tenantId, (tx) =>
        this.audit(tx, input.tenantId, input.actorId ?? null, 'billing.checkout.failed', 'payment_intents', created.id, {
          provider: provider.key,
          error: message,
        }),
      ).catch(() => undefined);
      throw error;
    }
  }

  /* --------------------------- Webhooks ---------------------------- */

  async handleWebhook(providerKey: string, rawBody: string, headers: HeaderMap) {
    const provider = this.providers.get(providerKey);
    this.providers.assertConfigured(provider);

    let event: VerifiedPaymentEvent;
    try {
      event = await provider.verifyWebhook(rawBody, headers);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new UnauthorizedException(`Webhook no verificado: ${(error as Error).message}`);
    }

    if (event.type === 'ignored') return { ok: true, ignored: true, provider: provider.key };

    const eventKey = `${provider.key}:${event.eventId}`;
    return withPlatform(async (tx) => {
      const inserted = await tx
        .insert(webhookEvents)
        .values({
          eventKey,
          eventType: `payment.${event.type}`,
          payload: { provider: provider.key, event } as Record<string, unknown>,
        })
        .onConflictDoNothing()
        .returning();

      if (!inserted.length) return { ok: true, duplicate: true, provider: provider.key };

      const intent = await this.findIntent(tx, provider.key, event);
      if (!intent) {
        await tx
          .update(webhookEvents)
          .set({ processedAt: new Date(), error: 'Intento de pago no encontrado para el evento' })
          .where(eq(webhookEvents.eventKey, eventKey));
        this.logger.warn(`Webhook ${eventKey} sin intento de pago asociado`);
        return { ok: true, ignored: true, provider: provider.key };
      }

      if (event.type === 'paid') await this.markPaidTx(tx, intent, event, provider.key);
      if (event.type === 'failed' || event.type === 'expired') await this.markFailedTx(tx, intent, event, provider.key);

      await tx
        .update(webhookEvents)
        .set({ tenantId: intent.tenantId, processedAt: new Date(), error: null })
        .where(eq(webhookEvents.eventKey, eventKey));

      return { ok: true, status: event.type, intentId: intent.id, tenantId: intent.tenantId };
    });
  }

  private async findIntent(tx: Tx, providerKey: string, event: VerifiedPaymentEvent): Promise<PaymentIntentRow | null> {
    if (event.intentId) {
      const rows = await tx
        .select()
        .from(paymentIntents)
        .where(and(eq(paymentIntents.id, event.intentId), eq(paymentIntents.provider, providerKey)))
        .limit(1);
      if (rows[0]) return rows[0];
    }
    if (event.externalId) {
      const rows = await tx
        .select()
        .from(paymentIntents)
        .where(and(eq(paymentIntents.externalId, event.externalId), eq(paymentIntents.provider, providerKey)))
        .limit(1);
      if (rows[0]) return rows[0];
    }
    if (event.reference) {
      const rows = await tx
        .select()
        .from(paymentIntents)
        .where(and(eq(paymentIntents.reference, event.reference), eq(paymentIntents.provider, providerKey)))
        .limit(1);
      if (rows[0]) return rows[0];
    }
    return null;
  }

  private async markPaidTx(tx: Tx, intent: PaymentIntentRow, event: VerifiedPaymentEvent, providerKey: string): Promise<PaymentIntentRow> {
    if (intent.status === 'paid') return intent;
    const now = new Date();
    const [updated] = await tx
      .update(paymentIntents)
      .set({
        status: 'paid',
        paidAt: now,
        externalId: event.externalId ?? intent.externalId,
        metadata: { ...(intent.metadata ?? {}), ...(event.metadata ?? {}), webhookEventId: event.eventId },
        updatedAt: now,
      })
      .where(eq(paymentIntents.id, intent.id))
      .returning();

    const [existing] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, intent.tenantId)).limit(1);
    const anchor = existing?.currentPeriodEnd && existing.currentPeriodEnd.getTime() > now.getTime() ? existing.currentPeriodEnd : now;
    const periodEnd = addDays(anchor, this.periodDays());
    const periodStart = existing?.currentPeriodEnd && existing.currentPeriodEnd.getTime() > now.getTime()
      ? existing.currentPeriodStart ?? now
      : now;

    if (existing) {
      await tx
        .update(subscriptions)
        .set({
          planKey: intent.planKey,
          status: 'active',
          provider: providerKey,
          externalId: event.externalId ?? existing.externalId,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          updatedAt: now,
        })
        .where(eq(subscriptions.id, existing.id));
    } else {
      await tx.insert(subscriptions).values({
        tenantId: intent.tenantId,
        planKey: intent.planKey,
        status: 'active',
        provider: providerKey,
        externalId: event.externalId ?? null,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      });
    }

    await tx.update(tenants).set({ status: 'active', updatedAt: now }).where(eq(tenants.id, intent.tenantId));
    await this.audit(tx, intent.tenantId, null, 'billing.payment.paid', 'payment_intents', intent.id, {
      provider: providerKey,
      planKey: intent.planKey,
      amount: Number(intent.amount),
      currency: intent.currency,
      externalId: event.externalId ?? null,
      webhookEventId: event.eventId,
    });
    await this.audit(tx, intent.tenantId, null, 'subscription.activated', 'subscriptions', existing?.id ?? null, {
      planKey: intent.planKey,
      currentPeriodEnd: periodEnd.toISOString(),
      source: 'payment',
    });

    return updated ?? intent;
  }

  private async markFailedTx(tx: Tx, intent: PaymentIntentRow, event: VerifiedPaymentEvent, providerKey: string): Promise<void> {
    if (intent.status === 'paid') return;
    const now = new Date();
    await tx
      .update(paymentIntents)
      .set({
        status: event.type === 'expired' ? 'expired' : 'failed',
        metadata: { ...(intent.metadata ?? {}), ...(event.metadata ?? {}), failure: event.type },
        updatedAt: now,
      })
      .where(eq(paymentIntents.id, intent.id));
    await this.audit(tx, intent.tenantId, null, `billing.payment.${event.type}`, 'payment_intents', intent.id, {
      provider: providerKey,
      webhookEventId: event.eventId,
    });
  }

  async confirmPayment(intentId: string, actorId: string, note?: string) {
    return withPlatform(async (tx) => {
      const [intent] = await tx.select().from(paymentIntents).where(eq(paymentIntents.id, intentId)).limit(1);
      if (!intent) throw new NotFoundException('Intento de pago no encontrado');
      if (intent.status === 'paid') return intent;
      const updated = await this.markPaidTx(
        tx,
        intent,
        {
          eventId: `manual:${intent.id}:${Date.now()}`,
          type: 'paid',
          metadata: { confirmedBy: actorId, note: note ?? null, source: 'manual-confirmation' },
        },
        intent.provider,
      );
      await this.audit(tx, intent.tenantId, actorId, 'billing.payment.confirmed_manually', 'payment_intents', intent.id, {
        note: note ?? null,
      });
      return updated;
    });
  }

  /* ------------------------ Ciclo de vida -------------------------- */

  async expireDueSubscriptions(): Promise<{ expired: number; reminders: number }> {
    const now = new Date();
    const graceCutoff = new Date(now.getTime() - this.graceDays() * 24 * 60 * 60 * 1000);
    const trialCutoff = new Date(now.getTime() - this.trialDays() * 24 * 60 * 60 * 1000);
    const reminderCandidates: Array<{ tenantId: string; tenantName: string; planName: string; amount: number; currency: string; dueDate: Date | null; daysLeft: number | null; reference: string }> = [];

    const expired = await withPlatform(async (tx) => {
      const due = await tx
        .select()
        .from(subscriptions)
        .where(
          and(
            inArray(subscriptions.status, ['active', 'trialing']),
            isNotNull(subscriptions.currentPeriodEnd),
            lt(subscriptions.currentPeriodEnd, graceCutoff),
          ),
        );

      const trialDue = await tx
        .select()
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.status, 'trialing'),
            isNull(subscriptions.currentPeriodEnd),
            lt(subscriptions.createdAt, trialCutoff),
          ),
        );

      const all = [...due, ...trialDue];
      for (const subscription of all) {
        await this.suspendTx(tx, subscription.tenantId, 'expired', 'subscription.expired', {
          periodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
          source: 'lifecycle',
        });
      }

      if (this.remindersEnabled()) {
        const soon = await tx
          .select()
          .from(subscriptions)
          .where(
            and(
              inArray(subscriptions.status, ['active', 'trialing']),
              isNotNull(subscriptions.currentPeriodEnd),
              gte(subscriptions.currentPeriodEnd, now),
              lte(subscriptions.currentPeriodEnd, addDays(now, 3)),
            ),
          );

        for (const subscription of soon) {
          const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, subscription.tenantId)).limit(1);
          if (!tenant) continue;
          const plan = await this.findPlan(tx, subscription.planKey);
          const recent = await tx
            .select({ id: auditLogs.id })
            .from(auditLogs)
            .where(
              and(
                eq(auditLogs.tenantId, subscription.tenantId),
                eq(auditLogs.action, 'billing.reminder.generated'),
                gte(auditLogs.createdAt, addDays(now, -1)),
              ),
            )
            .limit(1);
          if (recent.length) continue;

          const [pending] = await tx
            .select()
            .from(paymentIntents)
            .where(and(eq(paymentIntents.tenantId, subscription.tenantId), eq(paymentIntents.status, 'pending')))
            .orderBy(desc(paymentIntents.createdAt))
            .limit(1);

          reminderCandidates.push({
            tenantId: subscription.tenantId,
            tenantName: tenant.name,
            planName: plan?.name ?? subscription.planKey,
            amount: Number(plan?.priceAmount ?? 0),
            currency: plan?.currency ?? tenant.currency ?? 'BOB',
            dueDate: subscription.currentPeriodEnd,
            daysLeft: daysUntil(subscription.currentPeriodEnd, now),
            reference: pending?.reference ?? `RENOVACION-${subscription.tenantId.slice(0, 8).toUpperCase()}`,
          });
        }
      }

      return all.length;
    });

    let reminders = 0;
    for (const candidate of reminderCandidates) {
      try {
        const generated = await this.ai.generateRenewalMessage(candidate.tenantId, {
          tenantName: candidate.tenantName,
          planName: candidate.planName,
          amount: candidate.amount,
          currency: candidate.currency,
          dueDate: candidate.dueDate,
          daysLeft: candidate.daysLeft,
          reference: candidate.reference,
          expired: false,
        });
        await withPlatform((tx) =>
          this.audit(tx, candidate.tenantId, null, 'billing.reminder.generated', 'subscriptions', null, {
            message: generated.message,
            source: generated.source,
            daysLeft: candidate.daysLeft,
            dueDate: candidate.dueDate?.toISOString() ?? null,
            channel: 'draft',
          }),
        );
        reminders += 1;
      } catch (error) {
        this.logger.warn(`No se pudo generar recordatorio para ${candidate.tenantId}: ${(error as Error).message}`);
      }
    }

    if (expired > 0) this.logger.log(`${expired} suscripción(es) vencida(s) suspendida(s)`);
    return { expired, reminders };
  }

  private async suspendTx(
    tx: Tx,
    tenantId: string,
    status: string,
    action: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    const now = new Date();
    await tx.update(tenants).set({ status: 'suspended', updatedAt: now }).where(eq(tenants.id, tenantId));
    await tx.update(subscriptions).set({ status, updatedAt: now }).where(eq(subscriptions.tenantId, tenantId));
    await this.audit(tx, tenantId, null, action, 'tenants', tenantId, metadata);
  }

  /* ------------------------- Administración ------------------------ */

  async overview() {
    return withPlatform(async (tx) => {
      const tenantRows = await tx.select().from(tenants).limit(2000);
      const subscriptionRows = await tx.select().from(subscriptions).limit(5000);
      const planRows = await tx.select().from(plans).limit(200);
      const intents = await tx.select().from(paymentIntents).orderBy(desc(paymentIntents.createdAt)).limit(1000);

      const planMap = new Map(planRows.map((plan: any) => [plan.key, plan]));
      const tenantMap = new Map(tenantRows.map((tenant: any) => [tenant.id, tenant]));
      const now = new Date();
      const in30Days = addDays(now, -30);
      const in7Days = addDays(now, 7);

      let activeSubscriptions = 0;
      let trialing = 0;
      let expiredSubscriptions = 0;
      let suspendedTenants = 0;
      let expiringSoon = 0;
      let mrr = 0;

      for (const tenant of tenantRows) {
        if (tenant.status === 'suspended') suspendedTenants += 1;
      }
      for (const subscription of subscriptionRows) {
        if (subscription.status === 'active') {
          activeSubscriptions += 1;
          const plan = planMap.get(subscription.planKey) as any;
          mrr += Number(plan?.priceAmount ?? 0);
        }
        if (subscription.status === 'trialing') trialing += 1;
        if (subscription.status === 'expired') expiredSubscriptions += 1;
        if (
          ['active', 'trialing'].includes(subscription.status) &&
          subscription.currentPeriodEnd &&
          subscription.currentPeriodEnd >= now &&
          subscription.currentPeriodEnd <= in7Days
        ) {
          expiringSoon += 1;
        }
      }

      const paid = intents.filter((intent: any) => intent.status === 'paid');
      const collectedLast30 = paid
        .filter((intent: any) => intent.paidAt && intent.paidAt >= in30Days)
        .reduce((sum: number, intent: any) => sum + Number(intent.amount), 0);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const collectedThisMonth = paid
        .filter((intent: any) => intent.paidAt && intent.paidAt >= monthStart)
        .reduce((sum: number, intent: any) => sum + Number(intent.amount), 0);
      const planDistribution: Record<string, number> = {};
      for (const subscription of subscriptionRows) {
        const key = subscription.planKey ?? 'starter';
        planDistribution[key] = (planDistribution[key] ?? 0) + 1;
      }

      return {
        tenants: {
          total: tenantRows.length,
          active: tenantRows.filter((tenant: any) => tenant.status === 'active').length,
          suspended: suspendedTenants,
          newThisMonth: tenantRows.filter((tenant: any) => new Date(tenant.createdAt) >= monthStart).length,
        },
        subscriptions: {
          total: subscriptionRows.length,
          active: activeSubscriptions,
          trialing,
          expired: expiredSubscriptions,
          expiringSoon,
        },
        revenue: {
          mrr,
          collectedLast30,
          collectedThisMonth,
          total: paid.reduce((sum: number, intent: any) => sum + Number(intent.amount), 0),
          thisMonth: collectedThisMonth,
          currency: planRows[0]?.currency ?? 'BOB',
          paidCount: paid.length,
          pendingCount: intents.filter((intent: any) => intent.status === 'pending').length,
        },
        planDistribution,
        recentPayments: intents.slice(0, 20).map((intent: any) => ({
          ...intent,
          tenantName: (tenantMap.get(intent.tenantId) as any)?.name ?? null,
        })),
        expiringSoonList: subscriptionRows
          .filter(
            (subscription: any) =>
              ['active', 'trialing'].includes(subscription.status) &&
              subscription.currentPeriodEnd &&
              subscription.currentPeriodEnd >= now &&
              subscription.currentPeriodEnd <= in7Days,
          )
          .sort((a: any, b: any) => a.currentPeriodEnd.getTime() - b.currentPeriodEnd.getTime())
          .slice(0, 20)
          .map((subscription: any) => ({
            tenantId: subscription.tenantId,
            tenantName: (tenantMap.get(subscription.tenantId) as any)?.name ?? null,
            planKey: subscription.planKey,
            currentPeriodEnd: subscription.currentPeriodEnd,
            daysLeft: daysUntil(subscription.currentPeriodEnd, now),
          })),
        providers: this.providers.status(),
        generatedAt: now.toISOString(),
      };
    });
  }

  async listTenantsBilling() {
    return withPlatform(async (tx) => {
      const tenantRows = await tx.select().from(tenants).orderBy(desc(tenants.createdAt)).limit(1000);
      const subscriptionRows = await tx.select().from(subscriptions).limit(5000);
      const planRows = await tx.select().from(plans).limit(200);
      const paymentRows = await tx.select().from(paymentIntents).orderBy(desc(paymentIntents.createdAt)).limit(5000);
      const contactCounts = await tx
        .select({ tenantId: contacts.tenantId, value: count() })
        .from(contacts)
        .groupBy(contacts.tenantId);

      const planMap = new Map(planRows.map((plan: any) => [plan.key, plan]));
      const subMap = new Map(subscriptionRows.map((subscription: any) => [subscription.tenantId, subscription]));
      const contactMap = new Map(contactCounts.map((row: any) => [row.tenantId, Number(row.value)]));
      const lastPaymentMap = new Map<string, any>();
      for (const payment of paymentRows) {
        if (!lastPaymentMap.has(payment.tenantId)) lastPaymentMap.set(payment.tenantId, payment);
      }

      const now = new Date();
      return tenantRows.map((tenant: any) => {
        const subscription = subMap.get(tenant.id) as SubscriptionRow | undefined;
        const plan = subscription ? planMap.get(subscription.planKey) : undefined;
        const lastPayment = lastPaymentMap.get(tenant.id);
        return {
          ...tenant,
          subscription: subscription ?? null,
          plan: plan
            ? {
                key: (plan as any).key,
                name: (plan as any).name,
                priceAmount: (plan as any).priceAmount,
                currency: (plan as any).currency,
              }
            : null,
          lastPayment: lastPayment ?? null,
          contacts: contactMap.get(tenant.id) ?? 0,
          daysLeft: daysUntil(subscription?.currentPeriodEnd ?? null, now),
        };
      });
    });
  }

  async listPayments(filters: { tenantId?: string; status?: string; provider?: string; limit?: number } = {}) {
    return withPlatform(async (tx) => {
      const conditions: any[] = [];
      if (filters.tenantId) conditions.push(eq(paymentIntents.tenantId, filters.tenantId));
      if (filters.status) conditions.push(eq(paymentIntents.status, filters.status));
      if (filters.provider) conditions.push(eq(paymentIntents.provider, this.providers.normalize(filters.provider)));
      const rows = await tx
        .select()
        .from(paymentIntents)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(paymentIntents.createdAt))
        .limit(Math.min(500, Math.max(1, filters.limit ?? 200)));
      const tenantRows = await tx.select({ id: tenants.id, name: tenants.name }).from(tenants).limit(2000);
      const tenantMap = new Map(tenantRows.map((tenant: any) => [tenant.id, tenant.name]));
      return rows.map((row: any) => ({ ...row, tenantName: tenantMap.get(row.tenantId) ?? null }));
    });
  }

  async tenantBilling(tenantId: string) {
    return withPlatform(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant) throw new NotFoundException('Empresa no encontrada');
      const [subscription] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId)).limit(1);
      const allPlans = await tx.select().from(plans).where(eq(plans.isActive, true)).limit(200);
      const plan = subscription ? allPlans.find((p: any) => p.key === subscription.planKey) ?? null : allPlans[0] ?? null;
      const payments = await tx
        .select()
        .from(paymentIntents)
        .where(eq(paymentIntents.tenantId, tenantId))
        .orderBy(desc(paymentIntents.createdAt))
        .limit(20);
      const [contactCount] = await tx.select({ value: count() }).from(contacts).where(eq(contacts.tenantId, tenantId));
      const [campaignCount] = await tx.select({ value: count() }).from(campaigns).where(eq(campaigns.tenantId, tenantId));
      const limits = ((plan as any)?.limits ?? {}) as Record<string, number | null>;
      return {
        tenant,
        subscription: subscription ?? { planKey: plan?.key ?? 'starter', status: 'trialing' },
        plan: plan
          ? {
              key: (plan as any).key,
              name: (plan as any).name,
              priceAmount: (plan as any).priceAmount,
              currency: (plan as any).currency,
              limits: (plan as any).limits,
              features: (plan as any).features,
            }
          : null,
        availablePlans: allPlans.map((p: any) => ({ key: p.key, name: p.name, features: p.features, currency: p.currency, priceAmount: p.priceAmount })),
        usage: {
          contacts: Number(contactCount?.value ?? 0),
          campaigns: Number(campaignCount?.value ?? 0),
        },
        limits,
        daysLeft: daysUntil(subscription?.currentPeriodEnd ?? null),
        periodDays: this.periodDays(),
        graceDays: this.graceDays(),
        payments,
        providers: this.providers.status(),
      };
    });
  }

  async activateTenant(tenantId: string, days: number | undefined, actorId: string, action = 'subscription.activated') {
    const period = Math.min(3650, Math.max(1, days ?? this.periodDays()));
    return withPlatform(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant) throw new NotFoundException('Empresa no encontrada');
      const [subscription] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId)).limit(1);
      const now = new Date();
      const anchor = subscription?.currentPeriodEnd && subscription.currentPeriodEnd.getTime() > now.getTime() ? subscription.currentPeriodEnd : now;
      const periodEnd = addDays(anchor, period);
      const periodStart = subscription?.currentPeriodEnd && subscription.currentPeriodEnd.getTime() > now.getTime()
        ? subscription.currentPeriodStart ?? now
        : now;

      if (subscription) {
        await tx
          .update(subscriptions)
          .set({ status: 'active', currentPeriodStart: periodStart, currentPeriodEnd: periodEnd, updatedAt: now })
          .where(eq(subscriptions.id, subscription.id));
      } else {
        await tx.insert(subscriptions).values({
          tenantId,
          planKey: 'starter',
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        });
      }
      await tx.update(tenants).set({ status: 'active', updatedAt: now }).where(eq(tenants.id, tenantId));
      await this.audit(tx, tenantId, actorId, action, 'subscriptions', subscription?.id ?? null, {
        days: period,
        currentPeriodEnd: periodEnd.toISOString(),
      });
      return { tenantId, status: 'active', currentPeriodEnd: periodEnd };
    });
  }

  async suspendTenant(tenantId: string, actorId: string, reason?: string) {
    return withPlatform(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant) throw new NotFoundException('Empresa no encontrada');
      await this.suspendTx(tx, tenantId, 'suspended', 'subscription.suspended', { reason: reason ?? null, actorId });
      return { tenantId, status: 'suspended' };
    });
  }

  async bulkActivate(tenantIds: string[], days: number | undefined, actorId: string) {
    const unique = [...new Set(tenantIds)].slice(0, 500);
    if (!unique.length) throw new BadRequestException('No se enviaron empresas');
    const period = Math.min(3650, Math.max(1, days ?? this.periodDays()));
    return withPlatform(async (tx) => {
      const now = new Date();
      let activated = 0;
      for (const tenantId of unique) {
        const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
        if (!tenant) continue;
        const [subscription] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId)).limit(1);
        const anchor = subscription?.currentPeriodEnd && subscription.currentPeriodEnd.getTime() > now.getTime() ? subscription.currentPeriodEnd : now;
        const periodEnd = addDays(anchor, period);
        if (subscription) {
          await tx
            .update(subscriptions)
            .set({ status: 'active', currentPeriodStart: now, currentPeriodEnd: periodEnd, updatedAt: now })
            .where(eq(subscriptions.id, subscription.id));
        } else {
          await tx.insert(subscriptions).values({
            tenantId,
            planKey: 'starter',
            status: 'active',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          });
        }
        await tx.update(tenants).set({ status: 'active', updatedAt: now }).where(eq(tenants.id, tenantId));
        await this.audit(tx, tenantId, actorId, 'subscription.bulk_activated', 'subscriptions', subscription?.id ?? null, {
          days: period,
          currentPeriodEnd: periodEnd.toISOString(),
        });
        activated += 1;
      }
      return { activated, requested: unique.length, days: period };
    });
  }

  /* ----------------------------- IA -------------------------------- */

  private async riskContext(tx: Tx, tenantId: string): Promise<{ tenant: any; subscription: SubscriptionRow | null; plan: any; context: BillingRiskContext; payments: any[] }> {
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!tenant) throw new NotFoundException('Empresa no encontrada');
    const [subscription] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId)).limit(1);
    const plan = subscription ? await this.findPlan(tx, subscription.planKey) : null;
    const payments = await tx
      .select()
      .from(paymentIntents)
      .where(eq(paymentIntents.tenantId, tenantId))
      .orderBy(desc(paymentIntents.createdAt))
      .limit(10);
    const [contactCount] = await tx.select({ value: count() }).from(contacts).where(eq(contacts.tenantId, tenantId));
    const [campaignCount] = await tx.select({ value: count() }).from(campaigns).where(eq(campaigns.tenantId, tenantId));
    const lastPayment = payments[0] ?? null;
    const totalPaid = payments.filter((payment: any) => payment.status === 'paid').reduce((sum: number, payment: any) => sum + Number(payment.amount), 0);

    const context: BillingRiskContext = {
      tenantName: tenant.name,
      planName: plan?.name ?? subscription?.planKey ?? 'starter',
      subscriptionStatus: subscription?.status ?? 'none',
      daysLeft: daysUntil(subscription?.currentPeriodEnd ?? null),
      lastPaymentStatus: lastPayment?.status ?? null,
      lastPaymentAt: lastPayment?.paidAt ?? lastPayment?.createdAt ?? null,
      contacts: Number(contactCount?.value ?? 0),
      campaigns: Number(campaignCount?.value ?? 0),
      totalPaid,
    };
    return { tenant, subscription: subscription ?? null, plan, context, payments };
  }

  async risk(tenantId: string) {
    const { tenant, subscription, plan, context, payments } = await withPlatform((tx) => this.riskContext(tx, tenantId));
    const assessment = await this.ai.explainRisk(tenantId, context);
    return {
      tenant: { id: tenant.id, name: tenant.name, status: tenant.status },
      subscription: subscription
        ? {
            status: subscription.status,
            planKey: subscription.planKey,
            currentPeriodStart: subscription.currentPeriodStart,
            currentPeriodEnd: subscription.currentPeriodEnd,
          }
        : null,
      plan: plan ? { key: plan.key, name: plan.name, priceAmount: plan.priceAmount, currency: plan.currency } : null,
      payments: payments.slice(0, 3),
      ...assessment,
      deterministic: assessChurnRisk(context),
    };
  }

  async reminder(tenantId: string): Promise<RenewalMessage & { tenantId: string; dueDate: Date | null; daysLeft: number | null }> {
    const { tenant, subscription, plan, context, payments } = await withPlatform((tx) => this.riskContext(tx, tenantId));
    const pending = payments.find((payment: any) => payment.status === 'pending');
    const dueDate = subscription?.currentPeriodEnd ?? null;
    const reference = pending?.reference ?? `RENOVACION-${tenantId.slice(0, 8).toUpperCase()}`;
    const generated = await this.ai.generateRenewalMessage(tenantId, {
      tenantName: tenant.name,
      planName: plan?.name ?? subscription?.planKey ?? 'starter',
      amount: Number(plan?.priceAmount ?? 0),
      currency: plan?.currency ?? tenant.currency ?? 'BOB',
      dueDate,
      daysLeft: context.daysLeft,
      reference,
      expired: ['expired', 'suspended'].includes(subscription?.status ?? ''),
    });
    await withPlatform((tx) =>
      this.audit(tx, tenantId, null, 'billing.reminder.generated', 'subscriptions', subscription?.id ?? null, {
        message: generated.message,
        source: generated.source,
        daysLeft: context.daysLeft,
        dueDate: dueDate?.toISOString() ?? null,
        channel: 'draft',
      }),
    );
    return { ...generated, tenantId, dueDate, daysLeft: context.daysLeft };
  }
}
