import { Controller, Headers, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { BillingService } from './billing.service';

@Controller('webhooks/billing')
export class BillingWebhookController {
  constructor(private readonly billing: BillingService) {}

  @Post(':provider')
  async receive(
    @Param('provider') provider: string,
    @Req() req: Request,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.billing.handleWebhook(provider, raw.toString('utf8'), headers);
  }
}
