import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { reenAdsGenerateSchema, reenAdsUpdateSchema } from '@sr/shared';
import { AuthGuard, CurrentUser, RolesGuard, requireTenant, type AuthUser } from '../auth/guards';
import { ReenAdsService } from './reenads.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('reenads')
export class ReenAdsController {
  constructor(private readonly reenads: ReenAdsService) {}

  @Get('pixel')
  getPixel(@CurrentUser() user: AuthUser) {
    return this.reenads.getPixelConfig(requireTenant(user));
  }

  @Put('pixel')
  savePixel(@CurrentUser() user: AuthUser, @Body() body: { provider?: string; pixelId?: string; pixelCode?: string; isActive?: boolean }) {
    return this.reenads.savePixelConfig(requireTenant(user), body ?? {});
  }

  @Get('campaigns')
  list(@CurrentUser() user: AuthUser) {
    return this.reenads.listCampaigns(requireTenant(user));
  }

  @Get('locations')
  searchLocations(@CurrentUser() user: AuthUser, @Query('q') query?: string) {
    if (!query || query.trim().length < 2) throw new BadRequestException('Escribe al menos 2 caracteres para buscar ubicaciones');
    return this.reenads.searchLocations(requireTenant(user), query.trim());
  }

  @Get('insights')
  insights(@CurrentUser() user: AuthUser, @Query('days') days?: string) {
    return this.reenads.insights(requireTenant(user), days ? Number(days) : 30);
  }

  @Get('campaigns/:id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.reenads.getCampaign(requireTenant(user), id);
  }

  @Patch('campaigns/:id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.reenads.updateCampaign(requireTenant(user), id, reenAdsUpdateSchema.parse(body ?? {}));
  }

  @Post('campaigns/generate')
  generate(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.reenads.generateCampaign(requireTenant(user), user.id, reenAdsGenerateSchema.parse(body ?? {}));
  }

  @Post('campaigns/:id/strategies')
  createStrategies(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { variantId?: string }) {
    return this.reenads.createStrategyDrafts(requireTenant(user), id, body?.variantId);
  }

  @Post('campaigns/:id/publish')
  publish(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { adAccountId?: string; pageId?: string; publishToMeta?: boolean; publishToPage?: boolean; strategyId?: string; variantId?: string },
  ) {
    return this.reenads.publishCampaign(requireTenant(user), id, body ?? {});
  }
}
