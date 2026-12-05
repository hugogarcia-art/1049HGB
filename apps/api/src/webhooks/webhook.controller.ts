import { Controller, ForbiddenException, Get, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { WebhookService } from './webhook.service';

@Controller('webhooks/whatsapp')
export class WebhookController {
  constructor(private readonly service: WebhookService) {}

  @Get()
  async verify(
    @Query() query: { 'hub.mode'?: string; 'hub.verify_token'?: string; 'hub.challenge'?: string },
    @Res() res: Response,
  ) {
    const challenge = await this.service.verification(query);
    if (!challenge) throw new ForbiddenException('Verificación de webhook inválida');
    res.type('text/plain').send(challenge);
  }

  @Post()
  async receive(@Req() req: Request, @Res() res: Response) {
    const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const signature = req.headers['x-hub-signature-256'];
    if (!await this.service.verifySignature(raw, Array.isArray(signature) ? signature[0] : signature)) {
      throw new ForbiddenException('Firma HMAC inválida');
    }
    // Meta requiere una respuesta rápida; el procesamiento se realiza antes de
    // responder para garantizar que la captura no se pierda.
    await this.service.process(raw);
    res.sendStatus(200);
  }
}
