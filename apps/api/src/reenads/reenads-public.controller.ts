import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ReenAdsService } from './reenads.service';

@Controller('reenads/public')
export class ReenAdsPublicController {
  constructor(private readonly reenads: ReenAdsService) {}

  @Get('pixel/:tenantSlug')
  getPixel(@Param('tenantSlug') tenantSlug: string, @Query('provider') provider?: string) {
    return this.reenads.getPublicPixel(tenantSlug, provider ?? 'meta');
  }

  @Get('media/:tenantId/:mediaId')
  async getMedia(
    @Param('tenantId') tenantId: string,
    @Param('mediaId') mediaId: string,
    @Query('token') token: string,
    @Res() res: Response,
  ) {
    const file = await this.reenads.getPublicMedia(tenantId, mediaId, token);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${file.filename.replace(/"/g, '')}"`);
    res.send(file.buffer);
  }
}
