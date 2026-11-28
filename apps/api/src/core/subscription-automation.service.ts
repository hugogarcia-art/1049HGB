import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BillingService } from '../billing/billing.service';

@Injectable()
export class SubscriptionAutomationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SubscriptionAutomationService.name);
  private timer: NodeJS.Timeout | null = null;

  onModuleInit() {
    const enabled = (process.env.BILLING_AUTOMATION_ENABLED ?? 'true').toLowerCase() === 'true';
    if (!enabled) {
      this.logger.warn('Automatización de suscripciones deshabilitada por BILLING_AUTOMATION_ENABLED=false');
      return;
    }
    const intervalMs = Math.max(30_000, Number(process.env.BILLING_AUTOMATION_INTERVAL_MS ?? 60_000));
    this.timer = setInterval(() => void this.tick(), intervalMs);
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    try {
      const result = await this.billing.expireDueSubscriptions();
      if (result.expired > 0 || result.reminders > 0) {
        this.logger.log(`Ciclo de facturación: ${result.expired} vencidas, ${result.reminders} recordatorios`);
      }
    } catch (error) {
      this.logger.error(`Error en automatización de suscripciones: ${(error as Error).message}`);
    }
  }

  constructor(private readonly billing: BillingService) {}
}
