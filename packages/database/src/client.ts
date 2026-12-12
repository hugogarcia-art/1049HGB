import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import * as schema from './schema';
import { migrations } from './migrations.generated';
import { executeMigrationStatement } from './migration-runner';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const driver = process.env.DATABASE_DRIVER ?? 'development';
const isDev = driver === 'development';

let database: any;
let rawClient: any;

if (isDev) {
  if (process.env.PGLITE_IN_MEMORY === 'true') {
    rawClient = new PGlite();
  } else {
    const dataDir = process.env.PGLITE_DATA_DIR ?? './.data/postgres';
    // npm workspace ejecuta la API desde apps/api; la ruta se resuelve desde la
    // raÃ­z del monorepo para que los datos nunca queden dentro de una app.
    const resolvedDataDir = path.isAbsolute(dataDir)
      ? dataDir
      : path.resolve(__dirname, '../../../', dataDir);
    mkdirSync(resolvedDataDir, { recursive: true });
    rawClient = new PGlite(resolvedDataDir);
  }
  database = drizzlePglite(rawClient, { schema });
} else {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL es requerido cuando DATABASE_DRIVER=production');
  rawClient = postgres(url, { max: 10 });
  database = drizzlePostgres(rawClient, { schema });
}

// El tipo concreto depende del driver elegido en tiempo de ejecuciÃ³n; se
// mantiene como `any` en el lÃ­mite del adaptador y se estrecha en cada mÃ³dulo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db: any = database;
export type Database = any;
export type Transaction = any;

export function isUsingEmbeddedDatabase(): boolean {
  return isDev;
}

export async function raw(statement: string): Promise<void> {
  await db.execute(sql.raw(statement));
}

function assertUuid(value: string): void {
  if (!UUID_RE.test(value)) throw new Error('tenantId invÃ¡lido');
}

/**
 * Ejecuta una unidad de trabajo dentro de una transacciÃ³n con el contexto de
 * tenant aplicado a nivel de base de datos (RLS). Es la barrera de seguridad
 * multiempresa: no depende de filtros de frontend.
 */
export async function withTenant<T = any>(
  tenantId: string,
  work: (tx: Transaction) => Promise<T>,
  isSuperAdmin = false,
): Promise<T> {
  assertUuid(tenantId);
  return db.transaction(async (tx: Transaction) => {
    await tx.execute(sql.raw(`SET LOCAL app.tenant_id = '${tenantId}'`));
    await tx.execute(sql.raw(`SET LOCAL app.is_superadmin = '${isSuperAdmin ? 'true' : 'false'}'`));
    return work(tx);
  });
}

/** Contexto para operaciones de plataforma (sin tenant activo). */
export async function withPlatform<T = any>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx: Transaction) => {
    await tx.execute(sql.raw("SET LOCAL app.tenant_id = ''"));
    await tx.execute(sql.raw("SET LOCAL app.is_superadmin = 'true'"));
    return work(tx);
  });
}

const RLS_POLICY_SQL = (table: string): string[] => [
  `ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`,
  `ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`,
  `DROP POLICY IF EXISTS tenant_isolation ON "${table}";`,
  `CREATE POLICY tenant_isolation ON "${table}"
    USING (
      current_setting('app.is_superadmin', true) = 'true'
      OR tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    )
    WITH CHECK (
      current_setting('app.is_superadmin', true) = 'true'
      OR tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    );`,
];

async function isLatestMigrationSchemaComplete(): Promise<boolean> {
  const result: any = await db.execute(sql.raw(`
    SELECT
      to_regclass('public.ad_campaign_variants') IS NOT NULL
      AND to_regclass('public.ad_campaigns') IS NOT NULL
      AND to_regclass('public.ad_pixel_configs') IS NOT NULL
      AND to_regclass('public.ad_publications') IS NOT NULL
      AND to_regclass('public.ad_strategy_adsets') IS NOT NULL
      AND to_regclass('public.ad_variant_copies') IS NOT NULL
      AND to_regclass('public.social_connections') IS NOT NULL
      AND to_regclass('public.social_content_items') IS NOT NULL
      AND to_regclass('public.social_content_variants') IS NOT NULL
      AND to_regclass('public.whatsapp_bulk_recipients') IS NOT NULL
      AND to_regclass('public.whatsapp_bulk_sends') IS NOT NULL
      AND to_regclass('public.ai_agent_configs') IS NOT NULL
      AND to_regclass('public.users_public_id_seq') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'public_id'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'username'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'preferred_language'
      ) AS complete
  `));
  const rows = Array.isArray(result) ? result : result?.rows ?? [];
  return rows[0]?.complete === true;
}

let migratePromise: Promise<void> | null = null;

export function migrate(): Promise<void> {
  if (!migratePromise) {
    migratePromise = (async () => {
      await raw(`
        CREATE TABLE IF NOT EXISTS sr_migrations (
          id text PRIMARY KEY,
          applied_at timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
      const appliedResult: any = await db.execute(sql.raw('SELECT id FROM sr_migrations'));
      const appliedRows = Array.isArray(appliedResult) ? appliedResult : appliedResult?.rows ?? [];
      const appliedIds = new Set<string>(appliedRows.map((row: any) => String(row.id)));

      for (let index = 0; index < migrations.length; index++) {
        const migration = migrations[index];
        const id = `${String(index).padStart(4, '0')}_${createHash('sha256').update(migration).digest('hex').slice(0, 12)}`;
        const isLatest = index === migrations.length - 1;
        if (appliedIds.has(id) && (!isLatest || await isLatestMigrationSchemaComplete())) continue;
        await db.transaction(async (tx: any) => {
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
          await tx.execute(sql.raw(`INSERT INTO sr_migrations (id) VALUES ('${id}') ON CONFLICT (id) DO NOTHING`));
        });
      }

      await raw(`
        CREATE OR REPLACE FUNCTION sr_set_tenant_context(p_tenant uuid, p_superadmin boolean DEFAULT false)
        RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM set_config('app.tenant_id', coalesce(p_tenant::text, ''), true);
          PERFORM set_config('app.is_superadmin', CASE WHEN p_superadmin THEN 'true' ELSE 'false' END, true);
        END;
        $$;
      `);
      for (const table of schema.TENANT_SCOPED_TABLES) {
        for (const statement of RLS_POLICY_SQL(table)) await raw(statement);
      }
    })().catch((error) => {
      migratePromise = null;
      throw error;
    });
  }
  return migratePromise;
}

export async function closeDatabase(): Promise<void> {
  if (isDev) await rawClient?.close();
  else await rawClient?.end();
}

