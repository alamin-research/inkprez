import { strokeOutline } from '../core/freehand.ts';
import { outlinePath, patternLayers, shapePath, type PathSink } from '../core/paths.ts';
import { TEXT_FONT_FAMILY, lineBaseline, setTextMeasurer, textLines } from '../core/text.ts';
import type { BlankPattern, Item, StrokeItem } from '../core/types.ts';
import { hexToRgb } from '../core/util.ts';

class Path2DSink implements PathSink {
  path = new Path2D();
  moveTo(x: number, y: number) {
    this.path.moveTo(x, y);
  }
  lineTo(x: number, y: number) {
    this.path.lineTo(x, y);
  }
  cubicTo(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.path.bezierCurveTo(a, b, c, d, e, f);
  }
  close() {
    this.path.closePath();
  }
}

const strokeCache = new WeakMap<Item, Path2D>();

function strokePath(item: StrokeItem, complete: boolean): Path2D {
  if (complete) {
    const hit = strokeCache.get(item);
    if (hit) return hit;
  }
  const sink = new Path2DSink();
  outlinePath(strokeOutline(item, complete), sink);
  if (complete) strokeCache.set(item, sink.path);
  return sink.path;
}

export function fontSpec(size: number): string {
  return `${size}px "${TEXT_FONT_FAMILY}"`;
}

/** Draw one item; the context transform must map page units to canvas pixels. */
export function drawItem(ctx: CanvasRenderingContext2D, item: Item, live = false): void {
  ctx.save();
  switch (item.type) {
    case 'stroke':
      ctx.globalAlpha = item.opacity;
      if (item.tool === 'highlighter') ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = item.color;
      ctx.fill(strokePath(item, !live));
      break;
    case 'shape': {
      const sink = new Path2DSink();
      shapePath(item, sink);
      ctx.globalAlpha = item.opacity;
      ctx.lineWidth = item.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = item.color;
      if (item.fill && (item.shape === 'rect' || item.shape === 'ellipse')) {
        ctx.fillStyle = item.fill;
        ctx.fill(sink.path);
      }
      ctx.stroke(sink.path);
      break;
    }
    case 'text':
      ctx.fillStyle = item.color;
      ctx.font = fontSpec(item.size);
      ctx.textBaseline = 'alphabetic';
      textLines(item.text).forEach((line, i) => {
        if (line) ctx.fillText(line.replace(/\t/g, '    '), item.x, lineBaseline(item.y, item.size, i));
      });
      break;
  }
  ctx.restore();
}

export function drawItems(ctx: CanvasRenderingContext2D, items: Iterable<Item>): void {
  for (const it of items) drawItem(ctx, it);
}

export function drawPattern(ctx: CanvasRenderingContext2D, pattern: BlankPattern, w: number, h: number): void {
  for (const layer of patternLayers(pattern, w, h)) {
    const sink = new Path2DSink();
    layer.build(sink);
    ctx.save();
    if (layer.mode === 'stroke') {
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width;
      ctx.stroke(sink.path);
    } else {
      ctx.fillStyle = layer.color;
      ctx.fill(sink.path);
    }
    ctx.restore();
  }
}

// ---- laser pointer ----------------------------------------------------------------------

export interface LaserPoint {
  x: number;
  y: number;
  t: number;
}

export const LASER_TRAIL_MS = 380;

/**
 * Laser dot with a fading trail. `size` is the dot's diameter in page units, so both screens
 * show the same dot relative to the slide.
 */
export function drawLaser(ctx: CanvasRenderingContext2D, trail: LaserPoint[], color: string, size: number, now: number, visible: boolean): void {
  const r = Math.max(0.5, size / 2);
  const [cr, cg, cb] = hexToRgb(color).map((v) => Math.round(v * 255));
  const rgba = (a: number) => `rgba(${cr}, ${cg}, ${cb}, ${a})`;
  const pts = trail.filter((p) => now - p.t < LASER_TRAIL_MS);
  ctx.save();
  // Separate translucent segments: round caps would overlap into visible beads at each joint.
  ctx.lineCap = 'butt';
  for (let i = 1; i < pts.length; i++) {
    const age = (now - pts[i].t) / LASER_TRAIL_MS;
    ctx.strokeStyle = rgba(0.55 * (1 - age));
    ctx.lineWidth = r * 1.1 * (1 - age * 0.6);
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  const last = trail.at(-1);
  if (visible && last) {
    // Light core, solid dot, soft glow.
    const R = r * 2.2;
    const mix = (v: number) => Math.round(v + (255 - v) * 0.45);
    const g = ctx.createRadialGradient(last.x, last.y, 0, last.x, last.y, R);
    g.addColorStop(0, `rgba(${mix(cr)}, ${mix(cg)}, ${mix(cb)}, 1)`);
    g.addColorStop(0.3, rgba(1));
    g.addColorStop(0.45, rgba(0.95));
    g.addColorStop(0.55, rgba(0.35));
    g.addColorStop(1, rgba(0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(last.x, last.y, R, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- font setup -------------------------------------------------------------------------

let fontReady: Promise<void> | null = null;

/** Load the annotation font for canvas text and install a canvas-based text measurer. */
export function ensureAnnotationFont(url: string): Promise<void> {
  fontReady ??= (async () => {
    try {
      const face = new FontFace(TEXT_FONT_FAMILY, `url(${url})`);
      document.fonts.add(face);
      await face.load();
    } catch (e) {
      console.warn('Annotation font failed to load; falling back to sans-serif', e);
    }
    const ctx = document.createElement('canvas').getContext('2d')!;
    setTextMeasurer((line, size) => {
      ctx.font = fontSpec(size);
      return ctx.measureText(line.replace(/\t/g, '    ')).width;
    });
  })();
  return fontReady;
}
