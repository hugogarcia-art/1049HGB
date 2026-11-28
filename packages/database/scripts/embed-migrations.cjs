const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'migrations');
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const contents = files.map((file) => fs.readFileSync(path.join(dir, file), 'utf8'));
const output = `/**
 * GENERADO automáticamente por scripts/embed-migrations.cjs. No editar a mano.
 */
export const migrations: string[] = ${JSON.stringify(contents, null, 2)};
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', 'migrations.generated.ts'), output);
console.log(`Migraciones embebidas: ${files.length}`);
