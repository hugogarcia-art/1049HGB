import { Injectable } from '@nestjs/common';

interface SaleStat {
  totalPedidos: number;
  ventasConfirmadas: number;
  pedidosPendientes: number;
  qrGenerados: number;
  pagosFallidos: number;
}

interface ActiveConversation {
  id: string;
  phone: string;
  state: string;
  product?: string;
  createdAt: Date;
  lastMessage: string;
}

@Injectable()
export class AgentDashboardService {
  private saleContexts = new Map<string, { state: string; intent: any; startedAt: Date }>();

  async registerSaleContext(key: string, state: string, intent: any, startedAt: Date) {
    this.saleContexts.set(key, { state, intent, startedAt });
  }

  async getStats(): Promise<any> {
    const contexts = Array.from(this.saleContexts.values());

    const totalPedidos = contexts.length;
    const ventasConfirmadas = contexts.filter(
      (c) => c.state === 'sale_completed'
    ).length;
    const pedidosPendientes = contexts.filter(
      (c) => c.state === 'qr_generated'
    ).length;
    const qrGenerados = contexts.filter(
      (c) => c.state === 'qr_generated'
    ).length;
    const pagosFallidos = contexts.filter(
      (c) => c.state === 'sale_failed'
    ).length;

    return {
      totalPedidos,
      ventasConfirmadas,
      pedidosPendientes,
      qrGenerados,
      pagosFallidos,
    };
  }

  async getActiveConversations(): Promise<any> {
    const contexts = Array.from(this.saleContexts.values())
      .filter((c) => c.state !== 'idle' && c.state !== 'sale_failed')
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());

    return contexts.slice(0, 20).map((ctx) => ({
      id: Array.from(this.saleContexts.keys()).find(
        (k) => this.saleContexts.get(k) === ctx
      ) || 'unknown',
      phone: ctx.intent?.customerPhone || '+58XXXXXXXXXX',
      state: ctx.state,
      product: ctx.intent?.productName,
      createdAt: ctx.startedAt,
      lastMessage: 'Última actividad',
    }));
  }
}