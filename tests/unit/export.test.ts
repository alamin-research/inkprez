// Export pipeline test against real beamer PDFs. Run: node tests/unit/export.test.ts [outDir]
// Writes annotated PDFs to outDir (default tests/out) for visual inspection.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { Deck } from '../../src/core/deck.ts';
import { computeFrames } from '../../src/core/frames.ts';
import { parseSidecar, serializeDeck } from '../../src/core/sidecar.ts';
import type { Item, Slide } from '../../src/core/types.ts';
import { exportAnnotatedPdf, DEFAULT_EXPORT_OPTIONS } from '../../src/export/pdf-export.ts';

const root = path.resolve(import.meta.dirname, '../..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'tests/out'));
fs.mkdirSync(outDir, { recursive: true });
const font = new Uint8Array(fs.readFileSync(path.join(root, 'node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf')));

function wave(x0: number, y0: number, len: number, amp: number, pressure: boolean): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    pts.push(x0 + t * len, y0 + Math.sin(t * Math.PI * 4) * amp, pressure ? 0.2 + 0.8 * Math.sin(t * Math.PI) : 0.5);
  }
  return pts;
}

let n = 0;
const id = () => `t${++n}`;
const pen = (pts: number[], color = '#e53935', width = 2.5, pressure = true): Item =>
  ({ type: 'stroke', id: id(), tool: 'pen', color, width, opacity: 1, pressure, pts });
const hl = (pts: number[], color = '#ffd400'): Item =>
  ({ type: 'stroke', id: id(), tool: 'highlighter', color, width: 14, opacity: 0.4, pressure: false, pts });
const shape = (s: 'line' | 'arrow' | 'rect' | 'ellipse', x1: number, y1: number, x2: number, y2: number, color = '#1e88e5', fill: string | null = null): Item =>
  ({ type: 'shape', id: id(), shape: s, color, width: 2, opacity: 1, fill, x1, y1, x2, y2 });
const text = (x: number, y: number, t: string, size = 14, color = '#2e7d32'): Item =>
  ({ type: 'text', id: id(), color, size, x, y, text: t });

async function pageCount(bytes: Uint8Array): Promise<number> {
  return (await PDFDocument.load(bytes)).getPageCount();
}

// ---- 1. overlay deck --------------------------------------------------------------------
{
  const pdf = new Uint8Array(fs.readFileSync(path.join(root, 'tests/decks/demo-overlays.pdf')));
  const labels = ['1', '2', '2', '2', '3', '4', '4', '4', '5', '5', '6', '7'];
  const deck = Deck.forPdf(12);
  const s = deck.slides;
  s[0].items = [pen(wave(60, 200, 330, 8, true)), text(30, 20, 'Hello ∑ αβγ — Grüße\nsecond line', 16)];
  s[1].items = [hl([90, 82, 0.5, 290, 82, 0.5]), shape('rect', 60, 70, 320, 96, '#8e24aa')];
  s[2].items = [shape('arrow', 380, 140, 300, 108, '#e53935')];
  s[4].items = [shape('ellipse', 140, 40, 260, 110, '#ff6d00', '#fff3e0'), shape('line', 20, 230, 430, 230)];
  s[5].notes = 'Typed note on the pause frame';
  const board: Slide = Deck.newSlide({ kind: 'blank', width: 453.54, height: 255.12, pattern: 'grid' }, [
    pen(wave(40, 120, 360, 30, false), '#1e88e5', 3, false),
    text(40, 30, 'Whiteboard: x² + y² = r²', 18, '#000000'),
  ]);
  s.splice(5, 0, board);
  const frameOf = computeFrames(s, labels);
  assert.deepEqual(frameOf.slice(0, 8), [0, 1, 1, 1, 2, 3, 4, 4], 'frames from beamer labels');

  const res = await exportAnnotatedPdf({
    pdfBytes: pdf, slides: s, frameOf, notesMode: 'none', labels, fontBytes: font,
    options: { ...DEFAULT_EXPORT_OPTIONS, notesAsComments: true },
  });
  assert.equal(res.pageCount, 13);
  assert.equal(await pageCount(res.bytes), 13);
  assert.equal(res.warnings.length, 0);
  fs.writeFileSync(path.join(outDir, 'overlays-annotated.pdf'), res.bytes);

  const handout = await exportAnnotatedPdf({
    pdfBytes: pdf, slides: s, frameOf, notesMode: 'none', labels, fontBytes: font,
    options: { ...DEFAULT_EXPORT_OPTIONS, handout: true },
  });
  assert.equal(handout.pageCount, 8, '7 frames + 1 whiteboard');
  fs.writeFileSync(path.join(outDir, 'overlays-handout.pdf'), handout.bytes);

  // Sidecar round trip.
  const json = serializeDeck(s, { generator: 'test', pdfFile: 'demo-overlays.pdf', pages: 12, fingerprint: 'abc', labels, notesMode: 'auto' });
  fs.writeFileSync(path.join(outDir, 'overlays.inkprez.json'), json);
  const back = parseSidecar(json, 12, 'abc');
  assert.equal(back.slides.length, 13);
  assert.equal(back.slides[5].source.kind, 'blank');
  assert.equal(back.slides[6].notes, 'Typed note on the pause frame');
  // Coordinates are stored rounded to 0.01 pt.
  const a0 = s[0].items[0], b0 = back.slides[0].items[0];
  assert.ok(a0.type === 'stroke' && b0.type === 'stroke' && a0.pts.length === b0.pts.length);
  assert.ok(a0.pts.every((v, i) => Math.abs(v - b0.pts[i]) <= 0.006), 'points survive the round trip');
  assert.deepEqual(back.slides[0].items[1], s[0].items[1]);
  assert.equal(back.warnings.length, 0);
  const legacy = parseSidecar(json.replace('inkprez-annotations', 'inkbeam-annotations'), 12, 'abc');
  assert.equal(legacy.slides.length, 13, 'previously named sidecars remain readable');
  const fewer = parseSidecar(json, 10, 'zzz');
  assert.equal(fewer.slides.length, 11);
  assert.equal(fewer.warnings.length, 1, 'page-count warning (dropped pages 11-12 had no annotations)');
  s[11].items = [shape('line', 0, 0, 10, 10)];
  const lossy = parseSidecar(serializeDeck(s, { generator: 'test', pdfFile: 'x.pdf', pages: 12, fingerprint: null, labels, notesMode: 'auto' }), 10, null);
  assert.ok(lossy.lossy && lossy.warnings.length === 2, 'dropping annotated pages is reported');
  s[11].items = [];
  console.log('overlay deck: ok');
}

// ---- 2. notes-on-second-screen deck -----------------------------------------------------
{
  const pdf = new Uint8Array(fs.readFileSync(path.join(root, 'tests/decks/demo-notes.pdf')));
  const deck = Deck.forPdf(5);
  const s = deck.slides;
  s[1].items = [pen(wave(30, 150, 300, 10, true)), shape('rect', 20, 60, 340, 120)];
  s[3].items = [text(20, 200, 'annotated slide half', 12, '#c62828')];
  const frameOf = s.map((_, i) => i);
  for (const crop of [false, true]) {
    const res = await exportAnnotatedPdf({
      pdfBytes: pdf, slides: s, frameOf, notesMode: 'right', labels: null, fontBytes: font,
      options: { ...DEFAULT_EXPORT_OPTIONS, cropToSlide: crop },
    });
    const out = await PDFDocument.load(res.bytes);
    const { width, height } = out.getPage(0).getSize();
    console.log(`notes deck crop=${crop}: ${out.getPageCount()} pages, ${width.toFixed(1)} x ${height.toFixed(1)}`);
    if (crop) assert.ok(Math.abs(width - 363.0) < 1.5, 'cropped to slide half');
    fs.writeFileSync(path.join(outDir, `notes-annotated${crop ? '-cropped' : ''}.pdf`), res.bytes);
  }
  console.log('notes deck: ok');
}
console.log('all export tests passed; output in', outDir);
