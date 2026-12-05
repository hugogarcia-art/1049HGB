import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Logger,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { oauthEmailVerificationSchema, userLocalePreferencesSchema } from '@sr/shared';
import { AuthService } from './auth.service';
import { OAuthAuthService, type OAuthProvider } from './oauth-auth.service';
import { CurrentUser, AuthGuard, type AuthUser } from './guards';
import { AuthRateLimitGuard } from './rate-limit';

const COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? 'sr_session';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly oauth: OAuthAuthService,
  ) {}

  private setCookie(res: Response, token: string) {
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: Number(process.env.SESSION_TTL_HOURS ?? 12) * 3600_000,
      path: '/',
    });
  }

  @Post('register')
  @UseGuards(AuthRateLimitGuard)
  async register(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.register(body);
    this.setCookie(res, result.token);
    return result;
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(body);
    this.setCookie(res, result.token);
    return result;
  }

  @Get('oauth/:provider/start')
  @UseGuards(AuthRateLimitGuard)
  oauthStart(
    @Param('provider') providerParam: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const provider = this.oauthProvider(providerParam);
    const state = randomBytes(32).toString('hex');
    const url = this.oauth.authorizationUrl(provider, state);
    res.cookie(this.stateCookieName(provider), state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: OAUTH_STATE_TTL_MS,
      path: `/api/auth/oauth/${provider}/callback`,
    });
    return { url };
  }

  @Get('oauth/:provider/callback')
  async oauthCallback(
    @Param('provider') providerParam: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') providerError: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    let provider: OAuthProvider;
    try {
      provider = this.oauthProvider(providerParam);
    } catch {
      return this.redirectToLogin(res, 'failed');
    }

    const cookieName = this.stateCookieName(provider);
    const cookieState = (req as any).cookies?.[cookieName];
    res.clearCookie(cookieName, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: `/api/auth/oauth/${provider}/callback`,
    });

    if (!this.matchesState(cookieState, state)) return this.redirectToLogin(res, 'state');
    if (providerError || !code) return this.redirectToLogin(res, 'cancelled');

    try {
      const result = await this.oauth.complete(provider, code);
      if (result.kind === 'verification_required') {
        const target = new URL('/login', this.webUrl());
        target.searchParams.set('oauth_challenge', result.challengeId);
        target.searchParams.set('oauth_provider', provider);
        return res.redirect(302, target.toString());
      }

      this.setCookie(res, result.session.token);
      return res.redirect(302, new URL('/dashboard', this.webUrl()).toString());
    } catch (error) {
      const serviceUnavailableMessage = error instanceof ServiceUnavailableException ? error.message : '';
      const reason =
        error instanceof NotFoundException ? 'account_required'
          : /configur|falta|faltan/i.test(serviceUnavailableMessage) ? 'setup'
            : error instanceof UnauthorizedException || error instanceof BadRequestException ? 'provider'
              : 'failed';
      this.logger.error(`OAuth callback failed for ${provider} (${reason})`, error instanceof Error ? error.stack : undefined);
      return this.redirectToLogin(res, reason);
    }
  }

  @Post('oauth/verify')
  @UseGuards(AuthRateLimitGuard)
  async verifyOAuthEmail(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const data = oauthEmailVerificationSchema.parse(body);
    const result = await this.oauth.verifyEmailCode(data.challengeId, data.code);
    this.setCookie(res, result.token);
    return { ok: true, user: result.user };
  }

  @Post('admin/login')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  async adminLogin(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.adminLogin(body);
    this.setCookie(res, result.token);
    return result;
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(COOKIE_NAME, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @Put('preferences')
  @UseGuards(AuthGuard)
  updatePreferences(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.auth.updatePreferences(user.id, userLocalePreferencesSchema.parse(body));
  }

  private oauthProvider(provider: string): OAuthProvider {
    if (provider === 'google' || provider === 'facebook') return provider;
    throw new BadRequestException('Proveedor OAuth no válido');
  }

  private stateCookieName(provider: OAuthProvider): string {
    return `sr_oauth_state_${provider}`;
  }

  private matchesState(cookieState: unknown, queryState: unknown): boolean {
    if (typeof cookieState !== 'string' || typeof queryState !== 'string') return false;
    const cookie = Buffer.from(cookieState);
    const query = Buffer.from(queryState);
    return cookie.length === query.length && timingSafeEqual(cookie, query);
  }

  private webUrl(): string {
    return (process.env.WEB_URL?.trim() || process.env.APP_PUBLIC_URL?.trim() || 'http://localhost:3000').replace(/\/+$/, '');
  }

  private redirectToLogin(res: Response, reason: string) {
    const target = new URL('/login', this.webUrl());
    target.searchParams.set('oauth_error', reason);
    return res.redirect(302, target.toString());
  }
}

export { AuthGuard };
export { AuthRateLimitGuard };
