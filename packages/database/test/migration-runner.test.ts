import { afterEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { executeMigrationStatement } from '../src/migration-runner';
import { migrations } from '../src/migrations.generated';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('executeMigrationStatement', () => {
  it('normalizes create-table and create-index statements to be idempotent', async () => {
    const execute = vi.fn(async () => undefined);

    await executeMigrationStatement(
      execute,
      'CREATE TABLE "existing_table" (id integer PRIMARY KEY)',
      '0004_test',
    );
    await executeMigrationStatement(
      execute,
      'CREATE UNIQUE INDEX "existing_index" ON "existing_table" (id)',
      '0004_test',
    );

    expect(execute).toHaveBeenNthCalledWith(
      1,
      'CREATE TABLE IF NOT EXISTS "existing_table" (id integer PRIMARY KEY)',
    );
    expect(execute).toHaveBeenNthCalledWith(
      2,
      'CREATE UNIQUE INDEX IF NOT EXISTS "existing_index" ON "existing_table" (id)',
    );
  });

  it('normalizes foreign-key constraints to be idempotent', async () => {
    const execute = vi.fn(async () => undefined);

    await executeMigrationStatement(
      execute,
      'ALTER TABLE "ad_campaign_variants" ADD CONSTRAINT "ad_campaign_variants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")',
      '0004_test',
    );

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]?.[0]).toContain(
      "IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ad_campaign_variants_tenant_id_tenants_id_fk')",
    );
  });

  it('continues a migration when a database object already exists', async () => {
    const client = new PGlite();
    const database = drizzle(client);
    try {
      await database.execute(sql.raw('CREATE TABLE "existing_table" (id integer PRIMARY KEY)'));
      await database.transaction(async (tx) => {
        const execute = (statement: string) => tx.execute(sql.raw(statement));
        await executeMigrationStatement(
          execute,
          'CREATE TABLE "existing_table" (id integer PRIMARY KEY)',
          '0004_test',
        );
        await executeMigrationStatement(
          execute,
          'CREATE TABLE "new_table" (id integer PRIMARY KEY)',
          '0004_test',
        );
      });

      const result = await database.execute(sql.raw("SELECT to_regclass('public.new_table') AS name"));
      expect(result.rows[0]?.name).toBe('new_table');
    } finally {
      await client.close();
    }
  });

  it('creates missing latest-migration tables when an earlier object already exists', async () => {
    const client = new PGlite();
    const database = drizzle(client);
    const applyMigration = async (migration: string, id: string) => {
      await database.transaction(async (tx) => {
        for (const statement of migration.split('--> statement-breakpoint')) {
          const trimmed = statement.trim();
          if (trimmed) {
            await executeMigrationStatement(
              (query) => tx.execute(sql.raw(query)),
              trimmed,
              id,
            );
          }
        }
      });
    };

    try {
      for (let index = 0; index < migrations.length - 1; index++) {
        await applyMigration(migrations[index], String(index));
      }

      const latestMigration = migrations[migrations.length - 1];
      const statements = latestMigration.split('--> statement-breakpoint');
      await database.execute(sql.raw(statements[0]));
      await applyMigration(latestMigration, 'latest');

      const result = await database.execute(sql.raw("SELECT nextval('users_public_id_seq') AS id"));
      expect(result.rows[0]?.id).toBe(150000);
      const missingTables = await database.execute(sql.raw(`
        SELECT
          to_regclass('public.ad_strategy_adsets') AS ad_strategy_adsets,
          to_regclass('public.ad_publications') AS ad_publications
      `));
      expect(missingTables.rows[0]).toEqual({
        ad_strategy_adsets: 'ad_strategy_adsets',
        ad_publications: 'ad_publications',
      });
    } finally {
      await client.close();
    }
  });

  it('still throws errors other than duplicate-object errors', async () => {
    const error = Object.assign(new Error('foreign key violation'), { code: '23503' });
    const execute = vi.fn(async (statement: string) => {
      if (statement.startsWith('ALTER TABLE')) throw error;
    });

    await expect(
      executeMigrationStatement(execute, 'ALTER TABLE "users" ADD COLUMN "missing" text', '0004_test'),
    ).rejects.toBe(error);
    expect(execute).toHaveBeenCalledWith('ROLLBACK TO SAVEPOINT migration_statement');
    expect(execute).toHaveBeenCalledWith('RELEASE SAVEPOINT migration_statement');
  });
});
