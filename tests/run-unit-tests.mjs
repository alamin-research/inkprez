// Runs every tests/unit/*.test.ts with Node's built-in TypeScript support.
// Usage: npm test            (outputs, if any, go to tests/out)
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const unitDir = join(here, 'unit');
const outDir = join(here, 'out');
mkdirSync(outDir, { recursive: true });

const files = readdirSync(unitDir).filter((f) => f.endsWith('.test.ts')).sort();
let failed = 0;
for (const f of files) {
  console.log(`\n▶ ${f}`);
  const r = spawnSync(process.execPath, [join(unitDir, f), outDir], { stdio: 'inherit' });
  if (r.status !== 0) {
    failed++;
    console.error(`✗ ${f} failed (exit ${r.status})`);
  }
}
console.log(`\n${files.length - failed}/${files.length} test files passed`);
process.exit(failed ? 1 : 0);
