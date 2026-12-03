import { beforeEach, describe, expect, it, vi } from 'vitest';

type MockConnection = {
  id: string;
  tenantId: string;
  provider: string;
  status: string;
  adAccounts: Array<{ id: string; accountId: string }>;
  selectedAdAccountId?: string;
  accessTokenEncrypted?: string;
  metadata?: Record<string, unknown> | null;
  updatedAt?: Date;
};

const state = vi.hoisted(() => ({ connection: null as MockConnection | null }));

vi.mock('@sr/database', () => ({
  socialConnections: { id: 'id', tenantId: 'tenantId', provider: 'provider' },
  withTenant: async (_tenantId: string, callback: (tx: any) => Promise<unknown>) => callback({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => state.connection ? [state.connection] : [],
        }),
      }),
    }),
    update: () => ({
      set: (values: Partial<MockConnection>) => {
        if (state.connection) Object.assign(state.connection, values);
        return {
          where: () => ({
            returning: async () => state.connection ? [state.connection] : [],
          }),
        };
      },
    }),
  }),
}));

vi.mock('drizzle-orm', () => ({
  and: (...conditions: unknown[]) => conditions,
  eq: (column: unknown, value: unknown) => [column, value],
}));

import { MetaSocialService } from './meta-social.service';

describe('MetaSocialService.selectAdAccount', () => {
  beforeEach(() => {
    state.connection = {
      id: 'connection-1',
      tenantId: 'tenant-1',
      provider: 'meta',
      status: 'connected',
      adAccounts: [{ id: 'act_12345', accountId: '12345' }],
      accessTokenEncrypted: 'encrypted-token',
      metadata: {},
    };
  });

  it('persists an account from the connection and returns sanitized credentials', async () => {
    const service = new MetaSocialService();

    const result = await service.selectAdAccount('tenant-1', 'act_12345');

    expect(state.connection?.selectedAdAccountId).toBe('12345');
    expect(result.selectedAdAccountId).toBe('12345');
    expect(result.accessTokenEncrypted).toBeUndefined();
  });

  it('rejects accounts that are not part of the connected Meta account', async () => {
    const service = new MetaSocialService();

    await expect(service.selectAdAccount('tenant-1', '99999')).rejects.toThrow(
      'La cuenta publicitaria seleccionada no está disponible en esta conexión',
    );
    expect(state.connection?.selectedAdAccountId).toBeUndefined();
  });
});
