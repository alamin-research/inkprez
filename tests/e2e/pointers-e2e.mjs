// End-to-end test of the presentation pointers, the slider fields, the themes and the
// title bar (browser mode, Microsoft Edge via playwright-core, against the Vite dev server).
//   npm run dev                                   (in another terminal)
//   node tests/e2e/pointers-e2e.mjs <outDir>      (screenshots go to outDir)
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.INKBEAM_URL ?? 'http://localhost:1420/';
const outDir = process.argv[2] ?? 'tests/out/pointers';
mkdirSync(outDir, { recursive: true });

const problems = [];
const watch = (page, name) => {
  page.on('console', (m) => {
    // Reading canvases back is what this test does on purpose.
    if (/willReadFrequently/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${name} ${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${name} pageerror] ${e.message}`));
};
const step = (msg) => console.log(`• ${msg}`);
const shot = (page, name) => page.screenshot({ path: join(outDir, `${name}.png`) });

const settings = (page) => page.evaluate(() => window.inkbeam.s);
const pointer = async (page) => (await settings(page)).pointer;

async function waitRendered(page, selector) {
  await page.waitForFunction(
    (sel) => {
      const c = document.querySelector(sel);
      if (!c || !c.width) return false;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let inked = 0;
      for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] > 0 && (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245)) inked++; // opaque, not white
      return inked > 20;
    },
    selector,
    { timeout: 20000 },
  );
}

/**
 * Alpha of the live canvas at points given relative to a centre (fractions of the canvas
 * size) plus an offset in device pixels: [fx, fy, dx, dy].
 */
const liveAlpha = (page, selector, pts) =>
  page.evaluate(
    ({ sel, pts }) => {
      const c = document.querySelector(sel);
      const ctx = c.getContext('2d');
      return pts.map(([fx, fy, dx = 0, dy = 0]) => ctx.getImageData(Math.round(fx * c.width + dx), Math.round(fy * c.height + dy), 1, 1).data[3]);
    },
    { sel: selector, pts },
  );

const canvasWidth = (page, selector) => page.evaluate((sel) => document.querySelector(sel).width, selector);

async function hover(page, fx, fy) {
  const box = await page.locator('.slide-view.current .sv-live').boundingBox();
  await page.mouse.move(box.x + fx * box.width - 6, box.y + fy * box.height - 4);
  await page.mouse.move(box.x + fx * box.width, box.y + fy * box.height, { steps: 4 });
  return box;
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  watch(page, 'presenter');

  // ---- title bar and theme -------------------------------------------------------------
  step('light theme by default, title bar with window buttons (?frame=1)');
  await page.goto(`${BASE}?open=/tests/decks/demo-overlays.pdf&frame=1`);
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 12');
  await waitRendered(page, '.slide-view.current .sv-base');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(243, 244, 247)');
  assert.equal(await page.locator('.menubar.titlebar[data-tauri-drag-region="deep"]').count(), 1, 'menu bar is the drag region');
  assert.equal(await page.locator('.win-controls .win-btn').count(), 3);
  assert.equal((await page.locator('.titlebar-title').textContent()).trim(), 'demo-overlays.pdf');
  const maxBtn = page.locator('.win-btn.max');
  await page.waitForFunction(() => document.querySelector('.win-btn.max')?.getAttribute('aria-label') === 'Restore Down');
  await maxBtn.click();
  await page.waitForFunction(() => document.querySelector('.win-btn.max')?.getAttribute('aria-label') === 'Maximize');
  await maxBtn.click();
  await page.waitForFunction(() => document.querySelector('.win-btn.max')?.getAttribute('aria-label') === 'Restore Down');
  await page.locator('.win-btn.min').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.minimized), '1');
  await shot(page, '01-light-titlebar');

  step('theme switch in the title bar persists');
  await page.locator('.tb-theme').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(20, 22, 27)');
  assert.equal((await settings(page)).theme, 'dark');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 12');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'dark theme restored after reload');
  await waitRendered(page, '.slide-view.current .sv-base');
  await shot(page, '02-dark');
  step('View → Theme → Light');
  await page.locator('.menu-top', { hasText: 'View' }).dispatchEvent('pointerdown');
  await page.locator('.menu-item', { hasText: 'Theme' }).hover();
  await page.locator('.menu-list.sub .menu-item', { hasText: 'Light' }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');

  // ---- audience window reports its size ------------------------------------------------
  step('presentation: audience reports its slide width');
  const [audience] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('F5')]);
  watch(audience, 'audience');
  await audience.setViewportSize({ width: 960, height: 540 });
  await waitRendered(audience, '.audience-view .sv-base');
  const audW = await canvasWidth(audience, '.audience-view .sv-live');
  assert.equal(audW, 960, 'audience slide fills the 960 px wide window');
  await page.waitForFunction((w) => window.inkbeam.audienceSlidePx === w, audW);
  const preW = await canvasWidth(page, '.slide-view.current .sv-live');

  // ---- laser: colour and size ---------------------------------------------------------------
  step('laser colour and size from the toolbar');
  await page.keyboard.press('k');
  assert.equal(await page.locator('.toolbar .palette').isVisible(), true);
  await page.locator('.toolbar .sizes .tb-btn').nth(3).click();
  assert.equal((await pointer(page)).laserSize, 54);
  await page.locator('.toolbar .swatch[data-color="#43a047"]').click();
  assert.equal((await pointer(page)).laserColor, '#43a047');
  assert.equal((await settings(page)).styles.pen.color, '#e53935', 'pen colour unchanged');
  await page.keyboard.press('[');
  assert.equal((await pointer(page)).laserSize, 38);
  await hover(page, 0.4, 0.45);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  assert.equal((await pointer(page)).laserSize, 54, 'Ctrl+wheel enlarges the laser');
  await page.keyboard.press('Home');
  await hover(page, 0.5, 0.5);
  await page.waitForTimeout(150);
  // The dot is drawn on both screens with the same size relative to the slide.
  const [pc] = await liveAlpha(page, '.slide-view.current .sv-live', [[0.5, 0.5]]);
  const [ac] = await liveAlpha(audience, '.audience-view .sv-live', [[0.5, 0.5]]);
  assert.ok(pc > 200 && ac > 200, `laser dot drawn (presenter ${pc}, audience ${ac})`);
  await shot(audience, '03-audience-laser-green');

  // ---- magnifier ----------------------------------------------------------------------------
  step('magnifier: toolbar options, lens size field, Shift+wheel zoom');
  await page.keyboard.press('m');
  assert.equal(await page.locator('.toolbar .palette').isVisible(), false, 'palette hidden for the magnifier');
  assert.equal(await page.locator('.toolbar .options .tb-chip').count(), 4, 'zoom chips');
  await page.locator('.toolbar .options .tb-chip', { hasText: '3×' }).click();
  assert.equal((await pointer(page)).magnifierZoom, 3);
  const lensNum = page.locator('.toolbar .options .slider-field', { hasText: 'Lens' }).locator('.sf-num');
  await lensNum.click();
  await lensNum.press('Control+a');
  await lensNum.type('300');
  await lensNum.press('Enter');
  assert.equal((await pointer(page)).magnifierSize, 300);
  assert.equal(await page.evaluate(() => window.inkbeam.jumpBuffer), '', 'digits in the field do not jump to a slide');
  assert.equal(await page.evaluate(() => window.inkbeam.index), 0);
  await lensNum.click();
  await lensNum.press('Control+a');
  await lensNum.type('5000');
  await lensNum.press('Enter');
  assert.equal((await pointer(page)).magnifierSize, 1400, 'clamped to the maximum');
  assert.equal(await lensNum.inputValue(), '1400', 'field shows the clamped value');
  // The range slider applies live.
  const lensRange = page.locator('.toolbar .options .slider-field', { hasText: 'Lens' }).locator('.sf-range');
  await lensRange.evaluate((el) => {
    el.value = '320';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal((await pointer(page)).magnifierSize, 320);
  assert.equal(await lensNum.inputValue(), '320');
  await hover(page, 0.5, 0.5);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Shift');
  assert.equal((await pointer(page)).magnifierZoom, 3.25, 'Shift+wheel zooms in');
  assert.equal(await lensRange.evaluate((el) => el.isConnected), true, 'controls are updated in place, not rebuilt');
  await page.waitForTimeout(600); // sharp (hi-res) lens image
  const rPre = (320 / audW) * preW / 2;
  const rAud = 320 / 2;
  const lensP = await liveAlpha(page, '.slide-view.current .sv-live', [[0.5, 0.5], [0.5, 0.5, rPre * 0.7, 0], [0.5, 0.5, rPre * 1.35, 0]]);
  const lensA = await liveAlpha(audience, '.audience-view .sv-live', [[0.5, 0.5], [0.5, 0.5, rAud * 0.7, 0], [0.5, 0.5, rAud * 1.35, 0]]);
  assert.ok(lensP[0] === 255 && lensP[1] === 255 && lensP[2] === 0, `presenter lens opaque inside, clear outside: ${lensP}`);
  assert.ok(lensA[0] === 255 && lensA[1] === 255 && lensA[2] === 0, `audience lens: ${lensA}`);
  await shot(page, '04-presenter-magnifier');
  await shot(audience, '05-audience-magnifier');

  // ---- blur pointer -------------------------------------------------------------------------
  step('blur pointer: area and strength, sharp hole around the pointer');
  await page.keyboard.press('s');
  const areaNum = page.locator('.toolbar .options .slider-field', { hasText: 'Area' }).locator('.sf-num');
  await areaNum.click();
  await areaNum.press('Control+a');
  await areaNum.type('260');
  await areaNum.press('Tab');
  assert.equal((await pointer(page)).blurSize, 260);
  const blurRange = page.locator('.toolbar .options .slider-field', { hasText: 'Blur' }).locator('.sf-range');
  await blurRange.evaluate((el) => {
    el.value = '14';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal((await pointer(page)).blurStrength, 14);
  await hover(page, 0.5, 0.5);
  await page.waitForTimeout(250);
  const hP = (260 / audW) * preW / 2;
  const hA = 260 / 2;
  const blurP = await liveAlpha(page, '.slide-view.current .sv-live', [[0.5, 0.5], [0.5, 0.5, hP * 0.6, 0], [0.5, 0.5, hP * 1.3, 0], [0.05, 0.05]]);
  const blurA = await liveAlpha(audience, '.audience-view .sv-live', [[0.5, 0.5], [0.5, 0.5, hA * 0.6, 0], [0.5, 0.5, hA * 1.3, 0], [0.05, 0.05]]);
  assert.deepEqual(blurP, [0, 0, 255, 255], 'presenter: sharp inside, blurred outside');
  assert.deepEqual(blurA, [0, 0, 255, 255], 'audience: sharp inside, blurred outside');
  // The blurred layer really is blurred: it differs from the sharp slide somewhere.
  const differs = await audience.evaluate(() => {
    const base = document.querySelector('.audience-view .sv-base');
    const live = document.querySelector('.audience-view .sv-live');
    const a = base.getContext('2d').getImageData(0, 0, base.width, Math.round(base.height * 0.2)).data; // above the sharp hole
    const b = live.getContext('2d').getImageData(0, 0, live.width, Math.round(live.height * 0.2)).data;
    let n = 0;
    for (let i = 0; i < a.length; i += 4 * 13) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++;
    return n;
  });
  assert.ok(differs > 50, `blurred layer differs from the slide (${differs} samples)`);
  await shot(page, '06-presenter-blur');
  await shot(audience, '07-audience-blur');

  step('freezing the audience screen removes the pointer there');
  await page.evaluate(() => document.activeElement?.blur()); // keys go to the app, not a toolbar field
  const audOutside = [[0.05, 0.05], [0.5, 0.5, hA * 1.3, 0]];
  assert.deepEqual(await liveAlpha(audience, '.audience-view .sv-live', audOutside), [255, 255], 'pointer shown before freezing');
  await page.keyboard.press('f');
  await page.waitForTimeout(250);
  assert.deepEqual(await liveAlpha(audience, '.audience-view .sv-live', audOutside), [0, 0], 'frozen: no pointer on the audience screen');
  await hover(page, 0.4, 0.5);
  await page.waitForTimeout(200);
  assert.deepEqual(await liveAlpha(audience, '.audience-view .sv-live', audOutside), [0, 0], 'frozen: pointer stays hidden while moving');
  assert.deepEqual(await liveAlpha(page, '.slide-view.current .sv-live', [[0.05, 0.05]]), [255], 'presenter keeps its own pointer');
  await page.keyboard.press('f');
  await hover(page, 0.5, 0.5);
  await page.waitForTimeout(250);
  assert.deepEqual(await liveAlpha(audience, '.audience-view .sv-live', audOutside), [255, 255], 'unfrozen: pointer back');

  step('pointer leaves the slide: audience pointer hidden');
  await page.mouse.move(5, 300);
  await page.waitForTimeout(250);
  const gone = await liveAlpha(audience, '.audience-view .sv-live', [[0.05, 0.05], [0.5, 0.5, hA * 1.3, 0]]);
  assert.deepEqual(gone, [0, 0]);

  // ---- pointer settings dialog ------------------------------------------------------------
  step('pointer settings dialog (live changes, reset)');
  await page.locator('.toolbar .options .tb-btn[title="Pointer settings…"]').click();
  await page.locator('.pointer-settings').waitFor();
  assert.equal(await page.locator('.pointer-settings section').count(), 3);
  const laserNum = page.locator('.pointer-settings .pointer-row', { hasText: 'Diameter of the dot' }).locator('.sf-num');
  await laserNum.click();
  await laserNum.press('Control+a');
  await laserNum.type('44');
  assert.equal((await pointer(page)).laserSize, 44, 'applies while typing');
  await page.locator('.pointer-settings .swatch[data-color="#1e88e5"]').click();
  assert.equal((await pointer(page)).laserColor, '#1e88e5');
  await shot(page, '08-pointer-settings');
  await page.getByRole('button', { name: 'Reset to Defaults' }).click();
  await page.locator('.pointer-settings').waitFor();
  assert.deepEqual(await pointer(page), { laserColor: '#ff1f1f', laserSize: 26, magnifierZoom: 2, magnifierSize: 420, blurSize: 380, blurStrength: 10 });
  await page.keyboard.press('Escape');
  await page.locator('.pointer-settings').waitFor({ state: 'detached' });
  assert.equal((await settings(page)).tool, 'blur');

  step('stored settings survive a reload');
  await page.locator('.toolbar .options .slider-field', { hasText: 'Area' }).locator('.sf-range').evaluate((el) => {
    el.value = '500';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('F5');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 12');
  assert.equal((await pointer(page)).blurSize, 500);
  assert.equal(await page.locator('.toolbar .options .slider-field', { hasText: 'Area' }).locator('.sf-num').inputValue(), '500');

  step('no window buttons without ?frame=1');
  await page.goto(`${BASE}?open=/tests/decks/demo-overlays.pdf`);
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 12');
  assert.equal(await page.locator('.win-controls').count(), 0);
  assert.equal(await page.locator('.menubar[data-tauri-drag-region]').count(), 0);
  assert.equal(await page.locator('.tb-theme').count(), 1);

  console.log(`\nAll pointer/theme checks passed. Screenshots in ${outDir}`);
} finally {
  await browser.close();
  if (problems.length) {
    console.log(`\nConsole problems (${problems.length}):`);
    for (const p of problems) console.log('  ' + p);
  }
}
