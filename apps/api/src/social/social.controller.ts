import { BadRequestException, Body, Controller, Get, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, CurrentUser, RolesGuard, requireTenant, type AuthUser } from '../auth/guards';
import { MetaSocialService } from './meta-social.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('social/meta')
export class SocialController {
  constructor(private readonly meta: MetaSocialService) {}

  @Get('connection')
  connection(@CurrentUser() user: AuthUser) {
    return this.meta.getConnection(requireTenant(user));
  }

  @Patch('connection')
  selectPage(@CurrentUser() user: AuthUser, @Body() body: { pageId?: string }) {
    if (typeof body?.pageId !== 'string') throw new BadRequestException('pageId es requerido');
    return this.meta.selectPage(requireTenant(user), body.pageId);
  }

  @Patch('ad-account')
  selectAdAccount(@CurrentUser() user: AuthUser, @Body() body: { adAccountId?: string }) {
    if (typeof body?.adAccountId !== 'string') throw new BadRequestException('adAccountId es requerido');
    return this.meta.selectAdAccount(requireTenant(user), body.adAccountId);
  }

  @Get('connect-url')
  connectUrl(@CurrentUser() user: AuthUser, @Query('redirectUri') redirectUri?: string) {
    const cfg = this.meta.config();
    if (!cfg.appId) return { configured: false, missing: ['META_APP_ID'], url: null };
    const state = Buffer.from(JSON.stringify({ tenantId: requireTenant(user), ts: Date.now() })).toString('base64url');
    const url = new URL(`https://www.facebook.com/${cfg.graphVersion}/dialog/oauth`);
    url.searchParams.set('client_id', cfg.appId);
    url.searchParams.set('redirect_uri', redirectUri || cfg.redirectUri);
    url.searchParams.set('state', state);
    url.searchParams.set('scope', 'pages_show_list,pages_read_engagement,pages_manage_posts,ads_management,ads_read,business_management,instagram_basic,instagram_content_publish');
    url.searchParams.set('response_type', 'code');
    return { configured: true, url: url.toString(), redirectUri: redirectUri || cfg.redirectUri };
  }

  @Post('exchange')
  exchange(@CurrentUser() user: AuthUser, @Body() body: { code?: string; redirectUri?: string }) {
    if (!body?.code) throw new Error('code es requerido');
    return this.meta.exchangeCodeForConnection(requireTenant(user), body.code, body.redirectUri);
  }

  @Post('disconnect')
  disconnect(@CurrentUser() user: AuthUser) {
    return this.meta.disconnect(requireTenant(user));
  }
}