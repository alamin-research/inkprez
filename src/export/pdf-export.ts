import fontkit from '@pdf-lib/fontkit';
import {
  LineCapStyle,
  LineJoinStyle,
  PDFContentStream,
  PDFDocument,
  PDFHexString,
  PDFName,
  appendBezierCurve,
  beginText,
  closePath,
  concatTransformationMatrix,
  endText,
  fill,
  fillAndStroke,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  setFillingRgbColor,
  setFontAndSize,
  setGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  setTextMatrix,
  showText,
  stroke,
  type PDFFont,
  type PDFOperator,
  type PDFPage,
} from 'pdf-lib';
import { slideRegion } from '../core/frames.ts';
import { strokeOutline } from '../core/freehand.ts';
import { outlinePath, patternLayers, shapePath, type PathSink } from '../core/paths.ts';
import { lineBaseline, textLines } from '../core/text.ts';
import type { BlankPattern, Item, NotesMode, Rect, Slide } from '../core/types.ts';
import { hexToRgb } from '../core/util.ts';

export interface ExportOptions {
  /** Repeat annotations of earlier overlays on the later overlays of a frame. */
  carryOverlays: boolean;
  /** One page per frame (its last overlay) carrying the annotations of all its overlays. */
  handout: boolean;
  includeWhiteboards: boolean;
  /** Typed notes become PDF sticky-note comments. */
  notesAsComments: boolean;
  /** Drop the beamer notes half of each page (only when a notes mode is active). */
  cropToSlide: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  carryOverlays: true,
  handout: false,
  includeWhiteboards: true,
  notesAsComments: false,
  cropToSlide: false,
};

/** Display geometry of a PDF page: pdf.js viewport at scale 1 (user space -> display). */
export interface PageGeometry {
  width: number;
  height: number;
  transform: number[];
}

export interface ExportInput {
  pdfBytes: Uint8Array;
  slides: Slide[];
  frameOf: number[];
  notesMode: NotesMode;
  /** Per PDF page; computed from the PDF itself when omitted. */
  geometry?: PageGeometry[];
  labels?: (string | null)[] | null;
  /** DejaVu Sans; needed only when there are text annotations. */
  fontBytes?: Uint8Array | null;
  options: ExportOptions;
  producer?: string;
}

export interface ExportResult {
  bytes: Uint8Array;
  pageCount: number;
  annotatedPages: number;
  warnings: string[];
}

type Mat = [number, number, number, number, number, number];

function invert(m: number[]): Mat {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

function apply(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

const q3 = (v: number) => Math.round(v * 1000) / 1000;

/** Same computation as pdf.js' PageViewport at scale 1 (crop box clipped to media box). */
export function geometryFromPage(page: PDFPage): PageGeometry {
  const norm = (b: { x: number; y: number; width: number; height: number }) => ({
    x0: Math.min(b.x, b.x + b.width),
    y0: Math.min(b.y, b.y + b.height),
    x1: Math.max(b.x, b.x + b.width),
    y1: Math.max(b.y, b.y + b.height),
  });
  const media = norm(page.getMediaBox());
  const crop = norm(page.getCropBox());
  let x0 = Math.max(crop.x0, media.x0), y0 = Math.max(crop.y0, media.y0);
  let x1 = Math.min(crop.x1, media.x1), y1 = Math.min(crop.y1, media.y1);
  if (x1 <= x0 || y1 <= y0) ({ x0, y0, x1, y1 } = media);
  const rotation = (((page.getRotation().angle ?? 0) % 360) + 360) % 360;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let [rA, rB, rC, rD] = [1, 0, 0, -1];
  if (rotation === 90) [rA, rB, rC, rD] = [0, 1, 1, 0];
  else if (rotation === 180) [rA, rB, rC, rD] = [-1, 0, 0, 1];
  else if (rotation === 270) [rA, rB, rC, rD] = [0, -1, -1, 0];
  const swap = rA === 0;
  const offX = swap ? Math.abs(cy - y0) : Math.abs(cx - x0);
  const offY = swap ? Math.abs(cx - x0) : Math.abs(cy - y0);
  return {
    width: swap ? y1 - y0 : x1 - x0,
    height: swap ? x1 - x0 : y1 - y0,
    transform: [rA, rB, rC, rD, offX - rA * cx - rC * cy, offY - rB * cx - rD * cy],
  };
}

class OpSink implements PathSink {
  ops: PDFOperator[] = [];
  moveTo(x: number, y: number) {
    this.ops.push(moveTo(q3(x), q3(y)));
  }
  lineTo(x: number, y: number) {
    this.ops.push(lineTo(q3(x), q3(y)));
  }
  cubicTo(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.ops.push(appendBezierCurve(q3(a), q3(b), q3(c), q3(d), q3(e), q3(f)));
  }
  close() {
    this.ops.push(closePath());
  }
}

/** Collects the operators for one page and registers the resources they need. */
class PageWriter {
  ops: PDFOperator[] = [];
  private gsNames = new Map<string, PDFName>();
  private fontName: PDFName | null = null;
  private doc: PDFDocument;
  private page: PDFPage;

  constructor(doc: PDFDocument, page: PDFPage) {
    this.doc = doc;
    this.page = page;
  }

  graphicsState(opacity: number, multiply: boolean): PDFName {
    const key = `${opacity}|${multiply}`;
    let name = this.gsNames.get(key);
    if (!name) {
      const dict = this.doc.context.obj({
        Type: 'ExtGState',
        CA: opacity,
        ca: opacity,
        ...(multiply ? { BM: 'Multiply' } : {}),
      });
      name = this.page.node.newExtGState('IBgs', this.doc.context.register(dict));
      this.gsNames.set(key, name);
    }
    return name;
  }

  font(font: PDFFont): PDFName {
    this.fontName ??= this.page.node.newFontDictionary(font.name, font.ref);
    return this.fontName;
  }

  pattern(pattern: BlankPattern, w: number, h: number): void {
    for (const layer of patternLayers(pattern, w, h)) {
      const [r, g, b] = hexToRgb(layer.color);
      const sink = new OpSink();
      layer.build(sink);
      if (!sink.ops.length) continue;
      this.ops.push(pushGraphicsState());
      if (layer.mode === 'stroke') {
        this.ops.push(setLineWidth(layer.width), setStrokingRgbColor(r, g, b), ...sink.ops, stroke());
      } else {
        this.ops.push(setFillingRgbColor(r, g, b), ...sink.ops, fill());
      }
      this.ops.push(popGraphicsState());
    }
  }

  item(item: Item, font: PDFFont | null): boolean {
    switch (item.type) {
      case 'stroke': {
        const outline = strokeOutline(item, true);
        if (!outline.length) return false;
        const sink = new OpSink();
        outlinePath(outline, sink);
        const [r, g, b] = hexToRgb(item.color);
        const multiply = item.tool === 'highlighter';
        this.ops.push(pushGraphicsState());
        if (item.opacity < 1 || multiply) this.ops.push(setGraphicsState(this.graphicsState(item.opacity, multiply)));
        this.ops.push(setFillingRgbColor(r, g, b), ...sink.ops, fill(), popGraphicsState());
        return true;
      }
      case 'shape': {
        const sink = new OpSink();
        shapePath(item, sink);
        const [r, g, b] = hexToRgb(item.color);
        this.ops.push(pushGraphicsState());
        if (item.opacity < 1) this.ops.push(setGraphicsState(this.graphicsState(item.opacity, false)));
        this.ops.push(
          setLineWidth(q3(item.width)),
          setLineCap(LineCapStyle.Round),
          setLineJoin(LineJoinStyle.Round),
          setStrokingRgbColor(r, g, b),
        );
        const filled = item.fill && (item.shape === 'rect' || item.shape === 'ellipse');
        if (filled) {
          const [fr, fg, fb] = hexToRgb(item.fill!);
          this.ops.push(setFillingRgbColor(fr, fg, fb), ...sink.ops, fillAndStroke());
        } else {
          this.ops.push(...sink.ops, stroke());
        }
        this.ops.push(popGraphicsState());
        return true;
      }
      case 'text': {
        if (!font) return false;
        const name = this.font(font);
        const [r, g, b] = hexToRgb(item.color);
        this.ops.push(pushGraphicsState(), setFillingRgbColor(r, g, b));
        textLines(item.text).forEach((line, i) => {
          const text = line.replace(/\t/g, '    ');
          if (!text) return;
          this.ops.push(
            beginText(),
            setFontAndSize(name, q3(item.size)),
            // The page transform flips y; flip the text matrix back so glyphs are upright.
            setTextMatrix(1, 0, 0, -1, q3(item.x), q3(lineBaseline(item.y, item.size, i))),
            showText(font.encodeText(text)),
            endText(),
          );
        });
        this.ops.push(popGraphicsState());
        return true;
      }
    }
  }
}

interface PlanEntry {
  kind: 'pdf' | 'blank';
  srcPage: number;
  width: number;
  height: number;
  pattern: BlankPattern;
  items: Item[];
  notes: string;
  label: string;
}

function buildPlan(input: ExportInput): PlanEntry[] {
  const { slides, frameOf, options } = input;
  const plan: PlanEntry[] = [];
  let boards = 0;
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    if (s.source.kind === 'blank') {
      if (!options.includeWhiteboards) continue;
      boards++;
      plan.push({
        kind: 'blank',
        srcPage: -1,
        width: s.source.width,
        height: s.source.height,
        pattern: s.source.pattern,
        items: s.items,
        notes: s.notes,
        label: `Whiteboard ${boards}`,
      });
      continue;
    }
    let start = i;
    while (start > 0 && frameOf[start - 1] === frameOf[i]) start--;
    const isLast = i === slides.length - 1 || frameOf[i + 1] !== frameOf[i];
    if (options.handout && !isLast) continue;
    const from = options.handout || options.carryOverlays ? start : i;
    const items: Item[] = [];
    const notes: string[] = [];
    for (let j = from; j <= i; j++) {
      items.push(...slides[j].items);
      if (options.handout && slides[j].notes.trim()) notes.push(slides[j].notes.trim());
    }
    const page = s.source.page;
    plan.push({
      kind: 'pdf',
      srcPage: page,
      width: 0,
      height: 0,
      pattern: 'plain',
      items,
      notes: options.handout ? notes.join('\n\n') : s.notes,
      label: input.labels?.[page] ?? String(page + 1),
    });
  }
  return plan;
}

/**
 * Write the annotations into a copy of the PDF. The document is modified in place
 * (pages inserted / removed) so outlines, links, metadata and fonts are preserved.
 */
export async function exportAnnotatedPdf(input: ExportInput): Promise<ExportResult> {
  const warnings: string[] = [];
  const doc = await PDFDocument.load(input.pdfBytes, { updateMetadata: false, ignoreEncryption: true });
  if (doc.isEncrypted) throw new Error('This PDF is encrypted, so annotations cannot be written into it.');
  doc.registerFontkit(fontkit);

  const original = doc.getPages();
  const plan = buildPlan(input);
  const geometry = original.map((p, i) => input.geometry?.[i] ?? geometryFromPage(p));

  // 1. Remove pages that are not part of the output (handout mode).
  const kept = new Set(plan.filter((e) => e.kind === 'pdf').map((e) => e.srcPage));
  for (let i = original.length - 1; i >= 0; i--) if (!kept.has(i)) doc.removePage(i);

  // 2. Insert whiteboard pages at their positions.
  const outPages: PDFPage[] = [];
  plan.forEach((e, idx) => {
    outPages.push(e.kind === 'pdf' ? original[e.srcPage] : doc.insertPage(idx, [e.width, e.height]));
  });

  // 3. Draw annotations.
  const needsFont = plan.some((e) => e.items.some((it) => it.type === 'text'));
  let font: PDFFont | null = null;
  if (needsFont) {
    if (input.fontBytes) font = await doc.embedFont(input.fontBytes, { subset: true });
    else warnings.push('Text annotations were skipped because the annotation font could not be loaded.');
  }

  let annotated = 0;
  plan.forEach((e, idx) => {
    const page = outPages[idx];
    const geo: PageGeometry =
      e.kind === 'pdf' ? geometry[e.srcPage] : { width: e.width, height: e.height, transform: [1, 0, 0, -1, 0, e.height] };
    const inv = invert(geo.transform);
    const region: Rect = e.kind === 'pdf' ? slideRegion(geo.width, geo.height, input.notesMode) : { x: 0, y: 0, w: e.width, h: e.height };

    const writer = new PageWriter(doc, page);
    if (e.kind === 'blank') writer.pattern(e.pattern, e.width, e.height);
    let drew = false;
    for (const item of e.items) drew = writer.item(item, font) || drew;
    if (drew) annotated++;
    if (writer.ops.length) {
      const ops = [pushGraphicsState(), concatTransformationMatrix(...inv), ...writer.ops, popGraphicsState()];
      page.node.normalize(); // wraps the existing content in q/Q so its state cannot leak
      const stream = PDFContentStream.of(doc.context.obj({}), ops);
      page.node.addContentStream(doc.context.register(stream));
    }

    if (input.options.notesAsComments && e.notes.trim()) {
      const a = apply(inv, region.x + 6, region.y + 6);
      const b = apply(inv, region.x + 24, region.y + 24);
      const annot = doc.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
        Contents: PDFHexString.fromText(e.notes.trim()),
        T: PDFHexString.fromText('Presenter notes'),
        Name: 'Comment',
        C: [0.98, 0.76, 0.18],
        F: 4,
        Open: false,
      });
      page.node.addAnnot(doc.context.register(annot));
    }

    if (input.options.cropToSlide && input.notesMode !== 'none' && e.kind === 'pdf') {
      const corners = [
        apply(inv, region.x, region.y),
        apply(inv, region.x + region.w, region.y + region.h),
      ];
      const x = Math.min(corners[0][0], corners[1][0]);
      const y = Math.min(corners[0][1], corners[1][1]);
      const w = Math.abs(corners[1][0] - corners[0][0]);
      const h = Math.abs(corners[1][1] - corners[0][1]);
      page.setMediaBox(x, y, w, h);
      page.setCropBox(x, y, w, h);
    }
  });

  // 4. Keep page labels (beamer frame numbers) consistent with the new page sequence.
  if (input.labels && (plan.length !== original.length || plan.some((e) => e.kind === 'blank'))) {
    const nums: unknown[] = [];
    plan.forEach((e, i) => nums.push(i, doc.context.obj({ P: PDFHexString.fromText(e.label) })));
    doc.catalog.set(PDFName.of('PageLabels'), doc.context.obj({ Nums: nums as never }));
  }

  doc.setProducer(input.producer ?? 'InkBeam');
  doc.setModificationDate(new Date());
  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pageCount: plan.length, annotatedPages: annotated, warnings };
}
