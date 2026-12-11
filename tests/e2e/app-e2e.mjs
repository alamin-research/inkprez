// End-to-end test of the built desktop app (inkPrez.exe) through the WebView2 DevTools port.
//   node tests/e2e/app-e2e.mjs [path\to\inkPrez.exe] [workDir]
// Copies a demo deck into workDir, opens it via the command line, and checks the frameless
// window and its title bar buttons, file I/O, autosave, the audience window and pointers,
// export, auto-reload, videos (asset protocol, embedded clips, sound in the audience
// window), the installed PDF manual and shutdown. The app runs with a fresh WebView2 profile in workDir
// (WEBVIEW2_USER_DATA_FOLDER), so it starts with default settings and leaves the user's
// own settings and recent files alone.
import { chromium } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const exe = resolve(process.argv[2] ?? join(root, 'src-tauri', 'target', 'release', 'inkPrez.exe'));
const work = resolve(process.argv[3] ?? join(root, 'tests', 'out', 'app-e2e'));
const PORT = 9333;

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const pdf = join(work, 'deck with spaces.pdf');
const sidecar = join(work, 'deck with spaces.inkprez.json');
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
    // The test's own pixel checks read canvases back; the app never does.
    if (/willReadFrequently/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${name} ${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${name} pageerror] ${e.message}`));
};

step(`launch ${exe}`);
const child = spawn(exe, [pdf], {
  env: {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
    WEBVIEW2_USER_DATA_FOLDER: join(work, 'webview2-profile'),
  },
  stdio: 'ignore',
});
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
  // The app sets the native window title (document.title stays "inkPrez").
  const title = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|title', { label: 'main' }));
  assert.match(title, /deck with spaces\.pdf — inkPrez/);

  const win = (cmd) => page.evaluate((c) => window.__TAURI_INTERNALS__.invoke(`plugin:window|${c}`, { label: 'main' }), cmd);
  step('frameless window: own title bar, maximized to the work area');
  assert.equal(await win('is_decorated'), false, 'no native title bar');
  assert.equal(await page.locator('.menubar.titlebar[data-tauri-drag-region="deep"] .win-controls .win-btn').count(), 3);
  assert.match(await page.locator('.titlebar-title').textContent(), /deck with spaces\.pdf/);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light', 'light theme by default');
  await until(async () => (await win('is_maximized')) === true, 'maximized at start', 5000);
  {
    // Undecorated maximized windows must leave the taskbar visible: the client area is the work area.
    const { workArea: wa } = await win('current_monitor');
    const pos = await win('inner_position');
    const size = await win('inner_size');
    const fits =
      pos.x >= wa.position.x - 1 && pos.y >= wa.position.y - 1 &&
      pos.x + size.width <= wa.position.x + wa.size.width + 1 && pos.y + size.height <= wa.position.y + wa.size.height + 1 &&
      size.width >= wa.size.width - 2 && size.height >= wa.size.height - 2;
    assert.ok(fits, `maximized window ${JSON.stringify({ pos, size })} fills the work area ${JSON.stringify(wa)}`);
  }

  step('title bar maximize button restores and maximizes');
  const maxBtn = page.locator('.win-controls .win-btn.max');
  assert.equal(await maxBtn.getAttribute('title'), 'Restore Down');
  await maxBtn.click();
  await until(async () => (await win('is_maximized')) === false, 'restored', 5000);
  await until(async () => (await maxBtn.getAttribute('title')) === 'Maximize', 'button shows Maximize', 5000);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.window), 'normal');
  await maxBtn.click();
  await until(async () => (await win('is_maximized')) === true, 'maximized again', 5000);
  await until(async () => (await maxBtn.getAttribute('title')) === 'Restore Down', 'button shows Restore Down', 5000);
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 12');
  await sleep(500); // let the slide settle at the maximized size before drawing on it

  step('draw -> annotation file written next to the PDF');
  const box = await page.locator('.slide-view.current .sv-live').boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.7);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.04), box.y + box.height * (0.7 + 0.05 * Math.sin(i)), { steps: 3 });
  await page.mouse.up();
  await until(async () => existsSync(sidecar) && readFileSync(sidecar, 'utf8').includes('"stroke"'), 'sidecar on disk', 8000);
  const json = JSON.parse(readFileSync(sidecar, 'utf8'));
  assert.equal(json.format, 'inkprez-annotations');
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
  assert.equal(audienceTitle, 'inkPrez — Audience');
  assert.equal(await audience.evaluate(() => document.documentElement.dataset.theme), 'dark', 'audience is always dark');

  step('laser pointer reaches the audience window');
  await until(async () => (await page.evaluate(() => window.inkprez.audienceSlidePx)) > 0, 'audience slide width report', 10000);
  await page.keyboard.press('k');
  const lb = await page.locator('.slide-view.current .sv-live').boundingBox();
  await page.mouse.move(lb.x + lb.width * 0.45, lb.y + lb.height * 0.5);
  await page.mouse.move(lb.x + lb.width * 0.5, lb.y + lb.height * 0.5, { steps: 4 });
  await audience.waitForFunction(
    () => {
      const c = document.querySelector('.audience-view .sv-live');
      return !!c?.width && c.getContext('2d').getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data[3] > 0;
    },
    null,
    { timeout: 10000 },
  );
  await audience.screenshot({ path: join(work, 'app-audience-laser.png') });
  await page.keyboard.press('p'); // back to the pen for the drawing below

  step('export writes a PDF through the backend');
  const out = join(work, 'exported é.pdf');
  await page.evaluate((p) => {
    window.inkprez.p.saveFileDialog = async () => p;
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
  const v0 = await page.evaluate(() => window.inkprez.docVersion);
  const later = new Date(Date.now() + 5000);
  utimesSync(pdf, later, later);
  await until(async () => (await page.evaluate(() => window.inkprez.docVersion)) > v0, 'reload', 10000);
  const items = await page.evaluate(() => window.inkprez.deck.slides[0].items.length);
  assert.equal(items, 1, 'annotations survive the reload');

  step('reload with fewer pages keeps a backup of the annotations');
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '12 / 12');
  await sleep(300);
  const eb = await page.locator('.slide-view.current .sv-live').boundingBox();
  await page.mouse.move(eb.x + eb.width * 0.3, eb.y + eb.height * 0.3);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(eb.x + eb.width * (0.3 + i * 0.04), eb.y + eb.height * (0.3 + 0.04 * Math.sin(i)), { steps: 3 });
  await page.mouse.up();
  const inkOnLastPage = (text) => JSON.parse(text).slides.some((s) => s.page === 12 && s.items.length > 0);
  await until(async () => inkOnLastPage(readFileSync(sidecar, 'utf8')), 'annotation on page 12 saved', 8000);
  const v1 = await page.evaluate(() => window.inkprez.docVersion);
  const shorter = await PDFDocument.load(readFileSync(pdf));
  shorter.removePage(11);
  writeFileSync(pdf, await shorter.save());
  await until(async () => (await page.evaluate(() => window.inkprez.docVersion)) > v1, 'reload of the shorter PDF', 10000);
  assert.equal(await page.evaluate(() => window.inkprez.doc.numPages), 11);
  await until(async () => existsSync(`${sidecar}.bak`), 'backup file', 5000);
  assert.ok(inkOnLastPage(readFileSync(`${sidecar}.bak`, 'utf8')), 'the backup keeps the annotation of the removed page');
  await page.locator('.toast.error', { hasText: 'deck with spaces.inkprez.json.bak' }).waitFor({ timeout: 5000 });

  step('videos: a linked file (asset protocol) and an embedded clip play in step in both windows');
  const videoPdf = join(work, 'video deck.pdf');
  copyFileSync(join(root, 'tests', 'decks', 'demo-video.pdf'), videoPdf);
  copyFileSync(join(root, 'tests', 'decks', 'clip.mp4'), join(work, 'clip.mp4'));
  await page.evaluate((p) => window.inkprez.openPdf(p), videoPdf);
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 11', null, { timeout: 20000 });
  await page.keyboard.press('Escape'); // pointer tool: a click plays the video
  await page.keyboard.press('F5');
  const aud = await until(async () => ctx.pages().find((p) => p.url().includes('view=audience')), 'audience page');
  watch(aud, 'audience');
  await aud.waitForFunction(() => document.querySelector('.audience-waiting')?.hidden === true, null, { timeout: 20000 });
  const videoState = (pg, view) =>
    pg.evaluate((sel) => {
      const v = document.querySelector(`${sel} .video-box video`);
      return v && { paused: v.paused, time: v.currentTime, muted: v.muted, src: v.src, error: v.error?.code ?? 0 };
    }, view);
  for (const [n, scheme] of [[2, 'http://asset.localhost/'], [6, 'blob:']]) {
    await page.keyboard.type(String(n));
    await page.keyboard.press('Enter');
    await page.waitForFunction((k) => window.inkprez.index === k - 1 && window.inkprez.videos.specs.length === 1, n, { timeout: 10000 });
    // A quiet test: the audience's video plays unmuted (the app's choice, and what WebView2's
    // autoplay policy has to allow) but at volume 0.
    await aud.waitForFunction(() => document.querySelectorAll('.audience-view .video-box video').length === 1, null, { timeout: 10000 });
    await aud.evaluate(() => document.querySelectorAll('.audience-view video').forEach((v) => (v.volume = 0)));
    const c = await page.evaluate(() => {
      const app = window.inkprez;
      const css = app.current.pageRectToCss(app.videos.specs[0].rect);
      const b = app.current.base.getBoundingClientRect();
      return { x: b.left + css.left + css.width / 2, y: b.top + css.top + css.height / 2 };
    });
    await page.mouse.click(c.x, c.y);
    const pv = await until(async () => {
      const v = await videoState(page, '.slide-view.current');
      return v && !v.paused && v.time > 0.5 ? v : null;
    }, `page ${n}: the presenter's video plays`, 10000);
    assert.ok(pv.src.startsWith(scheme), `page ${n}: ${pv.src}`);
    assert.equal(pv.muted, true, 'the presenter window is muted while presenting');
    const av = await until(async () => {
      const v = await videoState(aud, '.audience-view');
      return v && !v.paused && v.time > 0.5 ? v : null;
    }, `page ${n}: the audience's video plays`, 10000);
    assert.equal(av.muted, false, 'the audience window plays the sound, without a click into it');
    assert.ok(Math.abs(av.time - (await videoState(page, '.slide-view.current')).time) < 0.8, 'in step');
    if (n === 2) await aud.screenshot({ path: join(work, 'app-audience-video.png') });
    await page.keyboard.press('Alt+q');
    await until(async () => (await videoState(aud, '.audience-view'))?.paused, 'Alt+Q stops the audience video', 5000);
  }
  await page.keyboard.press('F5');
  await page.waitForFunction(() => !window.inkprez.presenting, null, { timeout: 10000 });

  step('Help menu: the PDF manual installed next to the program');
  const manual = join(dirname(exe), 'inkPrez Manual.pdf');
  const manualFile = await page.evaluate(() => window.inkprez.manualFile);
  if (existsSync(manual)) {
    // npm run installer builds the app with the manual as a resource.
    assert.ok(manualFile && /^[a-z]:\\/i.test(manualFile), `a plain path for the Windows shell: ${manualFile}`);
    // Build folders may be junctions (Box Drive projects): compare the real paths.
    const real = (f) => realpathSync.native(f).toLowerCase();
    assert.equal(real(manualFile), real(manual), 'the manual next to inkPrez.exe');
  } else {
    assert.equal(manualFile, null, 'without the manual (npm run app:build) the menu item is disabled');
  }
  console.log(`  manual: ${manualFile ?? 'not included in this build'}`);

  step('title bar minimize button');
  await page.locator('.win-controls .win-btn.min').click();
  await until(async () => (await win('is_minimized')) === true, 'minimized', 5000);

  step('closing the presenter exits the app');
  await page.evaluate(() => void window.inkprez.p.requestClose());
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
