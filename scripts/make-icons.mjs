// Renders public/logo.svg and generates every icon Tauri needs (icon.ico for the exe and
// installer, PNGs for the bundle) plus the two bitmaps of the Windows installer wizard
// (NSIS header 150x57 and welcome/finish sidebar 164x314). Usage: npm run icons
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

// ---- installer wizard bitmaps -------------------------------------------------------------

const logoData = `data:image/png;base64,${png.toString('base64')}`;
const font = `font-family="Segoe UI, Arial, sans-serif"`;

/** 24-bit bottom-up BMP (what NSIS expects) from opaque RGBA pixels. */
function bmp24(width, height, rgba) {
  const row = Math.ceil((width * 3) / 4) * 4;
  const size = 54 + row * height;
  const b = Buffer.alloc(size);
  b.write('BM', 0, 'ascii');
  b.writeUInt32LE(size, 2);
  b.writeUInt32LE(54, 10); // pixel data offset
  b.writeUInt32LE(40, 14); // BITMAPINFOHEADER
  b.writeInt32LE(width, 18);
  b.writeInt32LE(height, 22); // positive: bottom-up rows
  b.writeUInt16LE(1, 26); // planes
  b.writeUInt16LE(24, 28); // bits per pixel
  b.writeUInt32LE(row * height, 34);
  b.writeInt32LE(2835, 38); // 72 dpi
  b.writeInt32LE(2835, 42);
  for (let y = 0; y < height; y++) {
    const dst = 54 + (height - 1 - y) * row;
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      b[dst + x * 3] = rgba[s + 2];
      b[dst + x * 3 + 1] = rgba[s + 1];
      b[dst + x * 3 + 2] = rgba[s];
    }
  }
  return b;
}

function writeBmp(name, width, height, body) {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
  const img = new Resvg(doc, { background: '#ffffff', font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' } }).render();
  const file = join(out, name);
  writeFileSync(file, bmp24(img.width, img.height, img.pixels));
  console.log(`wrote ${file} (${img.width}x${img.height})`);
}

// Header of the inner wizard pages (shown at the top left).
writeBmp(
  'nsis-header.bmp',
  150,
  57,
  `<rect width="150" height="57" fill="#ffffff"/>
   <image href="${logoData}" x="8" y="9" width="39" height="39"/>
   <text x="54" y="35" ${font} font-size="17" font-weight="700" fill="#1c2230">inkPrez</text>`,
);

// Left panel of the welcome and finish pages.
writeBmp(
  'nsis-sidebar.bmp',
  164,
  314,
  `<defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1">
     <stop offset="0" stop-color="#5b4bff"/><stop offset="1" stop-color="#1fa2ff"/>
   </linearGradient></defs>
   <rect width="164" height="314" fill="url(#g)"/>
   <circle cx="150" cy="292" r="74" fill="#ffffff" opacity="0.07"/>
   <circle cx="14" cy="18" r="46" fill="#ffffff" opacity="0.06"/>
   <image href="${logoData}" x="30" y="46" width="104" height="104"/>
   <text x="82" y="186" ${font} font-size="22" font-weight="700" fill="#ffffff" text-anchor="middle">inkPrez</text>
   <text x="82" y="210" ${font} font-size="11" fill="#e8ecff" text-anchor="middle">Beamer presenter</text>
   <text x="82" y="225" ${font} font-size="11" fill="#e8ecff" text-anchor="middle">with live annotations</text>`,
);
