import { getStroke } from 'perfect-freehand';
import type { StrokeItem } from './types.ts';

/** How strongly pen pressure changes the width (perfect-freehand "thinning"). */
export const PEN_THINNING = 0.6;

type StrokeShape = Pick<StrokeItem, 'tool' | 'width' | 'pressure' | 'pts'>;

function usesPressure(item: StrokeShape): boolean {
  return item.pressure && item.tool === 'pen';
}

/** Radius of the stroke at a point with the given pressure. */
export function strokeRadius(item: StrokeShape, pressure: number): number {
  if (!usesPressure(item)) return item.width / 2;
  return item.width * (0.5 - PEN_THINNING * (0.5 - pressure));
}

export function strokeMaxRadius(item: StrokeShape): number {
  if (!usesPressure(item)) return item.width / 2;
  let p = 0;
  for (let i = 2; i < item.pts.length; i += 3) p = Math.max(p, item.pts[i]);
  return strokeRadius(item, p);
}

/**
 * Outline polygon of a freehand stroke. The same polygon is filled on screen and written
 * to the PDF, so exported strokes look exactly like the live ones.
 */
export function strokeOutline(item: StrokeShape, complete = true): number[][] {
  const pressure = usesPressure(item);
  const input: [number, number, number][] = [];
  for (let i = 0; i + 2 < item.pts.length; i += 3) {
    input.push([item.pts[i], item.pts[i + 1], pressure ? item.pts[i + 2] : 0.5]);
  }
  if (input.length === 0) return [];
  return getStroke(input, {
    size: item.width,
    thinning: pressure ? PEN_THINNING : 0,
    smoothing: 0.5,
    streamline: item.tool === 'highlighter' ? 0.4 : 0.25,
    simulatePressure: false,
    last: complete,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
  });
}
