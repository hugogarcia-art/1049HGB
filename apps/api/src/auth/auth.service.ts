import { Injectable, ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import {
  db,
  withPlatform,
  tenants,
  users,
  tenantMemberships,
  roles,
  userRoles,
  subscriptions,
} from '@sr/database';
import { registerSchema, loginSchema, type Role } from '@sr/shared';
import { signToken, type AuthUser } from './guards';

@Injectable()
export class AuthService {
  async register(input: unknown) {
    const data = registerSchema.parse(input);
    return withPlatform(async (tx) => {
      const existingTenant = await tx.select().from(tenants).where(eq(tenants.slug, data.slug)).limit(1);
      if (existingTenant.length) throw new ConflictException('El identificador de empresa ya estÃ¡ en uso');
      const existingUser = await tx.select().from(users).where(eq(users.email, data.email.toLowerCase())).limit(1);
      if (existingUser.length) throw new ConflictException('El correo ya estÃ¡ registrado');
      if (data.username) {
        const existingUsername = await tx.select().from(users).where(eq(users.username, data.username)).limit(1);
        if (existingUsername.length) throw new ConflictException('El nombre de usuario ya estÃ¡ en uso');
      }

      const [tenant] = await tx
        .insert(tenants)
        .values({ name: data.companyName, slug: data.slug })
        .returning();

      const [user] = await tx
        .insert(users)
        .values({
          tenantId: tenant.id,
          email: data.email.toLowerCase(),
          username: data.username ?? null,
          fullName: data.fullName,
          passwordHash: await bcrypt.hash(data.password, 12),
          isSuperAdmin: false,
        })
        .returning();

      await tx.insert(tenantMemberships).values({ tenantId: tenant.id, userId: user.id, roleKey: 'admin' });
      const adminRole = await tx.select().from(roles).where(eq(roles.key, 'admin')).limit(1);
      if (adminRole[0]) await tx.insert(userRoles).values({ userId: user.id, roleId: adminRole[0].id });
      await tx.insert(subscriptions).values({ tenantId: tenant.id, planKey: 'starter', status: 'trialing' });

      const authUser: AuthUser = {
        id: user.id,
        publicId: user.publicId ?? null,
        tenantId: tenant.id,
        email: user.email,
        username: user.username ?? null,
        role: 'admin',
        isSuperAdmin: false,
      };
      return { token: signToken(authUser), user: { ...authUser, fullName: user.fullName }, tenant };
    });
  }

  private async authenticate(input: unknown) {
    const data = loginSchema.parse(input);
    return withPlatform(async (tx) => {
      const identifier = data.identifier.trim();
      let user: any;
      if (/^\d+$/.test(identifier)) {
        const [row] = await tx.select().from(users).where(eq(users.publicId, Number(identifier))).limit(1);
        user = row;
      } else if (identifier.includes('@')) {
        const [row] = await tx
          .select({
            id: users.id,
            tenantId: users.tenantId,
            email: users.email,
            username: users.username,
            fullName: users.fullName,
            passwordHash: users.passwordHash,
            isSuperAdmin: users.isSuperAdmin,
            status: users.status,
          })
          .from(users)
          .where(eq(users.email, identifier.toLowerCase()))
          .limit(1);
        user = row;
      } else {
        const [row] = await tx
          .select({
            id: users.id,
            tenantId: users.tenantId,
            email: users.email,
            username: users.username,
            fullName: users.fullName,
            passwordHash: users.passwordHash,
            isSuperAdmin: users.isSuperAdmin,
            status: users.status,
          })
          .from(users)
          .where(eq(users.username, identifier))
          .limit(1);
        user = row;
      }
      if (!user || user.status !== 'active') throw new UnauthorizedException('Credenciales invÃ¡lidas');
      const ok = await bcrypt.compare(data.password, user.passwordHash);
      if (!ok) throw new UnauthorizedException('Credenciales invÃ¡lidas');

      let role: Role = 'agent';
      if (user.tenantId) {
        const membership = await tx
          .select()
          .from(tenantMemberships)
          .where(and(eq(tenantMemberships.tenantId, user.tenantId), eq(tenantMemberships.userId, user.id)))
          .limit(1);
        if (membership[0]) role = membership[0].roleKey as Role;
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
    });
  }

  async login(input: unknown) {
    return this.authenticate(input);
  }

  async adminLogin(input: unknown) {
    const result = await this.authenticate(input);
    if (!result.user.isSuperAdmin) {
      throw new UnauthorizedException('Acceso restringido a administradores de plataforma');
    }
    return result;
  }

  async me(user: AuthUser) {
    return withPlatform(async (tx) => {
      const [row] = await tx.select().from(users).where(eq(users.id, user.id)).limit(1);
      let tenant: { id: string; name: string; slug: string; currency: string } | null = null;
      if (row?.tenantId) {
        const [t] = await tx.select().from(tenants).where(eq(tenants.id, row.tenantId)).limit(1);
        if (t) tenant = { id: t.id, name: t.name, slug: t.slug, currency: t.currency };
      }
      return {
        ...user,
        fullName: row?.fullName ?? user.email,
        preferredCountry: row?.preferredCountry ?? 'BO',
        preferredCurrency: row?.preferredCurrency ?? 'BOB',
        preferredLanguage: row?.preferredLanguage ?? 'es',
        tenant,
      };
    });
  }

  async updatePreferences(userId: string, preferences: { preferredCountry?: string; preferredCurrency?: string; preferredLanguage?: string; fullName?: string; email?: string }) {
    return withPlatform(async (tx) => {
      const updateData: Record<string, unknown> = {};
      if (preferences.preferredCountry) updateData.preferredCountry = preferences.preferredCountry;
      if (preferences.preferredCurrency) updateData.preferredCurrency = preferences.preferredCurrency;
      if (preferences.preferredLanguage) updateData.preferredLanguage = preferences.preferredLanguage;
      if (preferences.fullName) updateData.fullName = preferences.fullName;
      if (preferences.email) updateData.email = preferences.email;
      updateData.updatedAt = new Date();
      const [updated] = await tx
        .update(users)
        .set(updateData)
        .where(eq(users.id, userId))
        .returning({
          preferredCountry: users.preferredCountry,
          preferredCurrency: users.preferredCurrency,
          preferredLanguage: users.preferredLanguage,
          fullName: users.fullName,
          email: users.email,
        });
      if (!updated) throw new NotFoundException('Usuario no encontrado');
      return updated;
    });
  }
}

