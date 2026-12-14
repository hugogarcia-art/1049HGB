import { Module } from '@nestjs/common';
import { AuthService } from './auth/auth.service';
import { OAuthAuthService } from './auth/oauth-auth.service';
import { AuthController } from './auth/auth.controller';
import { CrmService } from './core/crm.service';
import { CrmController } from './core/crm.controller';
import { WorkspaceService } from './core/workspace.service';
import { WorkspaceController } from './core/workspace.controller';
import { PaymentService } from './core/payment.service';
import { SubscriptionAutomationService } from './core/subscription-automation.service';
import { WebhookService } from './webhooks/webhook.service';
import { WebhookController } from './webhooks/webhook.controller';
import { HealthController } from './health/health.controller';
import { JobRunnerService } from './jobs/job-runner.service';
import { AiClassificationService } from './core/ai-classification.service';
import { BillingService } from './billing/billing.service';
import { BillingAiService } from './billing/billing-ai.service';
import { BillingProviders } from './billing/providers/registry';
import { QrBillingProvider } from './billing/providers/qr.provider';
import { PayPalBillingProvider } from './billing/providers/paypal.provider';
import { BinancePayBillingProvider } from './billing/providers/binance.provider';
import { StripeBillingProvider } from './billing/providers/stripe.provider';
import { BillingWebhookController } from './billing/billing-webhook.controller';
import { ReenAdsService } from './reenads/reenads.service';
import { ReenAdsController } from './reenads/reenads.controller';
import { ReenAdsPublicController } from './reenads/reenads-public.controller';
import { SocialModule } from './social/social.module';
import { ReenManagerModule } from './reenmanager/reenmanager.module';
import { WhatsappBulkModule } from './whatsapp/whatsapp-bulk.module';
import { FinanceController } from './finance/finance.controller';
import { FinanceService } from './finance/finance.service';
import { IntegrationsModule } from './integrations/integrations.module';
import { AiAgentModule } from './ai-agent/ai-agent.module';
import { ProductsModule } from './products/products.module';
import { AgentDashboardModule } from './agent-dashboard/agent-dashboard.module';

@Module({
  imports: [SocialModule, ReenManagerModule, WhatsappBulkModule, IntegrationsModule, AiAgentModule, ProductsModule, AgentDashboardModule],
  controllers: [AuthController, CrmController, WorkspaceController, WebhookController, BillingWebhookController, ReenAdsController, ReenAdsPublicController, FinanceController, HealthController],
  providers: [
    AuthService,
    OAuthAuthService,
    CrmService,
    WorkspaceService,
    WebhookService,
    JobRunnerService,
    AiClassificationService,
    PaymentService,
    SubscriptionAutomationService,
    BillingAiService,
    QrBillingProvider,
    PayPalBillingProvider,
    BinancePayBillingProvider,
    StripeBillingProvider,
    BillingProviders,
    BillingService,
    ReenAdsService,
    FinanceService,
  ],
})
export class AppModule {}
