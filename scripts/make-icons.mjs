// Renders public/logo.svg and generates every icon Tauri needs (icon.ico for the exe and
// installer, PNGs for the bundle). Usage: npm run icons
import { Resvg } from '@resvg/resvg-js';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(join(root, 'public', 'logo.svg'), 'utf8');
const master = join(root, 'src-tauri', 'app-icon.png');

const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1024 }, background: 'rgba(0,0,0,0)' }).render().asPng();
mkdirSync(dirname(master), { recursive: true });
writeFileSync(master, png);
console.log(`wrote ${master} (${png.length} bytes)`);

const out = join(root, 'src-tauri', 'icons');
const r = spawnSync(`npx tauri icon "${master}" -o "${out}"`, { cwd: root, stdio: 'inherit', shell: true });
if (r.status !== 0) process.exit(r.status ?? 1);

// Desktop only: drop the mobile icon sets the CLI also generates.
for (const dir of ['android', 'ios']) rmSync(join(out, dir), { recursive: true, force: true });
console.log(`icons written to ${out}`);
