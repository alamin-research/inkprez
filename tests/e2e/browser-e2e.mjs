// End-to-end UI test in Microsoft Edge (playwright-core) against the Vite dev server.
//   npm run dev                                  (in another terminal)
//   node tests/e2e/browser-e2e.mjs <outDir>      (screenshots + exported PDF go to outDir)
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.INKBEAM_URL ?? 'http://localhost:1420/';
const outDir = process.argv[2] ?? 'tests/out/e2e';
mkdirSync(outDir, { recursive: true });

const problems = [];
const watch = (page, name) => {
  page.on('console', (m) => {
    // The test's own pixel checks (waitRendered) read canvases back; the app never does.
    if (/willReadFrequently/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${name} ${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${name} pageerror] ${e.message}`));
};

const step = (msg) => console.log(`• ${msg}`);
const shot = (page, name) => page.screenshot({ path: join(outDir, `${name}.png`) });

async function counter(page) {
  return (await page.locator('.st-counter').textContent())?.trim();
}

async function waitCounter(page, text) {
  await page.waitForFunction((t) => document.querySelector('.st-counter')?.textContent?.trim() === t, text, { timeout: 15000 });
}

/** Wait until a slide canvas shows something other than plain white. */
async function waitRendered(page, selector = '.slide-view.current .sv-base') {
  await page.waitForFunction(
    (sel) => {
      const c = document.querySelector(sel);
      if (!c || !c.width) return false;
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let inked = 0;
      for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] > 0 && (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245)) inked++; // opaque, not white
      return inked > 20;
    },
    selector,
    { timeout: 20000 },
  );
}

async function draw(page, points, selector = '.slide-view.current .sv-live') {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box, 'live canvas present');
  const at = ([fx, fy]) => [box.x + fx * box.width, box.y + fy * box.height];
  const [x0, y0] = at(points[0]);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const p of points.slice(1)) {
    const [x, y] = at(p);
    await page.mouse.move(x, y, { steps: 6 });
  }
  await page.mouse.up();
}

const deckState = (page) =>
  page.evaluate(() => {
    const app = window.inkbeam;
    return {
      index: app.index,
      frames: app.frameOf,
      notesMode: app.notesMode,
      slides: app.deck.slides.map((s) => ({ kind: s.source.kind, page: s.source.page, items: s.items.map((i) => i.type + (i.tool ? ':' + i.tool : '') + (i.shape ? ':' + i.shape : '')), notes: s.notes })),
    };
  });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  watch(page, 'presenter');

  // ---- open the overlay deck ----------------------------------------------------------
  step('open overlay deck');
  await page.goto(`${BASE}?open=/tests/decks/demo-overlays.pdf`);
  await waitCounter(page, '1 / 12');
  await waitRendered(page);
  await waitRendered(page, '.slide-view.next .sv-base');
  let st = await deckState(page);
  assert.deepEqual(st.frames, [0, 1, 1, 1, 2, 3, 3, 3, 4, 4, 5, 6], 'frames from page labels');
  assert.equal(st.notesMode, 'none');
  await shot(page, '01-opened');

  // ---- draw with the pen (default tool) -------------------------------------------------
  step('pen stroke + autosave');
  await draw(page, [[0.2, 0.75], [0.3, 0.7], [0.4, 0.78], [0.5, 0.72]]);
  st = await deckState(page);
  assert.deepEqual(st.slides[0].items, ['stroke:pen']);
  await page.waitForFunction(() => localStorage.getItem('inkbeam.file:/tests/decks/demo-overlays.inkbeam.json')?.includes('"stroke"'), null, { timeout: 5000 });
  const sidecar = await page.evaluate(() => localStorage.getItem('inkbeam.file:/tests/decks/demo-overlays.inkbeam.json'));
  assert.match(sidecar, /"format": "inkbeam-annotations"/);

  // ---- present: audience window ---------------------------------------------------------
  step('start presentation (F5) -> audience window');
  const [audience] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('F5')]);
  watch(audience, 'audience');
  await audience.setViewportSize({ width: 960, height: 540 });
  await audience.waitForLoadState();
  await waitRendered(audience, '.audience-view .sv-base');
  await page.waitForTimeout(300);
  await shot(audience, '02-audience-slide1');
  assert.equal(await audience.locator('.audience-waiting').isHidden(), true, 'audience shows a slide');

  // ---- overlays: draw on overlay 1 of frame 2, it carries to overlay 2 ---------------------
  step('overlay navigation and carried annotations');
  await page.keyboard.press('ArrowRight');
  await waitCounter(page, '2 / 12');
  await page.keyboard.press('h'); // highlighter
  await draw(page, [[0.1, 0.35], [0.6, 0.35]]);
  await page.keyboard.press('ArrowRight');
  await waitCounter(page, '3 / 12');
  assert.match(await page.locator('.st-frame').textContent(), /Frame 2\/7 · overlay 2\/3/);
  const carried = await page.evaluate(() => window.inkbeam.contentFor(2).items.length);
  assert.equal(carried, 1, 'highlight from overlay 1 visible on overlay 2');
  await page.waitForTimeout(400);
  await shot(page, '03-presenter-overlay2');
  await shot(audience, '04-audience-overlay2');

  // ---- frame navigation -------------------------------------------------------------------
  step('frame navigation (down/up) and jump');
  await page.keyboard.press('ArrowDown');
  await waitCounter(page, '5 / 12');
  await page.keyboard.press('ArrowUp');
  await waitCounter(page, '2 / 12');
  await page.keyboard.type('6');
  await page.keyboard.press('Enter');
  await waitCounter(page, '6 / 12');

  // ---- text tool ---------------------------------------------------------------------------
  step('text annotation');
  await page.keyboard.press('t');
  const live = await page.locator('.slide-view.current .sv-live').boundingBox();
  await page.mouse.click(live.x + live.width * 0.55, live.y + live.height * 0.6);
  await page.locator('.text-editor').waitFor();
  await page.keyboard.type('Grüße ∑ αβ');
  await page.keyboard.press('Escape');
  await page.locator('.text-editor').waitFor({ state: 'detached' });
  st = await deckState(page);
  assert.deepEqual(st.slides[5].items, ['text']);
  assert.equal(await page.evaluate(() => window.inkbeam.deck.slides[5].items[0].text), 'Grüße ∑ αβ', 'typed text kept intact');

  // ---- shapes, undo / redo -------------------------------------------------------------------
  step('arrow + rectangle, undo/redo');
  await page.keyboard.press('a');
  await draw(page, [[0.15, 0.85], [0.45, 0.6]]);
  await page.keyboard.press('r');
  await draw(page, [[0.6, 0.15], [0.9, 0.35]]);
  st = await deckState(page);
  assert.deepEqual(st.slides[5].items, ['text', 'shape:arrow', 'shape:rect']);
  await page.keyboard.press('Control+z');
  st = await deckState(page);
  assert.deepEqual(st.slides[5].items, ['text', 'shape:arrow']);
  await page.keyboard.press('Control+y');
  st = await deckState(page);
  assert.deepEqual(st.slides[5].items, ['text', 'shape:arrow', 'shape:rect']);
  await page.waitForTimeout(300);
  await shot(page, '05-presenter-shapes');
  await shot(audience, '06-audience-shapes');

  // ---- typed notes ------------------------------------------------------------------------------
  step('typed notes');
  await page.locator('.notes-text').click();
  await page.keyboard.type('Mention the convergence proof here.');
  await page.keyboard.press('Escape');
  st = await deckState(page);
  assert.equal(st.slides[5].notes, 'Mention the convergence proof here.');

  // ---- laser and black screen ---------------------------------------------------------------------
  step('laser pointer + black screen');
  await page.keyboard.press('k');
  await page.mouse.move(live.x + live.width * 0.3, live.y + live.height * 0.3);
  await page.mouse.move(live.x + live.width * 0.5, live.y + live.height * 0.4, { steps: 8 });
  await page.waitForTimeout(150);
  await shot(audience, '07-audience-laser');
  await page.keyboard.press('b');
  await page.waitForTimeout(250);
  assert.equal(await audience.locator('.audience-cover.black').count(), 1, 'audience black');
  await page.keyboard.press('b');
  await page.waitForTimeout(250);
  assert.equal(await audience.locator('.audience-cover.normal').count(), 1, 'audience back to normal');

  // ---- keys pressed in the audience window drive the presenter -------------------------------------
  step('keys forwarded from audience window');
  await audience.keyboard.press('ArrowRight');
  await waitCounter(page, '7 / 12');

  // ---- whiteboard ------------------------------------------------------------------------------
  step('whiteboard slide');
  await page.keyboard.press('Escape'); // pointer tool
  await page.keyboard.press('Control+m');
  await waitCounter(page, '8 / 13');
  await draw(page, [[0.2, 0.2], [0.5, 0.5], [0.8, 0.3]]);
  st = await deckState(page);
  assert.equal(st.slides[7].kind, 'blank');
  assert.deepEqual(st.slides[7].items, ['stroke:pen']);
  await page.waitForTimeout(300);
  await shot(page, '08-whiteboard');
  await shot(audience, '09-audience-whiteboard');

  // ---- overview --------------------------------------------------------------------------------
  step('overview');
  await page.keyboard.press('Escape');
  await page.keyboard.press('g');
  await page.locator('.overview-grid').waitFor();
  await page.waitForTimeout(1200);
  await shot(page, '10-overview');
  await page.keyboard.press('Escape');
  await page.locator('.overview-grid').waitFor({ state: 'detached' });

  // ---- export ----------------------------------------------------------------------------------
  step('save PDF with annotations');
  await page.keyboard.press('Control+Shift+S');
  await page.locator('.modal .export-options').waitFor();
  await shot(page, '11-export-dialog');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Choose file…' }).click()]);
  const pdfOut = join(outDir, 'exported-overlays.pdf');
  await download.saveAs(pdfOut);
  assert.equal(download.suggestedFilename(), 'demo-overlays_annotated.pdf');
  await page.locator('.toast.success').waitFor();

  // ---- reload restores the annotations from the sidecar ---------------------------------------------
  step('reload restores annotations');
  await page.keyboard.press('F5'); // stop presenting
  await page.waitForTimeout(300);
  await page.reload();
  await waitCounter(page, '1 / 13');
  st = await deckState(page);
  assert.deepEqual(st.slides[0].items, ['stroke:pen']);
  assert.deepEqual(st.slides[5].items, ['text', 'shape:arrow', 'shape:rect']);
  assert.equal(st.slides[7].kind, 'blank');

  // ---- beamer notes deck (pgfpages, wrong page labels) -------------------------------------------
  step('notes deck');
  await page.goto(`${BASE}?open=/tests/decks/demo-notes.pdf`);
  await waitCounter(page, '1 / 5');
  await waitRendered(page);
  await page.waitForFunction(() => window.inkbeam.notesKeys !== null, null, { timeout: 15000 });
  st = await deckState(page);
  assert.equal(st.notesMode, 'right');
  assert.deepEqual(st.frames, [0, 1, 1, 2, 3], 'frames from notes text');
  await page.keyboard.press('ArrowRight');
  await waitCounter(page, '2 / 5');
  await waitRendered(page, '.slide-view.notes-pdf .sv-base');
  await page.waitForTimeout(300);
  await shot(page, '12-notes-deck');

  console.log(`\nAll e2e checks passed. Screenshots and PDF in ${outDir}`);
} finally {
  await browser.close();
  if (problems.length) {
    console.log(`\nConsole problems (${problems.length}):`);
    for (const p of problems) console.log('  ' + p);
  }
}
