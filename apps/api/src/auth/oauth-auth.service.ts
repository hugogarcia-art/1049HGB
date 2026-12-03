import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { and, eq, lte } from 'drizzle-orm';
import {
  authEmailChallenges,
  oauthIdentities,
  tenantMemberships,
  type Transaction,
  users,
  withPlatform,
} from '@sr/database';
import type { Role } from '@sr/shared';
import { signToken, type AuthUser } from './guards';

export type OAuthProvider = 'google' | 'facebook';

type ProviderProfile = {
  subject: string;
  email: string;
  fullName: string;
};

type LoginSession = {
  token: string;
  user: AuthUser & { fullName: string };
};

type OAuthCompletion =
  | { kind: 'authenticated'; session: LoginSession }
  | { kind: 'verification_required'; challengeId: string; email: string };

const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const MAX_EMAIL_CODE_ATTEMPTS = 5;

@Injectable()
export class OAuthAuthService {
  private readonly logger = new Logger(OAuthAuthService.name);

  authorizationUrl(provider: OAuthProvider, state: string): string {
    const redirectUri = this.redirectUri(provider);
    if (provider === 'google') {
      const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
      if (!clientId || !process.env.GOOGLE_CLIENT_SECRET?.trim()) {
        throw new ServiceUnavailableException('Faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET en el servidor');
      }
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account',
      }).toString();
      return url.toString();
    }

    const appId = process.env.FACEBOOK_APP_ID?.trim() || process.env.META_APP_ID?.trim() || '';
    const appSecret = process.env.FACEBOOK_APP_SECRET?.trim() || process.env.META_APP_SECRET?.trim() || '';
    if (!appId || !appSecret) {
      throw new ServiceUnavailableException('Faltan FACEBOOK_APP_ID/FACEBOOK_APP_SECRET (o META_APP_ID/META_APP_SECRET)');
    }
    const version = process.env.META_GRAPH_VERSION?.trim() || 'v27.0';
    const url = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
    url.search = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'email,public_profile',
      state,
    }).toString();
    return url.toString();
  }

  async complete(provider: OAuthProvider, code: string): Promise<OAuthCompletion> {
    const redirectUri = this.redirectUri(provider);
    const profile = await this.getProviderProfile(provider, code, redirectUri);
    const result = await withPlatform(async (tx) => {
      const [identity] = await tx
        .select()
        .from(oauthIdentities)
        .where(and(eq(oauthIdentities.provider, provider), eq(oauthIdentities.providerSubject, profile.subject)))
        .limit(1);

      if (identity) {
        const [user] = await tx.select().from(users).where(eq(users.id, identity.userId)).limit(1);
        if (!user || user.status !== 'active') throw new UnauthorizedException('La cuenta está desactivada');
        return { kind: 'authenticated' as const, session: await this.createSession(tx, user) };
      }

      const [user] = await tx.select().from(users).where(eq(users.email, profile.email)).limit(1);
      if (!user || user.status !== 'active') {
        throw new NotFoundException('No hay una cuenta activa registrada con ese correo');
      }
      if (!process.env.RESEND_API_KEY?.trim() || !process.env.AUTH_EMAIL_FROM?.trim()) {
        throw new ServiceUnavailableException('Falta configurar Resend (RESEND_API_KEY y AUTH_EMAIL_FROM) para verificar el correo');
      }

      const challengeId = randomUUID();
      const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
      const codeHash = this.hashEmailCode(challengeId, code);
      const now = new Date();
      await tx.delete(authEmailChallenges).where(lte(authEmailChallenges.expiresAt, now));
      await tx.insert(authEmailChallenges).values({
        id: challengeId,
        userId: user.id,
        provider,
        providerSubject: profile.subject,
        email: profile.email,
        fullName: profile.fullName,
        codeHash,
        expiresAt: new Date(now.getTime() + EMAIL_CODE_TTL_MS),
      });

      return {
        kind: 'verification_required' as const,
        challengeId,
        email: profile.email,
        code,
      };
    });

    if (result.kind === 'verification_required') {
      try {
        await this.sendVerificationCode(result.email, result.code);
      } catch (error) {
        await withPlatform((tx) =>
          tx.delete(authEmailChallenges).where(eq(authEmailChallenges.id, result.challengeId)),
        );
        throw error;
      }
      return { kind: result.kind, challengeId: result.challengeId, email: result.email };
    }
    return result;
  }

  async verifyEmailCode(challengeId: string, code: string): Promise<LoginSession> {
    if (!/^[0-9]{6}$/.test(code)) throw new BadRequestException('El código debe tener 6 dígitos');

    const outcome = await withPlatform(async (tx) => {
      const [challenge] = await tx
        .select()
        .from(authEmailChallenges)
        .where(eq(authEmailChallenges.id, challengeId))
        .for('update')
        .limit(1);
      const now = new Date();
      if (
        !challenge ||
        challenge.consumedAt ||
        challenge.expiresAt.getTime() <= now.getTime() ||
        challenge.attempts >= MAX_EMAIL_CODE_ATTEMPTS
      ) {
        return { kind: 'invalid' as const };
      }

      const actualHash = Buffer.from(this.hashEmailCode(challenge.id, code), 'hex');
      const expectedHash = Buffer.from(challenge.codeHash, 'hex');
      if (actualHash.length !== expectedHash.length || !timingSafeEqual(actualHash, expectedHash)) {
        await tx
          .update(authEmailChallenges)
          .set({ attempts: challenge.attempts + 1, updatedAt: now })
          .where(eq(authEmailChallenges.id, challenge.id));
        return { kind: 'invalid' as const };
      }

      const [user] = await tx.select().from(users).where(eq(users.id, challenge.userId)).limit(1);
      if (!user || user.status !== 'active') return { kind: 'invalid' as const };

      const [subjectIdentity] = await tx
        .select()
        .from(oauthIdentities)
        .where(and(
          eq(oauthIdentities.provider, challenge.provider),
          eq(oauthIdentities.providerSubject, challenge.providerSubject),
        ))
        .limit(1);
      const [userIdentity] = await tx
        .select()
        .from(oauthIdentities)
        .where(and(eq(oauthIdentities.provider, challenge.provider), eq(oauthIdentities.userId, user.id)))
        .limit(1);
      if (
        (subjectIdentity && subjectIdentity.userId !== user.id) ||
        (userIdentity && userIdentity.providerSubject !== challenge.providerSubject)
      ) {
        await tx
          .update(authEmailChallenges)
          .set({ consumedAt: now, updatedAt: now })
          .where(eq(authEmailChallenges.id, challenge.id));
        return { kind: 'conflict' as const };
      }

      if (!subjectIdentity) {
        await tx
          .insert(oauthIdentities)
          .values({
            userId: user.id,
            provider: challenge.provider,
            providerSubject: challenge.providerSubject,
            email: challenge.email,
          })
          .onConflictDoNothing();
      }

      const [linkedIdentity] = await tx
        .select()
        .from(oauthIdentities)
        .where(and(
          eq(oauthIdentities.provider, challenge.provider),
          eq(oauthIdentities.providerSubject, challenge.providerSubject),
        ))
        .limit(1);
      if (!linkedIdentity || linkedIdentity.userId !== user.id) {
        return { kind: 'conflict' as const };
      }

      await tx
        .update(authEmailChallenges)
        .set({ consumedAt: now, updatedAt: now })
        .where(eq(authEmailChallenges.id, challenge.id));
      return { kind: 'verified' as const, session: await this.createSession(tx, user) };
    });

    if (outcome.kind === 'invalid') throw new UnauthorizedException('El código es inválido o expiró');
    if (outcome.kind === 'conflict') throw new ConflictException('Esta cuenta de proveedor ya está vinculada a otro usuario');
    return outcome.session;
  }

  private redirectUri(provider: OAuthProvider): string {
    const webUrl = (process.env.WEB_URL?.trim() || process.env.APP_PUBLIC_URL?.trim() || '').replace(/\/+$/, '');
    if (!webUrl) throw new ServiceUnavailableException('WEB_URL no está configurado en el servidor');
    return `${webUrl}/api/auth/oauth/${provider}/callback`;
  }

  private async getProviderProfile(
    provider: OAuthProvider,
    code: string,
    redirectUri: string,
  ): Promise<ProviderProfile> {
    if (provider === 'google') {
      const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
      const tokens = await this.requestJson(
        'https://oauth2.googleapis.com/token',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }),
        },
        'Google',
      );
      const accessToken = tokens.access_token;
      if (typeof accessToken !== 'string') {
        throw new UnauthorizedException('Google no devolvió un token de acceso válido');
      }
      const profile = await this.requestJson(
        'https://openidconnect.googleapis.com/v1/userinfo',
        { headers: { Authorization: `Bearer ${accessToken}` } },
        'Google',
      );
      if (profile.email_verified !== true && profile.email_verified !== 'true') {
        throw new UnauthorizedException('Google no confirmó que el correo esté verificado');
      }
      return this.normalizeProfile(profile.sub, profile.email, profile.name);
    }

    const appId = process.env.FACEBOOK_APP_ID?.trim() || process.env.META_APP_ID?.trim() || '';
    const appSecret = process.env.FACEBOOK_APP_SECRET?.trim() || process.env.META_APP_SECRET?.trim() || '';
    const version = process.env.META_GRAPH_VERSION?.trim() || 'v27.0';
    const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
    tokenUrl.search = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    }).toString();
    const tokens = await this.requestJson(tokenUrl.toString(), {}, 'Facebook');
    const accessToken = tokens.access_token;
    if (typeof accessToken !== 'string') {
      throw new UnauthorizedException('Facebook no devolvió un token de acceso válido');
    }
    const profileUrl = new URL(`https://graph.facebook.com/${version}/me`);
    profileUrl.search = new URLSearchParams({
      fields: 'id,name,email',
      access_token: accessToken,
    }).toString();
    const profile = await this.requestJson(profileUrl.toString(), {}, 'Facebook');
    return this.normalizeProfile(profile.id, profile.email, profile.name);
  }

  private normalizeProfile(subject: unknown, email: unknown, fullName: unknown): ProviderProfile {
    if (typeof subject !== 'string' || !subject || typeof email !== 'string' || !email.includes('@')) {
      throw new UnauthorizedException('El proveedor no devolvió un identificador y correo válidos');
    }
    return {
      subject,
      email: email.trim().toLowerCase(),
      fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim().slice(0, 160) : email.trim(),
    };
  }

  private async requestJson(url: string, init: RequestInit, providerName: string): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new ServiceUnavailableException(`No se pudo contactar con ${providerName}. Inténtalo de nuevo.`);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ServiceUnavailableException(`${providerName} devolvió una respuesta inválida`);
    }
    if (!response.ok) {
      throw new UnauthorizedException(`${providerName} rechazó la autorización; vuelve a iniciar sesión`);
    }
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      throw new ServiceUnavailableException(`${providerName} devolvió una respuesta inválida`);
    }
    return payload as Record<string, unknown>;
  }

  private async sendVerificationCode(email: string, code: string): Promise<void> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.AUTH_EMAIL_FROM?.trim();
    if (!apiKey || !from) throw new ServiceUnavailableException('Falta configurar el envío de correo con Resend');

    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: 'Tu código de verificación de ReenWhats',
          text: `Tu código de verificación es ${code}. Caduca en 10 minutos. Si no iniciaste este proceso, ignora este correo.`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableException('No se pudo enviar el código por correo. Inténtalo de nuevo.');
    }
    if (!response.ok) {
      this.logger.error(`Resend rechazó el correo de verificación (HTTP ${response.status})`);
      throw new ServiceUnavailableException('Resend no pudo enviar el código. Revisa el remitente configurado.');
    }
  }

  private hashEmailCode(challengeId: string, code: string): string {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new ServiceUnavailableException('JWT_SECRET no está configurado en el servidor');
    return createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex');
  }

  private async createSession(tx: Transaction, user: typeof users.$inferSelect): Promise<LoginSession> {
    let role: Role = 'agent';
    if (user.tenantId) {
      const [membership] = await tx
        .select()
        .from(tenantMemberships)
        .where(and(eq(tenantMemberships.tenantId, user.tenantId), eq(tenantMemberships.userId, user.id)))
        .limit(1);
      if (membership) role = membership.roleKey as Role;
    }

    await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    const authUser: AuthUser = {
      id: user.id,
      publicId: user.publicId ?? null,
      tenantId: user.tenantId,
      email: user.email,
      username: user.username ?? null,
      role: user.isSuperAdmin ? 'superadmin' : role,
      isSuperAdmin: user.isSuperAdmin,
    };
    return { token: signToken(authUser), user: { ...authUser, fullName: user.fullName } };
  }
}
