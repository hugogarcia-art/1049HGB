import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import type { Role } from '@sr/shared';

export interface AuthUser {
  id: string;
  publicId: number | null;
  tenantId: string | null;
  email: string;
  username: string | null;
  role: Role;
  isSuperAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      rawBody?: Buffer;
    }
  }
}

export const ROLES_KEY = 'required_roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

const secret = () => process.env.JWT_SECRET ?? '';

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, publicId: user.publicId, tenantId: user.tenantId, email: user.email, username: user.username, role: user.role, isSuperAdmin: user.isSuperAdmin },
    secret(),
    { expiresIn: Number(process.env.SESSION_TTL_HOURS ?? 12) * 3600 },
  );
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  const cookieName = process.env.SESSION_COOKIE_NAME ?? 'sr_session';
  const fromCookie = (req as any).cookies?.[cookieName];
  return typeof fromCookie === 'string' ? fromCookie : null;
}

/** El JWT guarda el identificador en `sub`, no en `id`. Normaliza el payload. */
export function toAuthUser(payload: jwt.JwtPayload | string): AuthUser {
  const data: Record<string, any> = typeof payload === 'string' ? {} : payload;
  const id = String(data.sub ?? data.id ?? '');
  if (!id) throw new UnauthorizedException('La sesión no contiene usuario');
  return {
    id,
    publicId: data.publicId != null ? Number(data.publicId) : null,
    tenantId: (data.tenantId as string | null) ?? null,
    email: String(data.email ?? ''),
    username: data.username ? String(data.username) : null,
    role: (data.role ?? 'agent') as Role,
    isSuperAdmin: Boolean(data.isSuperAdmin),
  };
}

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const token = extractToken(req);
    if (!token) throw new UnauthorizedException('Sesión requerida');
    try {
      req.user = toAuthUser(jwt.verify(token, secret()));
      return true;
    } catch {
      throw new UnauthorizedException('Sesión inválida o expirada');
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;
    const req = context.switchToHttp().getRequest<Request>();
    if (!req.user) throw new UnauthorizedException();
    if (req.user.isSuperAdmin) return true;
    if (!required.includes(req.user.role)) throw new ForbiddenException('Permisos insuficientes');
    return true;
  }
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.user) throw new UnauthorizedException();
  return req.user;
});

export function requireTenant(user: AuthUser): string {
  if (!user.tenantId) throw new ForbiddenException('La acción requiere un espacio de trabajo');
  return user.tenantId;
}
