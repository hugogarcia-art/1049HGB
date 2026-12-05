import { Module } from '@nestjs/common';
import { WorkspaceService } from '../core/workspace.service';
import { PaymentService } from '../core/payment.service';
import { BillingService } from '../billing/billing.service';
import { BillingAiService } from '../billing/billing-ai.service';
import { BillingProviders } from '../billing/providers/registry';
import { QrBillingProvider } from '../billing/providers/qr.provider';
import { PayPalBillingProvider } from '../billing/providers/paypal.provider';
import { BinancePayBillingProvider } from '../billing/providers/binance.provider';
import { StripeBillingProvider } from '../billing/providers/stripe.provider';
import { WhatsappBulkController } from './whatsapp-bulk.controller';
import { WhatsappBulkService } from './whatsapp-bulk.service';
import { IntegrationsModule } from '../integrations/integrations.module';

@Module({
  imports: [IntegrationsModule],
  controllers: [WhatsappBulkController],
  providers: [WhatsappBulkService, WorkspaceService, PaymentService, BillingAiService, QrBillingProvider, PayPalBillingProvider, BinancePayBillingProvider, StripeBillingProvider, BillingProviders, BillingService],
  exports: [WhatsappBulkService],
})
export class WhatsappBulkModule {}