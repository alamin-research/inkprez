// Takes the screenshots used by the documentation (doc/screenshots) from the real UI,
// running in Microsoft Edge (browser mode, light theme, app title bar via ?frame=1).
//   npm run dev                      (in another terminal)
//   npm run docs:screenshots
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.INKPREZ_URL ?? 'http://localhost:1420/';
const out = join(root, 'doc', 'screenshots');
mkdirSync(out, { recursive: true });

const shot = async (target, name, opts = {}) => {
  // Transient notifications (e.g. "Only one display detected…") would cover the screenshots.
  const page = typeof target.page === 'function' ? target.page() : target;
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await target.screenshot({ path: join(out, `${name}.png`), ...opts });
  console.log(`  ${name}.png`);
};
const waitCounter = (page, text) => page.waitForFunction((t) => document.querySelector('.st-counter')?.textContent?.trim() === t, text, { timeout: 20000 });

async function waitRendered(page, selector) {
  await page.waitForFunction(
    (sel) => {
      const c = document.querySelector(sel);
      if (!c || !c.width) return false;
      const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
      let inked = 0;
      for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] > 0 && (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245)) inked++;
      return inked > 20;
    },
    selector,
    { timeout: 20000 },
  );
}

/** Mouse positions as fractions of the current slide. */
async function at(page, fx, fy) {
  const b = await page.locator('.slide-view.current .sv-live').boundingBox();
  return [b.x + fx * b.width, b.y + fy * b.height];
}

async function draw(page, pts, steps = 5) {
  const [x0, y0] = await at(page, ...pts[0]);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const p of pts.slice(1)) {
    const [x, y] = await at(page, ...p);
    await page.mouse.move(x, y, { steps });
  }
  await page.mouse.up();
}

async function glide(page, from, to, steps = 10) {
  const [x0, y0] = await at(page, ...from);
  const [x1, y1] = await at(page, ...to);
  await page.mouse.move(x0, y0);
  await page.mouse.move(x1, y1, { steps });
}

const ellipse = (cx, cy, rx, ry, n = 36) => Array.from({ length: n + 3 }, (_, i) => [cx + rx * Math.cos((i / n) * 2 * Math.PI - 0.4), cy + ry * Math.sin((i / n) * 2 * Math.PI - 0.4)]);

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  console.log('Welcome screen');
  await page.goto(`${BASE}?frame=1`);
  await page.locator('.welcome').waitFor();
  await page.waitForTimeout(300);
  await shot(page, 'welcome');

  console.log('Presenter with annotations');
  await page.goto(`${BASE}?open=/tests/decks/demo-overlays.pdf&frame=1`);
  await waitCounter(page, '1 / 12');
  await waitRendered(page, '.slide-view.current .sv-base');
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await waitCounter(page, '5 / 12');
  await waitRendered(page, '.slide-view.current .sv-base');
  await page.keyboard.press('p');
  await draw(page, ellipse(0.62, 0.5, 0.13, 0.17), 2);
  await page.keyboard.press('h');
  await draw(page, [[0.08, 0.86], [0.5, 0.86]]);
  await page.keyboard.press('a');
  await draw(page, [[0.25, 0.42], [0.45, 0.47]]);
  await page.keyboard.press('t');
  {
    const [x, y] = await at(page, 0.08, 0.38);
    await page.mouse.click(x, y);
    await page.locator('.text-editor').waitFor();
    await page.keyboard.type('maximum here');
    await page.keyboard.press('Escape');
  }
  await page.locator('.notes-text').click();
  await page.keyboard.type('Point out the maximum, then ask what happens for larger x.');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await page.mouse.move(1, 400);
  await page.waitForTimeout(400);
  await shot(page, 'presenter');
  await shot(page.locator('.menubar'), 'titlebar');
  await shot(page.locator('.toolbar'), 'toolbar');
  await shot(page.locator('.statusbar'), 'statusbar');

  console.log('Menus');
  await page.locator('.menu-top', { hasText: 'Tools' }).dispatchEvent('pointerdown');
  await page.waitForTimeout(200);
  {
    const list = await page.locator('.menu-list').boundingBox();
    await shot(page, 'menu-tools', { clip: { x: 0, y: 0, width: Math.min(1440, list.x + list.width + 24), height: Math.min(810, list.y + list.height + 16) } });
  }
  await page.keyboard.press('Escape');

  console.log('Audience window');
  const [audience] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('F5')]);
  await audience.setViewportSize({ width: 960, height: 540 });
  await waitRendered(audience, '.audience-view .sv-base');
  await page.waitForFunction(() => window.inkprez.audienceSlidePx === 960);
  await page.waitForTimeout(400);
  await shot(audience, 'audience');

  console.log('Pointers');
  await page.keyboard.press('k');
  await glide(page, [0.3, 0.65], [0.55, 0.52], 14);
  await page.waitForTimeout(60);
  await shot(audience, 'pointer-laser');
  await shot(page.locator('.toolbar'), 'toolbar-laser');

  await page.keyboard.press('m');
  await glide(page, [0.5, 0.5], [0.6, 0.47], 6);
  await page.waitForTimeout(900); // sharp lens image
  await glide(page, [0.6, 0.47], [0.6, 0.48], 2);
  await page.waitForTimeout(200);
  await shot(audience, 'pointer-magnifier');
  await shot(page.locator('.toolbar'), 'toolbar-magnifier');

  await page.keyboard.press('s');
  await glide(page, [0.5, 0.5], [0.62, 0.5], 6);
  await page.waitForTimeout(400);
  await shot(audience, 'pointer-blur');
  await shot(page.locator('.toolbar'), 'toolbar-blur');
  await shot(page, 'presenter-blur');

  await page.locator('.toolbar .options .tb-btn[title="Pointer settings…"]').click();
  await page.locator('.pointer-settings').waitFor();
  await page.waitForTimeout(200);
  await shot(page.locator('.modal'), 'pointer-settings');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');

  console.log('Overview, export, shortcuts');
  await page.keyboard.press('g');
  await page.locator('.overview-grid').waitFor();
  await page.waitForTimeout(1500);
  await shot(page, 'overview');
  await page.keyboard.press('Escape');

  await page.keyboard.press('Control+Shift+S');
  await page.locator('.modal .export-options').waitFor();
  await page.waitForTimeout(200);
  await shot(page.locator('.modal'), 'export-dialog');
  await page.keyboard.press('Escape');

  await page.keyboard.press('F1');
  await page.locator('.modal .shortcuts').waitFor();
  await page.waitForTimeout(200);
  await shot(page.locator('.modal'), 'shortcuts');
  await page.keyboard.press('Escape');

  console.log('Whiteboard');
  await page.keyboard.press('Control+m');
  await waitCounter(page, '6 / 13');
  await draw(page, [[0.15, 0.7], [0.25, 0.3], [0.35, 0.7], [0.45, 0.3], [0.55, 0.7]], 6);
  await page.keyboard.press('r');
  await draw(page, [[0.62, 0.3], [0.88, 0.7]]);
  await page.keyboard.press('p');
  await page.mouse.move(1, 400);
  await page.waitForTimeout(300);
  await shot(page, 'whiteboard');

  console.log('Dark theme');
  await page.locator('.tb-theme').click();
  await page.keyboard.press('ArrowLeft');
  await waitCounter(page, '5 / 13');
  await page.waitForTimeout(500);
  await shot(page, 'dark-theme');
  await page.locator('.tb-theme').click();
  await page.keyboard.press('F5'); // stop presenting

  console.log('Beamer notes deck');
  await page.goto(`${BASE}?open=/tests/decks/demo-notes.pdf&frame=1`);
  await waitCounter(page, '1 / 5');
  await page.keyboard.press('ArrowRight');
  await waitCounter(page, '2 / 5');
  await waitRendered(page, '.slide-view.notes-pdf .sv-base');
  await page.waitForTimeout(500);
  await shot(page, 'notes-deck');

  console.log('Video');
  await page.goto(`${BASE}?open=/tests/decks/demo-video.pdf&frame=1`);
  await waitCounter(page, '1 / 11');
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await waitCounter(page, '2 / 11');
  await waitRendered(page, '.slide-view.current .sv-base');
  await page.keyboard.press('Escape'); // pointer tool: a click plays the video
  {
    const c = await page.evaluate(() => {
      const app = window.inkprez;
      const css = app.current.pageRectToCss(app.videos.specs[0].rect);
      const b = app.current.base.getBoundingClientRect();
      return { x: b.left + css.left + css.width / 2, y: b.top + css.top + css.height / 2, bottom: b.top + css.top + css.height };
    });
    await page.mouse.click(c.x, c.y);
    await page.waitForFunction(() => (document.querySelector('.slide-view.current video')?.currentTime ?? 0) > 2.2, null, { timeout: 15000 });
    await page.keyboard.press('Alt+p'); // paused: a steady picture
    await page.mouse.move(c.x, c.bottom - 12); // over the control bar, which is then fully opaque
    await page.waitForTimeout(400);
  }
  await shot(page.locator('.slide-view.current'), 'video');

  if (errors.length) console.log('Page errors:\n  ' + errors.join('\n  '));
  console.log(`Screenshots written to ${out}`);
} finally {
  await browser.close();
}
