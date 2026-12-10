import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const root = import.meta.dirname;
const nodeModules = path.join(root, 'node_modules');

/**
 * Static runtime assets that live in node_modules: pdf.js CMaps / standard fonts / wasm
 * decoders, and the DejaVu Sans font used for text annotations (on screen and in exports).
 * Served by the dev server and emitted into the build, so nothing is copied into src/.
 */
const assetMounts: { url: string; dir: string; only?: string[] }[] = [
  { url: 'pdfjs/cmaps/', dir: 'pdfjs-dist/cmaps' },
  { url: 'pdfjs/standard_fonts/', dir: 'pdfjs-dist/standard_fonts' },
  { url: 'pdfjs/wasm/', dir: 'pdfjs-dist/wasm' },
  { url: 'pdfjs/iccs/', dir: 'pdfjs-dist/iccs' },
  { url: 'fonts/', dir: 'dejavu-fonts-ttf/ttf', only: ['DejaVuSans.ttf'] },
];

function listFiles(dir: string, only?: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && (!only || only.includes(e.name)))
    .map((e) => e.name);
}

const mimeTypes: Record<string, string> = {
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.pfb': 'application/octet-stream',
  '.bcmap': 'application/octet-stream',
  '.icc': 'application/octet-stream',
};

function runtimeAssets(): Plugin {
  return {
    name: 'inkbeam-runtime-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\//, '');
        for (const m of assetMounts) {
          if (!url.startsWith(m.url)) continue;
          const name = url.slice(m.url.length);
          if (name.includes('/') || name.includes('..') || (m.only && !m.only.includes(name))) break;
          const file = path.join(nodeModules, m.dir, name);
          if (!fs.existsSync(file)) break;
          res.setHeader('Content-Type', mimeTypes[path.extname(name)] ?? 'application/octet-stream');
          res.end(fs.readFileSync(file));
          return;
        }
        next();
      });
    },
    generateBundle() {
      for (const m of assetMounts) {
        const dir = path.join(nodeModules, m.dir);
        for (const name of listFiles(dir, m.only)) {
          this.emitFile({ type: 'asset', fileName: m.url + name, source: fs.readFileSync(path.join(dir, name)) });
        }
      }
    },
  };
}

export default defineConfig({
  clearScreen: false,
  plugins: [runtimeAssets()],
  server: {
    port: 1420,
    strictPort: true,
    // node_modules is a junction to a local (non-synced) folder; allow serving from it.
    fs: { allow: [root, fs.realpathSync(nodeModules)] },
    watch: { ignored: ['**/src-tauri/**', '**/tests/out/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'esnext',
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    chunkSizeWarningLimit: 4000,
  },
});
