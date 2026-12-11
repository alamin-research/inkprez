// Video support: link options (pdfpc syntax) and the PDF media parser on the demo deck,
// which has one page per way of putting a video into a Beamer PDF (tests/decks/demo-video.tex).
// Run: node tests/unit/video.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { Deck } from '../../src/core/deck.ts';
import { computeFrames } from '../../src/core/frames.ts';
import { expectedTime, isAbsolutePath, isSmallLink, mediaExtension, parseMediaLink, popupRect, videoId } from '../../src/core/video.ts';
import { DEFAULT_EXPORT_OPTIONS, exportAnnotatedPdf } from '../../src/export/pdf-export.ts';
import { embeddedFileData, parsePageMedia, type PageGeometry } from '../../src/pdf/media-parse.ts';

const root = path.resolve(import.meta.dirname, '../..');
let passed = 0;
function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve(fn()).then(
    () => {
      passed++;
      console.log(`  ✓ ${name}`);
    },
    (e: unknown) => {
      console.error(`  ✗ ${name}`);
      throw e;
    },
  );
}

// ---- link targets -----------------------------------------------------------------------

await test('pdfpc options after the file name', () => {
  const r = parseMediaLink('clip.mp4?autostart&loop')!;
  assert.equal(r.path, 'clip.mp4');
  assert.deepEqual(r.options, { autostart: true, loop: true, mute: false, start: 0, end: null });
  const s = parseMediaLink('run:videos/clip.mp4?start=1&stop=3&mute')!;
  assert.equal(s.path, 'videos/clip.mp4');
  assert.deepEqual(s.options, { autostart: false, loop: false, mute: true, start: 1, end: 3 });
  assert.equal(parseMediaLink('clip.mp4?start=5&stop=2')!.options.end, null, 'an end before the start is ignored');
});

await test('file names, file: URLs and absolute paths', () => {
  assert.equal(parseMediaLink('file:clip.webm')!.path, 'clip.webm');
  assert.equal(parseMediaLink('file:///C:/Talks/My%20clip.mp4')!.path, 'C:/Talks/My clip.mp4');
  assert.equal(parseMediaLink('file:///home/me/clip.mp4')!.path, '/home/me/clip.mp4');
  assert.equal(parseMediaLink('file://server/share/clip.mov')!.path, '//server/share/clip.mov');
  assert.equal(parseMediaLink('C:\\Talks\\clip.MP4')!.path, 'C:\\Talks\\clip.MP4');
  assert.equal(parseMediaLink('sound.mp3')!.path, 'sound.mp3');
});

await test('not videos: web links, other files', () => {
  assert.equal(parseMediaLink('https://example.org/clip.mp4'), null);
  assert.equal(parseMediaLink('mailto:me@example.org'), null);
  assert.equal(parseMediaLink('run:script.py'), null);
  assert.equal(parseMediaLink('slides.pdf'), null);
  assert.equal(parseMediaLink(''), null);
});

await test('helpers', () => {
  assert.equal(mediaExtension('a/b/Clip.Final.MP4?x=1'), 'mp4');
  assert.equal(mediaExtension('noext'), '');
  assert.ok(isAbsolutePath('C:\\x.mp4') && isAbsolutePath('\\\\srv\\x.mp4') && isAbsolutePath('/x.mp4'));
  assert.ok(!isAbsolutePath('videos/x.mp4'));
  assert.equal(videoId('file:clip.mp4', { x: 10.2, y: 20.6, w: 100.4, h: 50.5 }), 'file:clip.mp4@10,21,100,51');
  const r = popupRect({ x: 0, y: 0, w: 100, h: 50 });
  assert.ok(Math.abs(r.x - 7) < 1e-9 && Math.abs(r.w - 86) < 1e-9 && Math.abs(r.y - 3.5) < 1e-9);
  const st = { id: 'a', shown: true, playing: true, time: 2, at: 1000, rate: 1, volume: 1, muted: false, full: false };
  assert.equal(expectedTime(st, 3500), 4.5);
  assert.equal(expectedTime({ ...st, playing: false }, 3500), 2);
  assert.equal(expectedTime({ ...st, rate: 2 }, 3500), 7, 'double speed: twice as far');
  assert.equal(expectedTime({ ...st, rate: 0.5 }, 3500), 3.25);
});

// ---- the demo deck ------------------------------------------------------------------------

const deckPath = path.join(root, 'tests/decks/demo-video.pdf');
const clip = new Uint8Array(fs.readFileSync(path.join(root, 'tests/decks/clip.mp4')));
const lib = await PDFDocument.load(fs.readFileSync(deckPath), { updateMetadata: false });
const geometry = (i: number): PageGeometry => {
  const box = lib.getPage(i).getMediaBox();
  // pdf.js viewport at scale 1 for an unrotated page.
  return { width: box.width, height: box.height, transform: [1, 0, 0, -1, -box.x, box.y + box.height] };
};
const media = (page: number) => parsePageMedia(lib, page - 1, geometry(page - 1));

await test('title page: nothing', () => {
  assert.deepEqual(media(1), { videos: [], links: [] });
});

await test('\\movie with showcontrols: click to play', () => {
  const m = media(2);
  assert.equal(m.videos.length, 1);
  const v = m.videos[0];
  assert.deepEqual(v.source, { kind: 'file', target: 'clip.mp4' });
  assert.equal(v.name, 'clip.mp4');
  assert.equal(v.mime, 'video/mp4');
  assert.equal(v.autoplay, false);
  assert.equal(v.loop, false);
  assert.equal(v.popup, false);
  // 6.4 cm x 3.6 cm, below the frame title
  assert.ok(Math.abs(v.rect.w - 181.42) < 0.5 && Math.abs(v.rect.h - 102.05) < 0.5, JSON.stringify(v.rect));
  assert.ok(v.rect.y > 60 && v.rect.y < 80, `top edge in page units: ${v.rect.y}`);
});

await test('\\movie autostart + loop with \\hyperlinkmovie buttons', () => {
  const m = media(3);
  assert.equal(m.videos.length, 1);
  const v = m.videos[0];
  assert.equal(v.autoplay, true, 'the autostart widget is found');
  assert.equal(v.loop, true);
  assert.deepEqual(
    m.links.map((l) => l.op),
    ['pause', 'resume', 'stop'],
  );
  for (const l of m.links) {
    assert.equal(l.videoId, v.id);
    assert.ok(l.rect.y > v.rect.y + v.rect.h, 'buttons are below the video');
  }
});

await test('a video on two overlays keeps its id', () => {
  const a = media(4).videos;
  const b = media(5).videos;
  assert.equal(a.length, 1);
  assert.equal(b.length, 1);
  assert.equal(a[0].autoplay, true);
  assert.equal(a[0].id, b[0].id);
  assert.notEqual(a[0].id, media(3).videos[0].id, 'another frame, another place');
});

await test('media9: video embedded in the PDF', () => {
  const m = media(6);
  assert.equal(m.videos.length, 1);
  const v = m.videos[0];
  assert.equal(v.source.kind, 'embedded');
  assert.equal(v.name, 'clip.mp4');
  assert.equal(v.autoplay, false, 'activate=onclick');
  assert.equal(v.loop, true, 'flashvars loop=true');
  if (v.source.kind !== 'embedded') throw new Error('unreachable');
  const data = embeddedFileData(lib, v.source.ref);
  assert.equal(data.length, clip.length);
  assert.ok(Buffer.from(data).equals(Buffer.from(clip)), 'the embedded bytes are the clip');
});

await test('links to videos are not media annotations', () => {
  assert.deepEqual(media(7), { videos: [], links: [] });
  assert.deepEqual(media(8), { videos: [], links: [] });
  // Their rectangles (pdf.js data): a poster-sized link plays in place, a text link in a pop-up.
  const { width, height } = geometry(6);
  assert.equal(isSmallLink({ x: 135, y: 67, w: 183, h: 104 }, width, height), false);
  assert.equal(isSmallLink({ x: 86.7, y: 114, w: 75.4, h: 11.7 }, width, height), true);
});

await test('Screen annotation with an embedded rendition (LibreOffice style)', () => {
  const m = media(9);
  assert.equal(m.videos.length, 1);
  const v = m.videos[0];
  assert.equal(v.source.kind, 'embedded');
  assert.equal(v.mime, 'video/mp4');
  assert.equal(v.autoplay, false);
  assert.equal(v.audio, false);
  if (v.source.kind !== 'embedded') throw new Error('unreachable');
  assert.ok(Buffer.from(embeddedFileData(lib, v.source.ref)).equals(Buffer.from(clip)));
});

await test('unsupported format and missing file are still found (errors come when loading)', () => {
  assert.deepEqual(media(10).videos.map((v) => [v.name, v.mime]), [['clip.avi', 'video/x-msvideo']]);
  assert.deepEqual(media(11).videos.map((v) => v.name), ['missing.mp4']);
});

await test('Save PDF with Annotations keeps the videos', async () => {
  const deck = Deck.forPdf(lib.getPageCount());
  // Ink across the video on page 2 and the embedded one on page 6.
  const ink = (y: number) => [{ type: 'stroke' as const, id: `v${y}`, tool: 'pen' as const, color: '#e53935', width: 3, opacity: 1, pressure: false, pts: [100, y, 0.5, 350, y, 0.5] }];
  deck.slides[1].items = ink(120);
  deck.slides[5].items = ink(110);
  const labels = Array.from({ length: lib.getPageCount() }, (_, i) => String(i + 1));
  labels[4] = '4'; // pages 4 and 5 are two overlays of one frame
  const frameOf = computeFrames(deck.slides, labels);
  for (const handout of [false, true]) {
    const res = await exportAnnotatedPdf({
      pdfBytes: new Uint8Array(fs.readFileSync(deckPath)), slides: deck.slides, frameOf, notesMode: 'none', labels,
      options: { ...DEFAULT_EXPORT_OPTIONS, handout },
    });
    assert.equal(res.annotatedPages, 2);
    const out = await PDFDocument.load(res.bytes, { updateMetadata: false });
    const find = (pageIndex: number) => {
      const box = out.getPage(pageIndex).getMediaBox();
      return parsePageMedia(out, pageIndex, { width: box.width, height: box.height, transform: [1, 0, 0, -1, -box.x, box.y + box.height] });
    };
    // Handout mode drops page 4 (the first overlay of the frame on pages 4-5).
    const at = (page: number) => find(handout && page > 4 ? page - 2 : page - 1);
    assert.deepEqual(at(2).videos.map((v) => v.id), media(2).videos.map((v) => v.id), `\\movie (handout: ${handout})`);
    assert.deepEqual(at(3).links.map((l) => l.op), ['pause', 'resume', 'stop']);
    assert.equal(at(5).videos[0]?.autoplay, true);
    for (const page of [6, 9]) {
      const v = at(page).videos[0];
      if (v?.source.kind !== 'embedded') throw new Error(`page ${page}: embedded video lost`);
      assert.ok(Buffer.from(embeddedFileData(out, v.source.ref)).equals(Buffer.from(clip)));
    }
  }
});

console.log(`${passed} video tests passed`);
