import { describe, expect, it } from 'vitest';
import { toAuthUser } from './guards';

describe('toAuthUser', () => {
  it('lee el identificador desde sub y preserva tenant y rol', () => {
    const user = toAuthUser({
      sub: 'user-123',
      tenantId: 'tenant-456',
      email: 'demo@reenwhats.local',
      role: 'admin',
      isSuperAdmin: false,
    });

    expect(user).toMatchObject({
      id: 'user-123',
      tenantId: 'tenant-456',
      email: 'demo@reenwhats.local',
      role: 'admin',
      isSuperAdmin: false,
    });
  });

  it('acepta payloads antiguos con id directo', () => {
    expect(toAuthUser({ id: 'legacy-1', email: 'a@b.com' }).id).toBe('legacy-1');
  });

  it('rechaza tokens sin identificador', () => {
    expect(() => toAuthUser({ email: 'a@b.com' })).toThrow(/usuario/);
  });
});
