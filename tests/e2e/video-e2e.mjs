// End-to-end test of video playback and of the presentation timer (browser mode, Microsoft
// Edge via playwright-core, against the Vite dev server), with tests/decks/demo-video.pdf:
// one page per way of putting a video into a Beamer PDF.
//   npm run dev                                (in another terminal)
//   node tests/e2e/video-e2e.mjs <outDir>      (screenshots go to outDir)
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.INKPREZ_URL ?? 'http://localhost:1420/';
const outDir = process.argv[2] ?? 'tests/out/video';
mkdirSync(outDir, { recursive: true });

const problems = [];
const watch = (page, name) => {
  page.on('console', (m) => {
    if (/willReadFrequently/.test(m.text())) return; // the test reads canvases back on purpose
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${name} ${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${name} pageerror] ${e.message}`));
};
const step = (msg) => console.log(`• ${msg}`);
const shot = (page, name) => page.screenshot({ path: join(outDir, `${name}.png`) });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The video elements of a window's slide view. */
const videos = (page, view) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(`${sel} .video-box`)].map((box) => {
        const v = box.querySelector('video');
        return { shown: !box.hidden, paused: v.paused, time: v.currentTime, muted: v.muted, ready: v.readyState, src: v.src, error: v.error?.code ?? 0, popup: box.classList.contains('popup'), full: box.classList.contains('full'), rate: v.playbackRate, volume: v.volume, w: box.offsetWidth };
      }),
    view,
  );
const P = '.slide-view.current';
const A = '.audience-view';

async function waitVideo(page, view, test, what, timeout = 8000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await videos(page, view);
    if (last.length && test(last[0])) return last[0];
    await pause(100);
  }
  throw new Error(`${what}: ${JSON.stringify(last)}`);
}

/** Centre of a page rectangle on the presenter screen. */
const centre = (page, rect) =>
  page.evaluate((r) => {
    const app = window.inkprez;
    const css = app.current.pageRectToCss(r);
    const b = app.current.base.getBoundingClientRect();
    return { x: b.left + css.left + css.width / 2, y: b.top + css.top + css.height / 2 };
  }, rect);
const videoRect = (page) => page.evaluate(() => window.inkprez.videos.specs[0].rect);
const clickVideo = async (page) => {
  const c = await centre(page, await videoRect(page));
  await page.mouse.click(c.x, c.y);
};

/** Type the slide number: it jumps once no longer number fits the deck (or after a short pause). */
async function gotoPage(page, n) {
  await page.keyboard.type(String(n));
  await page.waitForFunction((k) => window.inkprez.index === k - 1, n);
}

const timerText = (page) => page.locator('.st-elapsed').textContent();

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  watch(page, 'presenter');
  await page.goto(`${BASE}?open=/tests/decks/demo-video.pdf`);
  await page.waitForFunction(() => document.querySelector('.st-counter')?.textContent?.trim() === '1 / 11');
  await page.keyboard.press('Escape'); // pointer tool: clicks play videos and follow links

  step('a video plays in the presenter window when not presenting (with sound)');
  await gotoPage(page, 2);
  let v = await waitVideo(page, P, (x) => x.ready >= 1, 'presenter video loads');
  assert.equal(v.shown, false, 'the poster in the PDF is shown until the video starts');
  assert.equal(await page.locator(`${P} .video-bar`).count(), 1, 'control bar under the video');
  await clickVideo(page);
  v = await waitVideo(page, P, (x) => !x.paused && x.time > 0.3, 'playing after a click');
  assert.equal(v.shown, true);
  assert.equal(v.muted, false, 'not presenting: the presenter window plays the sound');
  await page.keyboard.press('Alt+q');
  v = await waitVideo(page, P, (x) => x.paused && !x.shown, 'Alt+Q stops');
  assert.ok(v.time < 0.05, `back to the start (${v.time})`);

  step('presenting: the audience window plays in step, with sound; the presenter is muted');
  assert.equal(await timerText(page), '00:00');
  const [audience] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('F5')]);
  watch(audience, 'audience');
  await audience.setViewportSize({ width: 960, height: 540 });
  await waitVideo(audience, A, (x) => x.ready >= 1, 'audience video loads');
  await clickVideo(page);
  await waitVideo(page, P, (x) => !x.paused, 'presenter playing');
  await pause(1500);
  let [pv] = await videos(page, P);
  let [av] = await videos(audience, A);
  assert.ok(!av.paused && av.shown, 'audience plays');
  assert.equal(pv.muted, true, 'presenter muted while presenting');
  assert.equal(av.muted, false, 'audience has the sound');
  assert.ok(Math.abs(pv.time - av.time) < 0.4, `in step: presenter ${pv.time.toFixed(2)} s, audience ${av.time.toFixed(2)} s`);
  await shot(page, '01-presenter-playing');
  await shot(audience, '02-audience-playing');

  step('Alt+P pauses both at the same frame, and plays again');
  await page.keyboard.press('Alt+p');
  await waitVideo(page, P, (x) => x.paused, 'presenter paused');
  av = await waitVideo(audience, A, (x) => x.paused, 'audience paused');
  [pv] = await videos(page, P);
  assert.ok(Math.abs(pv.time - av.time) < 0.1, `same position: ${pv.time} / ${av.time}`);
  await page.keyboard.press('Alt+p');
  await waitVideo(audience, A, (x) => !x.paused, 'audience plays again');

  step('seek bar moves both');
  await page.locator(`${P} .vb-seek`).evaluate((el) => {
    el.value = '250';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.keyboard.press('Alt+p');
  av = await waitVideo(audience, A, (x) => x.paused, 'paused after seeking');
  [pv] = await videos(page, P);
  assert.ok(Math.abs(pv.time - av.time) < 0.1 && pv.time < 2, `seeked to a quarter: ${pv.time} / ${av.time}`);

  step('speed, volume, mute and full slide follow on the audience screen');
  await page.locator(`${P} .vb-rate`).selectOption('2');
  await page.keyboard.press('Alt+p');
  av = await waitVideo(audience, A, (x) => x.rate === 2 && !x.paused, 'audience at double speed');
  assert.equal((await videos(page, P))[0].rate, 2);
  await pause(1000);
  [pv] = await videos(page, P);
  [av] = await videos(audience, A);
  assert.ok(Math.abs(pv.time - av.time) < 0.6, `in step at 2x: ${pv.time} / ${av.time}`);
  await page.locator(`${P} .vb-volume`).evaluate((el) => {
    el.value = '40';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await waitVideo(audience, A, (x) => Math.abs(x.volume - 0.4) < 0.01, 'audience volume 40 %');
  await page.locator(`${P} .vb-mute`).click();
  await waitVideo(audience, A, (x) => x.muted, 'audience muted');
  assert.equal((await videos(page, P))[0].muted, true, 'presenter stays muted');
  await page.locator(`${P} .vb-mute`).click();
  await waitVideo(audience, A, (x) => !x.muted && Math.abs(x.volume - 0.4) < 0.01, 'sound back at 40 %');
  const placedW = (await videos(audience, A))[0].w;
  await page.locator(`${P} .vb-full`).click();
  await waitVideo(page, P, (x) => x.full, 'presenter: video fills the slide');
  av = await waitVideo(audience, A, (x) => x.full && x.w > placedW * 1.3, 'audience: video fills the slide');
  const slideW = await audience.evaluate((s) => document.querySelector(`${s} .sv-live`).getBoundingClientRect().width, A);
  assert.ok(Math.abs(av.w - slideW) < 3, `full slide width: ${av.w} / ${slideW}`);
  await shot(page, '01b-presenter-full');
  await shot(audience, '02b-audience-full');
  await page.keyboard.press('Escape');
  await waitVideo(audience, A, (x) => !x.full && Math.abs(x.w - placedW) < 2, 'Esc: back to its place');
  await page.locator(`${P} .vb-rate`).selectOption('1');
  await waitVideo(audience, A, (x) => x.rate === 1, 'audience back to normal speed');
  await page.keyboard.press('Alt+p');
  await waitVideo(audience, A, (x) => x.paused, 'paused');

  step('black screen pauses the video; it does not start again by itself');
  await page.keyboard.press('Alt+p');
  await waitVideo(audience, A, (x) => !x.paused, 'playing');
  await page.keyboard.press('b');
  await waitVideo(page, P, (x) => x.paused, 'presenter paused by black screen');
  await waitVideo(audience, A, (x) => x.paused, 'audience paused by black screen');
  await page.keyboard.press('b');
  await pause(600);
  assert.ok((await videos(audience, A))[0].paused, 'still paused after the black screen');

  step('freezing stops the audience video; unfreezing catches up');
  await page.keyboard.press('Alt+p');
  await waitVideo(audience, A, (x) => !x.paused, 'playing');
  await page.keyboard.press('f');
  await waitVideo(audience, A, (x) => x.paused, 'audience paused while frozen');
  assert.ok(!(await videos(page, P))[0].paused, 'presenter keeps playing');
  await page.keyboard.press('f');
  av = await waitVideo(audience, A, (x) => !x.paused, 'audience plays again');
  [pv] = await videos(page, P);
  assert.ok(Math.abs(pv.time - av.time) < 0.5, `caught up: ${pv.time} / ${av.time}`);

  step('ink is drawn over a playing video, on both screens');
  await page.keyboard.press('p');
  const r = await videoRect(page);
  const a = await centre(page, { x: r.x + r.w * 0.2, y: r.y + r.h * 0.5, w: 0, h: 0 });
  const b = await centre(page, { x: r.x + r.w * 0.8, y: r.y + r.h * 0.5, w: 0, h: 0 });
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
  const inkAt = (pg, sel) =>
    pg.evaluate((s) => {
      const c = document.querySelector(`${s} .sv-media-ink`);
      if (!c.width) return 0;
      return c.getContext('2d').getImageData(Math.round(c.width / 2), 0, 1, c.height).data.filter((_, i) => i % 4 === 3 && _ > 0).length;
    }, sel);
  await page.waitForFunction(() => document.querySelector('.slide-view.current .sv-media-ink').width > 0);
  assert.ok((await inkAt(page, P)) > 0, 'presenter: ink above the video');
  await audience.waitForFunction(() => document.querySelector('.audience-view .sv-media-ink').width > 0);
  assert.ok((await inkAt(audience, A)) > 0, 'audience: ink above the video');
  await shot(audience, '03-audience-ink-over-video');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');

  step('the magnifier shows the moving video');
  await page.keyboard.press('Alt+q');
  await page.keyboard.press('Alt+p'); // from the start: 4 s of video
  await waitVideo(page, P, (x) => !x.paused && x.shown, 'playing again');
  await page.keyboard.press('m');
  // Over the running counter of the test clip.
  const counter = await centre(page, { x: r.x + r.w * 0.86, y: r.y + r.h * 0.5, w: 0, h: 0 });
  await page.mouse.move(counter.x - 5, counter.y - 5);
  await page.mouse.move(counter.x, counter.y, { steps: 3 });
  const lens = () =>
    page.evaluate(() => {
      const c = document.querySelector('.slide-view.current .sv-live');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3]) sum = (sum * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) % 1000003;
      return sum;
    });
  await pause(300);
  const l1 = await lens();
  await pause(1200);
  const l2 = await lens();
  assert.notEqual(l1, l2, 'the lens is redrawn while the video plays');
  await shot(page, '03b-presenter-magnifier-on-video');
  await page.keyboard.press('Escape');

  step('autostart and loop; \\hyperlinkmovie buttons');
  await gotoPage(page, 3);
  pv = await waitVideo(page, P, (x) => !x.paused && x.shown, 'autostart on arrival');
  await waitVideo(audience, A, (x) => !x.paused && x.shown, 'audience autostarts too');
  assert.equal(await page.evaluate(() => document.querySelector('.slide-view.current video').loop), true, 'loops');
  const links = await page.evaluate(() => window.inkprez.videos.links);
  assert.deepEqual(
    links.map((l) => l.op),
    ['pause', 'resume', 'stop'],
  );
  const press = async (i) => {
    const c = await centre(page, links[i].rect);
    await page.mouse.click(c.x, c.y);
  };
  await press(0);
  await waitVideo(audience, A, (x) => x.paused && x.shown, 'Pause button');
  await press(1);
  await waitVideo(audience, A, (x) => !x.paused, 'Resume button');
  await press(2);
  await waitVideo(audience, A, (x) => x.paused && !x.shown, 'Stop button');

  step('a video on two overlays keeps playing');
  await gotoPage(page, 4);
  await waitVideo(page, P, (x) => !x.paused && x.time > 1, 'autostart on overlay 1');
  await page.evaluate(() => (document.querySelector('.slide-view.current video').dataset.mark = 'same'));
  const before = (await videos(page, P))[0].time;
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => window.inkprez.index === 4);
  assert.equal(await page.evaluate(() => document.querySelector('.slide-view.current video')?.dataset.mark), 'same', 'same video element');
  pv = (await videos(page, P))[0];
  assert.ok(!pv.paused && pv.time >= before, `continues: ${before} -> ${pv.time}`);
  av = await waitVideo(audience, A, (x) => !x.paused, 'audience continues');
  assert.ok(av.time > 0.8, `audience did not restart (${av.time})`);

  step('media9: video embedded in the PDF');
  await gotoPage(page, 6);
  await waitVideo(page, P, (x) => x.ready >= 1, 'embedded video loads');
  await clickVideo(page);
  pv = await waitVideo(page, P, (x) => !x.paused && x.time > 0.2, 'embedded video plays');
  av = await waitVideo(audience, A, (x) => !x.paused, 'audience plays the embedded video');
  assert.ok(pv.src.startsWith('blob:') && av.src.startsWith('blob:'), 'extracted from the PDF in each window');

  step('link with pdfpc options: autostart + loop');
  await gotoPage(page, 7);
  await waitVideo(page, P, (x) => !x.paused && x.shown, 'link video autostarts');
  await waitVideo(audience, A, (x) => !x.paused && x.shown, 'audience too');

  step('small text link: pop-up player, seconds 1 to 3, closes at the end');
  await gotoPage(page, 8);
  await waitVideo(page, P, (x) => x.ready >= 1, 'loads');
  await clickVideo(page);
  pv = await waitVideo(page, P, (x) => !x.paused && x.shown, 'pop-up plays');
  assert.ok(pv.popup && pv.time >= 0.95, `pop-up from second 1 (${pv.time})`);
  await audience.locator(`${A} .video-backdrop`).waitFor({ state: 'visible', timeout: 3000 }); // audience: slide dimmed behind the player
  await shot(audience, '04-audience-popup');
  pv = await waitVideo(page, P, (x) => x.paused && !x.shown, 'closes after second 3', 6000);
  assert.ok(pv.time >= 2.9 && pv.time < 3.4, `stopped at ${pv.time}`);
  await waitVideo(audience, A, (x) => x.paused && !x.shown, 'audience pop-up closes');

  step('Screen annotation with an embedded clip (LibreOffice style)');
  await gotoPage(page, 9);
  await waitVideo(page, P, (x) => x.ready >= 1, 'loads');
  await clickVideo(page);
  await waitVideo(audience, A, (x) => !x.paused && x.src.startsWith('blob:'), 'plays on both');

  step('unsupported format and missing file: messages, nothing breaks');
  await gotoPage(page, 10);
  await page.locator('.toast.error', { hasText: 'clip.avi cannot be played' }).waitFor();
  assert.equal(await page.locator(`${P} .video-bar.failed`).count(), 1);
  await gotoPage(page, 11);
  await page.locator('.toast.error', { hasText: 'Video not found: missing.mp4' }).waitFor();
  await shot(page, '05-presenter-missing');

  step('slide change stops the video');
  await gotoPage(page, 2);
  await clickVideo(page);
  await waitVideo(audience, A, (x) => !x.paused, 'playing');
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => window.inkprez.index === 0);
  assert.equal((await videos(page, P)).length, 0, 'no video on the title page');
  await audience.waitForFunction(() => !document.querySelector('.audience-view video'));

  step('stopping the presentation stops and resets the timer');
  const running = await timerText(page);
  assert.notEqual(running, '00:00', 'the timer ran during the presentation');
  await gotoPage(page, 2);
  await clickVideo(page);
  await waitVideo(page, P, (x) => !x.paused, 'playing');
  await Promise.all([audience.waitForEvent('close'), page.keyboard.press('F5')]);
  await page.locator('.toast', { hasText: 'Presentation ended after' }).waitFor();
  assert.equal(await timerText(page), '00:00', 'reset');
  await pause(1300);
  assert.equal(await timerText(page), '00:00', 'stopped');
  pv = (await videos(page, P))[0];
  assert.ok(pv.paused && !pv.shown && pv.muted === false, 'video stopped, sound back on the presenter');

  step('closing the audience window itself also ends the presentation');
  const [aud2] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('F5')]);
  await page.waitForFunction(() => window.inkprez.presenting);
  await pause(1200);
  assert.notEqual(await timerText(page), '00:00');
  await aud2.close();
  await page.waitForFunction(() => !window.inkprez.presenting, null, { timeout: 5000 });
  assert.equal(await timerText(page), '00:00');

  step('a rehearsal with F9 does not count: the talk is timed from zero');
  const elapsed = () => page.evaluate(() => window.inkprez.timer.elapsed());
  await page.keyboard.press('F9');
  await pause(1200);
  assert.ok((await elapsed()) > 1000, 'F9 runs the timer outside a presentation');
  const [aud3] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('F5')]);
  await page.waitForFunction(() => window.inkprez.presenting);
  const atStart = await elapsed();
  assert.ok(atStart < 800, `timed from zero (${Math.round(atStart)} ms)`);
  await Promise.all([aud3.waitForEvent('close'), page.keyboard.press('F5')]);
  await page.waitForFunction(() => !window.inkprez.presenting);
  assert.equal(await page.evaluate(() => window.inkprez.timer.running), false);
  assert.equal(await timerText(page), '00:00');

  console.log(`\nAll video and timer checks passed. Screenshots in ${outDir}`);
} finally {
  await browser.close();
  if (problems.length) {
    console.log(`\nConsole problems (${problems.length}):`);
    for (const p of problems) console.log('  ' + p);
  }
}
