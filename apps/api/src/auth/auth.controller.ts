import { Body, Controller, Get, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser, AuthGuard, type AuthUser } from './guards';
import { AuthRateLimitGuard } from './rate-limit';

const COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? 'sr_session';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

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
}

export { AuthGuard };
export { AuthRateLimitGuard };
