const DUPLICATE_OBJECT_SQLSTATES = new Set(['42P07', '42701', '42710']);
const DUPLICATE_PRONE_DDL = /^(?:CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX|SEQUENCE)\b|ALTER\s+TABLE\b[\s\S]*\bADD\s+(?:COLUMN|CONSTRAINT)\b)/i;

function getSqlState(error: unknown): string | undefined {
  let current = error;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === 'string') return candidate.code;
    current = candidate.cause;
  }
  return undefined;
}

export async function executeMigrationStatement(
  execute: (statement: string) => Promise<unknown>,
  statement: string,
  migrationId: string,
): Promise<void> {
  let executable = statement;
  executable = executable.replace(
    /^(CREATE\s+(?:UNIQUE\s+)?)TABLE\s+(?!IF\s+NOT\s+EXISTS\b)/i,
    '$1TABLE IF NOT EXISTS ',
  );
  executable = executable.replace(
    /^(CREATE\s+(?:UNIQUE\s+)?)INDEX\s+(?!IF\s+NOT\s+EXISTS\b)/i,
    '$1INDEX IF NOT EXISTS ',
  );
  const constraintMatch = executable.match(
    /^ALTER\s+TABLE\s+("[^"]+"|\w+)\s+ADD\s+CONSTRAINT\s+("[^"]+"|\w+)([\s\S]*)$/i,
  );
  if (constraintMatch) {
    const table = constraintMatch[1];
    const constraint = constraintMatch[2];
    const constraintName = constraint.replace(/^"|"$/g, '').replace(/'/g, "''");
    const constraintDefinition = constraintMatch[3].trim().replace(/;+$/, '');
    executable = `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${constraintName}') THEN
        ALTER TABLE ${table} ADD CONSTRAINT ${constraint} ${constraintDefinition};
      END IF;
    END $$;`;
  }
  if (executable !== statement) {
    await execute(executable);
    return;
  }

  if (!DUPLICATE_PRONE_DDL.test(statement)) {
    await execute(statement);
    return;
  }

  await execute('SAVEPOINT migration_statement');
  try {
    await execute(statement);
  } catch (error) {
    const code = getSqlState(error);
    await execute('ROLLBACK TO SAVEPOINT migration_statement');
    await execute('RELEASE SAVEPOINT migration_statement');
    if (!code || !DUPLICATE_OBJECT_SQLSTATES.has(code)) throw error;

    console.warn(`[database] Migration ${migrationId}: skipped existing database object (${code})`);
    return;
  }
  await execute('RELEASE SAVEPOINT migration_statement');
}
