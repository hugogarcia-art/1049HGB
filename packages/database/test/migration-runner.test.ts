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
  it('continues a migration when a database object already exists', async () => {
    const client = new PGlite();
    const database = drizzle(client);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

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
      expect(warning).toHaveBeenCalledWith(expect.stringContaining('42P07'));
    } finally {
      await client.close();
    }
  });

  it('reconciles an existing table while applying the full latest migration', async () => {
    const client = new PGlite();
    const database = drizzle(client);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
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
      expect(warning).toHaveBeenCalledWith(expect.stringContaining('42P07'));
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
      executeMigrationStatement(execute, 'ALTER TABLE "users" ADD CONSTRAINT "fk" FOREIGN KEY (id) REFERENCES roles(id)', '0004_test'),
    ).rejects.toBe(error);
    expect(execute).toHaveBeenCalledWith('ROLLBACK TO SAVEPOINT migration_statement');
    expect(execute).toHaveBeenCalledWith('RELEASE SAVEPOINT migration_statement');
  });
});
