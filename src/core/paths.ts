import type { BlankPattern, ShapeItem } from './types.ts';

/**
 * Minimal path interface implemented by the canvas renderer (Path2D) and the PDF exporter
 * (content-stream operators). Every piece of annotation geometry is produced through it.
 */
export interface PathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void;
  close(): void;
}

const KAPPA = 0.5522847498307936;

function quadTo(sink: PathSink, p0: number[], c: number[], p1: number[]): void {
  sink.cubicTo(
    p0[0] + (2 / 3) * (c[0] - p0[0]),
    p0[1] + (2 / 3) * (c[1] - p0[1]),
    p1[0] + (2 / 3) * (c[0] - p1[0]),
    p1[1] + (2 / 3) * (c[1] - p1[1]),
    p1[0],
    p1[1],
  );
}

/** Smooth closed curve through the midpoints of an outline polygon. */
export function outlinePath(outline: number[][], sink: PathSink): void {
  const n = outline.length;
  if (n === 0) return;
  if (n < 3) {
    sink.moveTo(outline[0][0], outline[0][1]);
    for (let i = 1; i < n; i++) sink.lineTo(outline[i][0], outline[i][1]);
    sink.close();
    return;
  }
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let cur = mid(outline[n - 1], outline[0]);
  sink.moveTo(cur[0], cur[1]);
  for (let i = 0; i < n; i++) {
    const next = mid(outline[i], outline[(i + 1) % n]);
    quadTo(sink, cur, outline[i], next);
    cur = next;
  }
  sink.close();
}

export function ellipsePath(sink: PathSink, cx: number, cy: number, rx: number, ry: number): void {
  const ox = rx * KAPPA;
  const oy = ry * KAPPA;
  sink.moveTo(cx + rx, cy);
  sink.cubicTo(cx + rx, cy + oy, cx + ox, cy + ry, cx, cy + ry);
  sink.cubicTo(cx - ox, cy + ry, cx - rx, cy + oy, cx - rx, cy);
  sink.cubicTo(cx - rx, cy - oy, cx - ox, cy - ry, cx, cy - ry);
  sink.cubicTo(cx + ox, cy - ry, cx + rx, cy - oy, cx + rx, cy);
  sink.close();
}

export function arrowHeadLength(width: number): number {
  return Math.max(9, width * 4.5);
}

/** The two barb end points of an arrow head, or null for a zero-length arrow. */
export function arrowHead(item: Pick<ShapeItem, 'x1' | 'y1' | 'x2' | 'y2' | 'width'>): [number[], number[]] | null {
  const dx = item.x2 - item.x1;
  const dy = item.y2 - item.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const L = Math.min(arrowHeadLength(item.width), len * 0.6);
  const ang = Math.atan2(dy, dx);
  const spread = Math.PI / 7;
  return [
    [item.x2 - L * Math.cos(ang - spread), item.y2 - L * Math.sin(ang - spread)],
    [item.x2 - L * Math.cos(ang + spread), item.y2 - L * Math.sin(ang + spread)],
  ];
}

export function normRect(x1: number, y1: number, x2: number, y2: number) {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}

/** Path of a shape item (stroked; rect/ellipse may also be filled). */
export function shapePath(item: ShapeItem, sink: PathSink): void {
  const { x1, y1, x2, y2 } = item;
  switch (item.shape) {
    case 'line':
      sink.moveTo(x1, y1);
      sink.lineTo(x2, y2);
      break;
    case 'arrow': {
      sink.moveTo(x1, y1);
      sink.lineTo(x2, y2);
      const head = arrowHead(item);
      if (head) {
        sink.moveTo(head[0][0], head[0][1]);
        sink.lineTo(x2, y2);
        sink.lineTo(head[1][0], head[1][1]);
      }
      break;
    }
    case 'rect': {
      const r = normRect(x1, y1, x2, y2);
      sink.moveTo(r.x, r.y);
      sink.lineTo(r.x + r.w, r.y);
      sink.lineTo(r.x + r.w, r.y + r.h);
      sink.lineTo(r.x, r.y + r.h);
      sink.close();
      break;
    }
    case 'ellipse': {
      const r = normRect(x1, y1, x2, y2);
      ellipsePath(sink, r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2);
      break;
    }
  }
}

/** Whiteboard background patterns, drawn identically on screen and in exports. */
export interface PatternLayer {
  color: string;
  width: number;
  mode: 'stroke' | 'fill';
  build(sink: PathSink): void;
}

export const PATTERN_SPACING = 20;

export function patternLayers(pattern: BlankPattern, w: number, h: number): PatternLayer[] {
  const s = PATTERN_SPACING;
  switch (pattern) {
    case 'grid':
      return [
        {
          color: '#d3dbe6',
          width: 0.5,
          mode: 'stroke',
          build(sink) {
            for (let x = s; x < w; x += s) {
              sink.moveTo(x, 0);
              sink.lineTo(x, h);
            }
            for (let y = s; y < h; y += s) {
              sink.moveTo(0, y);
              sink.lineTo(w, y);
            }
          },
        },
      ];
    case 'ruled': {
      const top = 2.5 * s;
      const step = 1.2 * s;
      const margin = 3 * s;
      return [
        {
          color: '#c9d6e8',
          width: 0.6,
          mode: 'stroke',
          build(sink) {
            for (let y = top; y < h - s / 2; y += step) {
              sink.moveTo(0, y);
              sink.lineTo(w, y);
            }
          },
        },
        {
          color: '#efb4b4',
          width: 0.8,
          mode: 'stroke',
          build(sink) {
            sink.moveTo(margin, 0);
            sink.lineTo(margin, h);
          },
        },
      ];
    }
    case 'dotted':
      return [
        {
          color: '#aab6c6',
          width: 0,
          mode: 'fill',
          build(sink) {
            for (let x = s; x < w; x += s) {
              for (let y = s; y < h; y += s) ellipsePath(sink, x, y, 0.9, 0.9);
            }
          },
        },
      ];
    default:
      return [];
  }
}
