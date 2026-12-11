import { Deck } from './deck.ts';
import type { BlankPattern, Item, NotesSetting, ShapeKind, Slide } from './types.ts';
import { isHexColor, r2, stripExtension, uid } from './util.ts';

/**
 * The annotation sidecar: a JSON file next to the PDF ("talk.pdf" -> "talk.inkprez.json")
 * holding, slide by slide, the ink annotations, typed notes and inserted whiteboards.
 * The PDF itself is never modified; "Save PDF with Annotations" writes a new file.
 */
export const SIDECAR_FORMAT = 'inkprez-annotations';
export const SIDECAR_VERSION = 1;
export const SIDECAR_SUFFIX = '.inkprez.json';
const LEGACY_SIDECAR_FORMAT = 'inkbeam-annotations';
const LEGACY_SIDECAR_SUFFIX = '.inkbeam.json';

export function sidecarPathFor(pdfPath: string): string {
  return stripExtension(pdfPath) + SIDECAR_SUFFIX;
}

/** Previous product-name sidecar, read only so existing annotations migrate safely. */
export function legacySidecarPathFor(pdfPath: string): string {
  return stripExtension(pdfPath) + LEGACY_SIDECAR_SUFFIX;
}

export interface SidecarInfo {
  generator: string;
  pdfFile: string;
  pages: number;
  fingerprint: string | null;
  labels: (string | null)[] | null;
  notesMode: NotesSetting;
}

function roundItem(item: Item): Item {
  switch (item.type) {
    case 'stroke':
      return { ...item, width: r2(item.width), opacity: r2(item.opacity), pts: item.pts.map(r2) };
    case 'shape':
      return { ...item, width: r2(item.width), opacity: r2(item.opacity), x1: r2(item.x1), y1: r2(item.y1), x2: r2(item.x2), y2: r2(item.y2) };
    case 'text':
      return { ...item, size: r2(item.size), x: r2(item.x), y: r2(item.y) };
  }
}

/** Human-readable JSON: one line per item, one block per slide. */
export function serializeDeck(slides: Slide[], info: SidecarInfo): string {
  const head = {
    format: SIDECAR_FORMAT,
    version: SIDECAR_VERSION,
    generator: info.generator,
    saved: new Date().toISOString(),
    pdf: { file: info.pdfFile, pages: info.pages, fingerprint: info.fingerprint },
    view: { notesMode: info.notesMode },
  };
  const slideBlocks = slides.map((s) => {
    const fields: string[] = [];
    if (s.source.kind === 'pdf') {
      fields.push(`"page": ${s.source.page + 1}`);
      const label = info.labels?.[s.source.page];
      if (label) fields.push(`"label": ${JSON.stringify(label)}`);
    } else {
      const { width, height, pattern } = s.source;
      fields.push(`"whiteboard": ${JSON.stringify({ width: r2(width), height: r2(height), pattern })}`);
    }
    if (s.notes) fields.push(`"notes": ${JSON.stringify(s.notes)}`);
    const items = s.items.length
      ? '[\n' + s.items.map((it) => '        ' + JSON.stringify(roundItem(it))).join(',\n') + '\n      ]'
      : '[]';
    fields.push(`"items": ${items}`);
    return '    {\n      ' + fields.join(',\n      ') + '\n    }';
  });
  const headJson = JSON.stringify(head, null, 2);
  return headJson.slice(0, -2) + ',\n  "slides": [\n' + slideBlocks.join(',\n') + '\n  ]\n}\n';
}

// ---- loading ------------------------------------------------------------------------

const SHAPES: ShapeKind[] = ['line', 'arrow', 'rect', 'ellipse'];
const PATTERNS: BlankPattern[] = ['plain', 'grid', 'ruled', 'dotted'];

function num(v: unknown, fallback: number, lo: number, hi: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}

function finite(...vals: unknown[]): boolean {
  return vals.every((v) => typeof v === 'number' && Number.isFinite(v));
}

export function sanitizeItem(raw: unknown): Item | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id ? o.id : uid('i');
  const color = isHexColor(o.color) ? o.color : '#000000';
  const opacity = num(o.opacity, 1, 0.02, 1);
  switch (o.type) {
    case 'stroke': {
      if (!Array.isArray(o.pts)) return null;
      const n = Math.floor(o.pts.length / 3) * 3;
      if (n < 3 || !finite(...o.pts.slice(0, n))) return null;
      return {
        type: 'stroke',
        id,
        tool: o.tool === 'highlighter' ? 'highlighter' : 'pen',
        color,
        width: num(o.width, 2, 0.1, 400),
        opacity,
        pressure: o.pressure === true,
        pts: (o.pts as number[]).slice(0, n),
      };
    }
    case 'shape': {
      if (!SHAPES.includes(o.shape as ShapeKind) || !finite(o.x1, o.y1, o.x2, o.y2)) return null;
      return {
        type: 'shape',
        id,
        shape: o.shape as ShapeKind,
        color,
        width: num(o.width, 2, 0.1, 400),
        opacity,
        fill: isHexColor(o.fill) ? o.fill : null,
        x1: o.x1 as number,
        y1: o.y1 as number,
        x2: o.x2 as number,
        y2: o.y2 as number,
      };
    }
    case 'text': {
      if (typeof o.text !== 'string' || !o.text || !finite(o.x, o.y)) return null;
      return { type: 'text', id, color, size: num(o.size, 16, 1, 1000), x: o.x as number, y: o.y as number, text: o.text };
    }
  }
  return null;
}

function sanitizeItems(raw: unknown, seen: Set<string>): Item[] {
  if (!Array.isArray(raw)) return [];
  const out: Item[] = [];
  for (const r of raw) {
    const item = sanitizeItem(r);
    if (!item) continue;
    if (seen.has(item.id)) item.id = uid('i');
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export interface LoadedSidecar {
  slides: Slide[];
  warnings: string[];
  notesMode: NotesSetting | null;
  /** True if some annotated pages could not be placed (keep a backup of the file). */
  lossy: boolean;
}

/**
 * Parse a sidecar and rebuild the deck for a PDF with `numPages` pages. Annotations are
 * matched by page number; whiteboards stay after the page they followed.
 */
export function parseSidecar(text: string, numPages: number, fingerprint: string | null): LoadedSidecar {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`The annotation file is not valid JSON (${(e as Error).message}).`);
  }
  if (!data || typeof data !== 'object' || (data.format !== SIDECAR_FORMAT && data.format !== LEGACY_SIDECAR_FORMAT)) {
    throw new Error('This is not an inkPrez annotation file.');
  }
  if (typeof data.version !== 'number' || data.version > SIDECAR_VERSION) {
    throw new Error(`The annotation file uses format version ${String(data.version)}, which is newer than this app supports.`);
  }
  const warnings: string[] = [];
  const pdf = (data.pdf ?? {}) as Record<string, unknown>;
  if (typeof pdf.pages === 'number' && pdf.pages !== numPages) {
    warnings.push(
      `These annotations were made for a ${pdf.pages}-page version of the PDF, which now has ${numPages} pages. ` +
        'Annotations were matched by page number.',
    );
  } else if (fingerprint && typeof pdf.fingerprint === 'string' && pdf.fingerprint !== fingerprint) {
    warnings.push('The PDF has changed since the annotations were saved (probably recompiled). Annotations were matched by page number.');
  }

  const seen = new Set<string>();
  const byPage = new Map<number, { items: Item[]; notes: string }>();
  const boardsAfter = new Map<number, Slide[]>();
  let lastPage = -1;
  let dropped = 0;
  for (const raw of Array.isArray(data.slides) ? data.slides : []) {
    if (!raw || typeof raw !== 'object') continue;
    const s = raw as Record<string, unknown>;
    const items = sanitizeItems(s.items, seen);
    const notes = typeof s.notes === 'string' ? s.notes : '';
    if (s.whiteboard && typeof s.whiteboard === 'object') {
      const wb = s.whiteboard as Record<string, unknown>;
      const pattern = PATTERNS.includes(wb.pattern as BlankPattern) ? (wb.pattern as BlankPattern) : 'plain';
      const slide = Deck.newSlide(
        { kind: 'blank', width: num(wb.width, 400, 10, 20000), height: num(wb.height, 300, 10, 20000), pattern },
        items,
        notes,
      );
      const list = boardsAfter.get(lastPage) ?? [];
      list.push(slide);
      boardsAfter.set(lastPage, list);
    } else if (typeof s.page === 'number' && Number.isInteger(s.page)) {
      const p = s.page - 1;
      if (p < 0 || p >= numPages) {
        if (items.length || notes) dropped++;
        continue;
      }
      const prev = byPage.get(p);
      byPage.set(p, prev ? { items: [...prev.items, ...items], notes: prev.notes || notes } : { items, notes });
      lastPage = p;
    }
  }
  if (dropped) {
    warnings.push(`${dropped} annotated page(s) no longer exist in the PDF and were left out.`);
  }

  const slides: Slide[] = [...(boardsAfter.get(-1) ?? [])];
  for (let p = 0; p < numPages; p++) {
    const d = byPage.get(p);
    slides.push(Deck.newSlide({ kind: 'pdf', page: p }, d?.items ?? [], d?.notes ?? ''));
    slides.push(...(boardsAfter.get(p) ?? []));
  }
  const view = (data.view ?? {}) as Record<string, unknown>;
  const modes: NotesSetting[] = ['auto', 'none', 'right', 'left', 'bottom', 'top'];
  const notesMode = modes.includes(view.notesMode as NotesSetting) ? (view.notesMode as NotesSetting) : null;
  return { slides, warnings, notesMode, lossy: dropped > 0 };
}
