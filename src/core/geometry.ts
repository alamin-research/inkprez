import { strokeMaxRadius, strokeRadius } from './freehand.ts';
import { arrowHead, arrowHeadLength, normRect } from './paths.ts';
import { textBlockHeight, textBlockWidth, textLines } from './text.ts';
import type { Item, Rect, ShapeItem, StrokeItem } from './types.ts';
import { r2, uid } from './util.ts';

export function rectUnion(a: Rect | null, b: Rect): Rect {
  if (!a) return { ...b };
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function pointInRect(x: number, y: number, r: Rect, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

export function itemBBox(item: Item): Rect {
  switch (item.type) {
    case 'stroke': {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i + 1 < item.pts.length; i += 3) {
        const x = item.pts[i], y = item.pts[i + 1];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      if (x0 === Infinity) return { x: 0, y: 0, w: 0, h: 0 };
      const pad = strokeMaxRadius(item);
      return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
    }
    case 'shape': {
      const pad = item.width / 2 + (item.shape === 'arrow' ? arrowHeadLength(item.width) : 0);
      const r = normRect(item.x1, item.y1, item.x2, item.y2);
      return { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
    }
    case 'text':
      return {
        x: item.x,
        y: item.y,
        w: Math.max(textBlockWidth(item.text, item.size), item.size * 0.5),
        h: textBlockHeight(textLines(item.text).length, item.size),
      };
  }
}

export function itemsBBox(items: Item[]): Rect | null {
  let r: Rect | null = null;
  for (const it of items) r = rectUnion(r, itemBBox(it));
  return r;
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Outline of a shape as polylines, used for hit testing and selection. */
export function shapePolylines(item: ShapeItem): number[][][] {
  const { x1, y1, x2, y2 } = item;
  switch (item.shape) {
    case 'line':
      return [[[x1, y1], [x2, y2]]];
    case 'arrow': {
      const head = arrowHead(item);
      return head ? [[[x1, y1], [x2, y2]], [head[0], [x2, y2], head[1]]] : [[[x1, y1], [x2, y2]]];
    }
    case 'rect': {
      const r = normRect(x1, y1, x2, y2);
      return [[[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h], [r.x, r.y]]];
    }
    case 'ellipse': {
      const r = normRect(x1, y1, x2, y2);
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const pts: number[][] = [];
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push([cx + (r.w / 2) * Math.cos(a), cy + (r.h / 2) * Math.sin(a)]);
      }
      return [pts];
    }
  }
}

function insideFilledShape(item: ShapeItem, x: number, y: number): boolean {
  if (!item.fill) return false;
  const r = normRect(item.x1, item.y1, item.x2, item.y2);
  if (item.shape === 'rect') return pointInRect(x, y, r);
  if (item.shape === 'ellipse' && r.w > 0 && r.h > 0) {
    const nx = (x - (r.x + r.w / 2)) / (r.w / 2);
    const ny = (y - (r.y + r.h / 2)) / (r.h / 2);
    return nx * nx + ny * ny <= 1;
  }
  return false;
}

/** Does a circle of radius `tol` around (x, y) touch the item? */
export function hitTest(item: Item, x: number, y: number, tol: number): boolean {
  if (!pointInRect(x, y, itemBBox(item), tol)) return false;
  switch (item.type) {
    case 'stroke': {
      const p = item.pts;
      if (p.length < 6) return Math.hypot(x - p[0], y - p[1]) <= tol + strokeRadius(item, p[2] ?? 0.5);
      for (let i = 3; i + 2 < p.length; i += 3) {
        const rad = strokeRadius(item, Math.max(p[i - 1], p[i + 2]));
        if (distToSegment(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) <= tol + rad) return true;
      }
      return false;
    }
    case 'shape': {
      if (insideFilledShape(item, x, y)) return true;
      const lim = tol + item.width / 2;
      for (const line of shapePolylines(item)) {
        for (let i = 1; i < line.length; i++) {
          if (distToSegment(x, y, line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]) <= lim) return true;
        }
      }
      return false;
    }
    case 'text':
      return pointInRect(x, y, itemBBox(item), tol);
  }
}

/** Liang–Barsky: does segment AB intersect rectangle r? */
export function segmentIntersectsRect(ax: number, ay: number, bx: number, by: number, r: Rect): boolean {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  const p = [-dx, dx, -dy, dy];
  const q = [ax - r.x, r.x + r.w - ax, ay - r.y, r.y + r.h - ay];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

/** Selection test: does any part of the item lie inside r? */
export function itemIntersectsRect(item: Item, r: Rect): boolean {
  if (!rectsIntersect(itemBBox(item), r)) return false;
  switch (item.type) {
    case 'stroke': {
      const p = item.pts;
      if (p.length < 6) return pointInRect(p[0], p[1], r);
      for (let i = 3; i + 1 < p.length; i += 3) {
        if (segmentIntersectsRect(p[i - 3], p[i - 2], p[i], p[i + 1], r)) return true;
      }
      return false;
    }
    case 'shape': {
      for (const line of shapePolylines(item)) {
        for (let i = 1; i < line.length; i++) {
          if (segmentIntersectsRect(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1], r)) return true;
        }
      }
      return insideFilledShape(item, r.x + r.w / 2, r.y + r.h / 2);
    }
    case 'text':
      return true;
  }
}

export function translateItem<T extends Item>(item: T, dx: number, dy: number): T {
  switch (item.type) {
    case 'stroke': {
      const pts = item.pts.slice();
      for (let i = 0; i + 1 < pts.length; i += 3) {
        pts[i] = r2(pts[i] + dx);
        pts[i + 1] = r2(pts[i + 1] + dy);
      }
      return { ...item, pts } as T;
    }
    case 'shape':
      return { ...item, x1: r2(item.x1 + dx), y1: r2(item.y1 + dy), x2: r2(item.x2 + dx), y2: r2(item.y2 + dy) } as T;
    case 'text':
      return { ...item, x: r2(item.x + dx), y: r2(item.y + dy) } as T;
  }
  return item;
}

export function cloneWithNewId<T extends Item>(item: T): T {
  return { ...item, id: uid('i') };
}

/**
 * Partial eraser: remove the parts of a stroke inside the circle (cx, cy, r).
 * Returns null when the stroke is untouched, otherwise the remaining pieces (maybe none).
 */
export function eraseFromStroke(item: StrokeItem, cx: number, cy: number, r: number): StrokeItem[] | null {
  const p = item.pts;
  const n = Math.floor(p.length / 3);
  if (n === 0) return null;
  const rr = r + strokeRadius(item, 0.5) * 0.5;
  const inside = (i: number) => Math.hypot(p[i * 3] - cx, p[i * 3 + 1] - cy) < rr;
  if (n === 1) return inside(0) ? [] : null;

  const pieces: number[][] = [];
  let cur: number[] = [];
  let touched = false;
  const push = (arr: number[], x: number, y: number, pr: number) => arr.push(r2(x), r2(y), r2(pr));

  if (!inside(0)) push(cur, p[0], p[1], p[2]);
  else touched = true;

  for (let i = 1; i < n; i++) {
    const ax = p[(i - 1) * 3], ay = p[(i - 1) * 3 + 1], ap = p[(i - 1) * 3 + 2];
    const bx = p[i * 3], by = p[i * 3 + 1], bp = p[i * 3 + 2];
    const dx = bx - ax, dy = by - ay;
    const a = dx * dx + dy * dy;
    const b = 2 * (dx * (ax - cx) + dy * (ay - cy));
    const c = (ax - cx) * (ax - cx) + (ay - cy) * (ay - cy) - rr * rr;
    const disc = b * b - 4 * a * c;
    if (a < 1e-12 || disc <= 0) {
      if (inside(i)) {
        touched = true;
        if (cur.length) pieces.push(cur);
        cur = [];
      } else push(cur, bx, by, bp);
      continue;
    }
    const sq = Math.sqrt(disc);
    const enter = Math.max((-b - sq) / (2 * a), 0);
    const exit = Math.min((-b + sq) / (2 * a), 1);
    if (enter >= exit) {
      push(cur, bx, by, bp);
      continue;
    }
    touched = true;
    if (enter > 0) push(cur, ax + dx * enter, ay + dy * enter, ap + (bp - ap) * enter);
    if (cur.length) pieces.push(cur);
    cur = [];
    if (exit < 1) {
      push(cur, ax + dx * exit, ay + dy * exit, ap + (bp - ap) * exit);
      push(cur, bx, by, bp);
    }
  }
  if (cur.length) pieces.push(cur);
  if (!touched) return null;

  const minLen = Math.max(item.width * 0.25, 0.5);
  return pieces
    .filter((pts) => {
      if (pts.length < 6) return false;
      let len = 0;
      for (let i = 3; i + 1 < pts.length; i += 3) len += Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2]);
      return len >= minLen;
    })
    .map((pts) => ({ ...item, id: uid('i'), pts }));
}
