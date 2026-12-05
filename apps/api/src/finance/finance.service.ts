import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import {
  adCampaigns,
  contacts,
  financialSettings,
  financialTransactions,
  sales,
  withTenant,
} from '@sr/database';
import { AMERICAN_CURRENCY_CODES } from '@sr/shared';

type CurrencyCode = typeof AMERICAN_CURRENCY_CODES[number];

type TransactionInput = {
  type: 'income' | 'expense';
  category: 'sale_payment' | 'product_cost' | 'shipping' | 'advertising' | 'other';
  amount: number;
  currency: CurrencyCode;
  status: 'pending' | 'paid';
  contactId?: string;
  saleId?: string;
  adCampaignId?: string;
  note?: string;
  occurredAt?: string;
};

@Injectable()
export class FinanceService {
  async summary(tenantId: string, requestedDays = 30, currency: CurrencyCode = 'BOB') {
    const days = Math.min(365, Math.max(1, Math.floor(requestedDays)));
    const since = new Date(Date.now() - days * 86_400_000);

    return withTenant(tenantId, async (tx) => {
      const [settings] = await tx.select().from(financialSettings).where(eq(financialSettings.tenantId, tenantId)).limit(1);
      const salesRows = await tx
        .select({
          id: sales.id,
          contactId: sales.contactId,
          amount: sales.amount,
          currency: sales.currency,
          soldAt: sales.soldAt,
          contactName: contacts.name,
          phoneE164: contacts.phoneE164,
          city: contacts.city,
          gender: contacts.gender,
          contactCreatedAt: contacts.createdAt,
        })
        .from(sales)
        .leftJoin(contacts, and(eq(contacts.id, sales.contactId), eq(contacts.tenantId, tenantId)))
        .where(and(eq(sales.tenantId, tenantId), eq(sales.currency, currency)));
      const transactions = await tx
        .select()
        .from(financialTransactions)
        .where(and(eq(financialTransactions.tenantId, tenantId), eq(financialTransactions.currency, currency)));

      const periodSales = salesRows.filter((sale: any) => new Date(sale.soldAt).getTime() >= since.getTime());
      const periodTransactions = transactions.filter((entry: any) => new Date(entry.occurredAt).getTime() >= since.getTime());
      const income = periodTransactions.filter((entry: any) => entry.type === 'income');
      const expenses = periodTransactions.filter((entry: any) => entry.type === 'expense');
      const received = sum(income.filter((entry: any) => entry.status === 'paid'));
      const pendingPayments = sum(income.filter((entry: any) => entry.status === 'pending'));
      const expensesTotal = sum(expenses);
      const paidExpenses = sum(expenses.filter((entry: any) => entry.status === 'paid'));

      const capitalSince = settings?.asOf ? new Date(settings.asOf).getTime() : 0;
      const capitalTransactions = transactions.filter((entry: any) => new Date(entry.occurredAt).getTime() >= capitalSince);
      const capitalIn = sum(capitalTransactions.filter((entry: any) => entry.type === 'income' && entry.status === 'paid'));
      const capitalOut = sum(capitalTransactions.filter((entry: any) => entry.type === 'expense' && entry.status === 'paid'));
      const openingCurrency = settings?.currency ?? 'BOB';
      const openingIncluded = openingCurrency.toUpperCase() === currency;
      const openingCapital = Number(settings?.openingCapital ?? 0);

      const expensesByCategory = Object.fromEntries(
        ['product_cost', 'shipping', 'advertising', 'other'].map((category) => [
          category,
          round(sum(expenses.filter((entry: any) => entry.category === category))),
        ]),
      );
      const cityMap = new Map<string, { count: number; revenue: number }>();
      const genderMap = new Map<string, { count: number; revenue: number }>();
      const weekdayMap = new Map<string, { count: number; revenue: number }>();
      const buyerMap = new Map<string, { contactId: string; name: string | null; phone: string | null; count: number; revenue: number }>();
      let totalDaysToPurchase = 0;
      let purchasesWithContactDate = 0;

      for (const sale of periodSales as any[]) {
        const amount = Number(sale.amount);
        const city = sale.city?.trim() || 'Sin ciudad';
        addAggregate(cityMap, city, amount);
        addAggregate(genderMap, sale.gender || 'not_reported', amount);
        addAggregate(weekdayMap, weekdayInBolivia(sale.soldAt), amount);

        if (sale.contactId) {
          const buyer = buyerMap.get(sale.contactId) ?? {
            contactId: sale.contactId,
            name: sale.contactName,
            phone: sale.phoneE164,
            count: 0,
            revenue: 0,
          };
          buyer.count += 1;
          buyer.revenue += amount;
          buyerMap.set(sale.contactId, buyer);
        }

        if (sale.contactCreatedAt) {
          totalDaysToPurchase += Math.max(0, (new Date(sale.soldAt).getTime() - new Date(sale.contactCreatedAt).getTime()) / 86_400_000);
          purchasesWithContactDate += 1;
        }
      }

      const byRevenue = (map: Map<string, { count: number; revenue: number }>) =>
        [...map.entries()]
          .map(([label, value]) => ({ label, count: value.count, revenue: round(value.revenue) }))
          .sort((a, b) => b.revenue - a.revenue);

      return {
        currency,
        periodDays: days,
        sales: {
          count: periodSales.length,
          revenue: round(sum(periodSales)),
          averageDaysToPurchase: purchasesWithContactDate ? round(totalDaysToPurchase / purchasesWithContactDate) : null,
          byCity: byRevenue(cityMap),
          byGender: byRevenue(genderMap),
          byWeekday: byRevenue(weekdayMap),
          topBuyers: [...buyerMap.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10).map((buyer) => ({
            ...buyer,
            revenue: round(buyer.revenue),
          })),
        },
        payments: {
          received: round(received),
          pending: round(pendingPayments),
          entries: income.length,
        },
        expenses: {
          total: round(expensesTotal),
          paid: round(paidExpenses),
          pending: round(expensesTotal - paidExpenses),
          byCategory: expensesByCategory,
        },
        netProfit: round(received - expensesTotal),
        capital: {
          opening: openingCapital,
          openingCurrency,
          openingIncluded,
          asOf: settings?.asOf ?? null,
          available: round((openingIncluded ? openingCapital : 0) + capitalIn - capitalOut),
        },
        transactions: periodTransactions
          .slice()
          .sort((a: any, b: any) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
          .slice(0, 20),
      };
    });
  }

  async listOptions(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const recentSales = await tx
        .select({ id: sales.id, amount: sales.amount, currency: sales.currency, soldAt: sales.soldAt, name: contacts.name, phoneE164: contacts.phoneE164 })
        .from(sales)
        .leftJoin(contacts, and(eq(contacts.id, sales.contactId), eq(contacts.tenantId, tenantId)))
        .where(eq(sales.tenantId, tenantId))
        .orderBy(desc(sales.soldAt))
        .limit(100);
      const campaigns = await tx
        .select({ id: adCampaigns.id, name: adCampaigns.name, status: adCampaigns.status })
        .from(adCampaigns)
        .where(eq(adCampaigns.tenantId, tenantId))
        .orderBy(desc(adCampaigns.createdAt))
        .limit(100);
      return { sales: recentSales, campaigns };
    });
  }

  async listTransactions(tenantId: string) {
    return withTenant(tenantId, (tx) =>
      tx.select().from(financialTransactions).where(eq(financialTransactions.tenantId, tenantId))
        .orderBy(desc(financialTransactions.occurredAt)).limit(100),
    );
  }

  async saveSettings(tenantId: string, input: { openingCapital: number; asOf: string }) {
    return withTenant(tenantId, async (tx) => {
      const [settings] = await tx
        .insert(financialSettings)
        .values({
          tenantId,
          openingCapital: String(input.openingCapital),
          currency: 'BOB',
          asOf: new Date(input.asOf),
        })
        .onConflictDoUpdate({
          target: financialSettings.tenantId,
          set: {
            openingCapital: String(input.openingCapital),
            currency: 'BOB',
            asOf: new Date(input.asOf),
            updatedAt: new Date(),
          },
        })
        .returning();
      return settings;
    });
  }

  async createTransaction(tenantId: string, input: TransactionInput, actorId: string) {
    return withTenant(tenantId, async (tx) => {
      let contactId = input.contactId ?? null;
      if (input.saleId) {
        const [sale] = await tx.select().from(sales).where(and(eq(sales.id, input.saleId), eq(sales.tenantId, tenantId))).limit(1);
        if (!sale) throw new NotFoundException('Venta no encontrada');
        if (contactId && sale.contactId !== contactId) throw new BadRequestException('La venta no pertenece al contacto seleccionado');
        contactId = sale.contactId;
      }
      if (contactId) {
        const [contact] = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.id, contactId), eq(contacts.tenantId, tenantId))).limit(1);
        if (!contact) throw new NotFoundException('Contacto no encontrado');
      }
      if (input.adCampaignId) {
        const [campaign] = await tx.select({ id: adCampaigns.id }).from(adCampaigns).where(and(eq(adCampaigns.id, input.adCampaignId), eq(adCampaigns.tenantId, tenantId))).limit(1);
        if (!campaign) throw new NotFoundException('Campaña publicitaria no encontrada');
      }
      const [created] = await tx
        .insert(financialTransactions)
        .values({
          tenantId,
          type: input.type,
          category: input.category,
          amount: String(input.amount),
          currency: input.currency,
          status: input.status,
          contactId,
          saleId: input.saleId ?? null,
          adCampaignId: input.adCampaignId ?? null,
          note: input.note ?? null,
          occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
          createdBy: actorId,
        })
        .returning();
      return created;
    });
  }
}

function sum(rows: Array<{ amount: unknown }>) {
  return rows.reduce((total, row) => total + Number(row.amount ?? 0), 0);
}

function round(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function addAggregate(map: Map<string, { count: number; revenue: number }>, key: string, amount: number) {
  const entry = map.get(key) ?? { count: 0, revenue: 0 };
  entry.count += 1;
  entry.revenue += amount;
  map.set(key, entry);
}

function weekdayInBolivia(value: Date | string) {
  return new Intl.DateTimeFormat('es-BO', { weekday: 'long', timeZone: 'America/La_Paz' }).format(new Date(value));
}
