import { Logger } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { withPlatform, plans, roles, permissions, users } from '@sr/database';

const logger = new Logger('Seed');

const DEFAULT_PLANS = [
  {
    key: 'starter',
    name: 'Starter',
    limits: { users: 2, contacts: 1000, phoneNumbers: 1, campaigns: 10, automations: 3, storageBytes: 1_000_000_000, ai: true },
    features: ['contacts', 'crm', 'campaigns', 'segments', 'dashboard'],
  },
  {
    key: 'professional',
    name: 'Professional',
    limits: { users: 5, contacts: 10000, phoneNumbers: 2, campaigns: 50, automations: 15, storageBytes: 10_000_000_000, ai: true },
    features: ['contacts', 'crm', 'campaigns', 'segments', 'dashboard', 'automations', 'analytics'],
  },
  {
    key: 'business',
    name: 'Business',
    limits: { users: 15, contacts: 50000, phoneNumbers: 5, campaigns: 250, automations: 100, storageBytes: 50_000_000_000, ai: true },
    features: ['contacts', 'crm', 'campaigns', 'segments', 'dashboard', 'automations', 'analytics', 'team'],
  },
  {
    key: 'enterprise',
    name: 'Enterprise',
    limits: { users: null, contacts: null, phoneNumbers: null, campaigns: null, automations: null, storageBytes: null, ai: true },
    features: ['contacts', 'crm', 'campaigns', 'segments', 'dashboard', 'automations', 'analytics', 'team', 'api'],
  },
];

const ROLE_PERMISSIONS: Record<string, string[]> = {
  superadmin: ['*'],
  admin: ['*'],
  supervisor: ['contacts.read', 'contacts.write', 'campaigns.read', 'campaigns.write', 'automations.read', 'analytics.read', 'team.read'],
  agent: ['contacts.read', 'contacts.write', 'campaigns.read', 'analytics.read'],
};

const PERMISSION_KEYS = [
  'contacts.read',
  'contacts.write',
  'campaigns.read',
  'campaigns.write',
  'automations.read',
  'automations.write',
  'analytics.read',
  'team.read',
  'billing.read',
  'whatsapp.manage',
];

export async function seed(): Promise<void> {
  await withPlatform(async (tx) => {
    for (const key of PERMISSION_KEYS) {
      const existing = await tx.select().from(permissions).where(eq(permissions.key, key)).limit(1);
      if (!existing.length) await tx.insert(permissions).values({ key, description: key });
    }
    for (const plan of DEFAULT_PLANS) {
      const existing = await tx.select().from(plans).where(eq(plans.key, plan.key)).limit(1);
      if (!existing.length) await tx.insert(plans).values({ ...plan, features: plan.features, limits: plan.limits });
    }
    for (const [key, perms] of Object.entries(ROLE_PERMISSIONS)) {
      const existing = await tx.select().from(roles).where(eq(roles.key, key)).limit(1);
      if (!existing.length) await tx.insert(roles).values({ key, name: key, permissions: perms });
    }

    const email = process.env.SEED_SUPERADMIN_EMAIL;
    const password = process.env.SEED_SUPERADMIN_PASSWORD;
    if (email && password) {
      const existing = await tx.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
      if (!existing.length) {
        await tx.insert(users).values({
          email: email.toLowerCase(),
          fullName: 'Superadministrador',
          passwordHash: await bcrypt.hash(password, 12),
          isSuperAdmin: true,
        });
        logger.log('Superadministrador creado');
      }
    } else {
      logger.warn('SEED_SUPERADMIN_EMAIL/PASSWORD no definidos: no se creó superadministrador');
    }
  });
}
