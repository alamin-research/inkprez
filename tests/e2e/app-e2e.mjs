// End-to-end test of the built desktop app (InkBeam.exe) through the WebView2 DevTools port.
//   node tests/e2e/app-e2e.mjs [path\to\InkBeam.exe] [workDir]
// Copies a demo deck into workDir, opens it via the command line, and checks file I/O,
// autosave, the audience window, export, auto-reload and shutdown.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const exe = resolve(process.argv[2] ?? join(root, 'src-tauri', 'target', 'release', 'InkBeam.exe'));
const work = resolve(process.argv[3] ?? join(root, 'tests', 'out', 'app-e2e'));
const PORT = 9333;

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const pdf = join(work, 'deck with spaces.pdf');
const sidecar = join(work, 'deck with spaces.inkbeam.json');
copyFileSync(join(root, 'tests', 'decks', 'demo-overlays.pdf'), pdf);

const step = (m) => console.log(`• ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, timeout = 15000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${what}`);
    await sleep(150);
  }
}

const problems = [];
const watch = (page, name) => {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${name} ${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${name} pageerror] ${e.message}`));
};

step(`launch ${exe}`);
const child = spawn(exe, [pdf], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: 'ignore' });
let exited = false;
child.on('exit', () => (exited = true));

let browser;
try {
  await until(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok, 'DevTools port');
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const ctx = browser.contexts()[0];
  const page = await until(async () => ctx.pages().find((p) => !p.url().includes('view=audience') && p.url().startsWith('http')), 'presenter page');
  watch(page, 'presenter');
  console.log('  presenter url:', page.url());

  step('PDF from the command line is open');
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 12', null, { timeout: 20000 });
  // The app sets the native window title (document.title stays "InkBeam").
  const title = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|title', { label: 'main' }));
  assert.match(title, /deck with spaces\.pdf — InkBeam/);

  step('draw -> annotation file written next to the PDF');
  const box = await page.locator('.slide-view.current .sv-live').boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.7);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.04), box.y + box.height * (0.7 + 0.05 * Math.sin(i)), { steps: 3 });
  await page.mouse.up();
  await until(async () => existsSync(sidecar) && readFileSync(sidecar, 'utf8').includes('"stroke"'), 'sidecar on disk', 8000);
  const json = JSON.parse(readFileSync(sidecar, 'utf8'));
  assert.equal(json.format, 'inkbeam-annotations');
  assert.equal(json.pdf.file, 'deck with spaces.pdf');
  await page.screenshot({ path: join(work, 'app-presenter.png') });

  step('F5 opens the audience window');
  await page.keyboard.press('F5');
  const audience = await until(async () => ctx.pages().find((p) => p.url().includes('view=audience')), 'audience page');
  watch(audience, 'audience');
  await audience.waitForFunction(() => document.querySelector('.audience-waiting')?.hidden === true, null, { timeout: 20000 });
  await audience.waitForFunction(
    () => {
      const c = document.querySelector('.audience-view .sv-base');
      if (!c?.width) return false;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4 * 101) if (d[i] < 240) n++;
      return n > 20;
    },
    null,
    { timeout: 20000 },
  );
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '2 / 12');
  await sleep(600);
  await audience.screenshot({ path: join(work, 'app-audience.png') });
  const audienceTitle = await audience.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|title', { label: 'audience' }));
  assert.equal(audienceTitle, 'InkBeam — Audience');

  step('export writes a PDF through the backend');
  const out = join(work, 'exported é.pdf');
  await page.evaluate((p) => {
    window.inkbeam.p.saveFileDialog = async () => p;
  }, out);
  await page.keyboard.press('Control+Shift+S');
  await page.locator('.modal .export-options').waitFor();
  await page.getByRole('button', { name: 'Choose file…' }).click();
  await until(async () => existsSync(out) && statSync(out).size > 1000, 'exported PDF', 15000);
  assert.equal(readFileSync(out).subarray(0, 5).toString(), '%PDF-');

  step('closing the audience window (Alt+F4) ends the presentation');
  await audience.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'audience' })).catch(() => {});
  await page.waitForFunction(() => document.querySelector('.st-audience')?.textContent?.includes('Audience off'), null, { timeout: 10000 });

  step('auto-reload when the PDF changes on disk');
  const v0 = await page.evaluate(() => window.inkbeam.docVersion);
  const later = new Date(Date.now() + 5000);
  utimesSync(pdf, later, later);
  await until(async () => (await page.evaluate(() => window.inkbeam.docVersion)) > v0, 'reload', 10000);
  const items = await page.evaluate(() => window.inkbeam.deck.slides[0].items.length);
  assert.equal(items, 1, 'annotations survive the reload');

  step('closing the presenter exits the app');
  await page.evaluate(() => void window.inkbeam.p.requestClose());
  await until(async () => exited, 'app exit', 10000);
  console.log('\nAll app checks passed. Output in', work);
} finally {
  await browser?.close().catch(() => {});
  if (!exited) child.kill();
  if (problems.length) {
    console.log(`\nConsole problems (${problems.length}):`);
    for (const p of problems) console.log('  ' + p);
  }
}
