import type { Item, NotesMode, OwnedItem, Rect, Slide } from './types.ts';

/**
 * Beamer gives every overlay of a frame the same PDF page label, so consecutive PDF pages
 * with equal labels form one frame. Whiteboard slides are frames of their own.
 * Returns the frame number of every slide in the deck.
 */
export function computeFrames(slides: Slide[], labels: (string | null)[] | null): number[] {
  const frameOf: number[] = new Array(slides.length);
  let frame = -1;
  let prevLabel: string | null = null;
  let prevPage = -2;
  for (let i = 0; i < slides.length; i++) {
    const src = slides[i].source;
    if (src.kind === 'pdf') {
      const label = labels?.[src.page] ?? null;
      const sameFrame = label !== null && label === prevLabel && src.page === prevPage + 1;
      if (!sameFrame) frame++;
      prevLabel = label;
      prevPage = src.page;
    } else {
      frame++;
      prevLabel = null;
      prevPage = -2;
    }
    frameOf[i] = frame;
  }
  return frameOf;
}

/** First and last deck index of the frame containing `index`. */
export function frameRange(frameOf: number[], index: number): [number, number] {
  let a = index;
  let b = index;
  while (a > 0 && frameOf[a - 1] === frameOf[index]) a--;
  while (b < frameOf.length - 1 && frameOf[b + 1] === frameOf[index]) b++;
  return [a, b];
}

/**
 * Items visible on slide `index`. With `carry`, annotations made on earlier overlays of the
 * same frame stay visible on later overlays (beamer \pause / \only build-ups).
 */
export function visibleItems(slides: Slide[], frameOf: number[], index: number, carry: boolean): OwnedItem[] {
  const out: OwnedItem[] = [];
  if (index < 0 || index >= slides.length) return out;
  const start = carry ? frameRange(frameOf, index)[0] : index;
  for (let j = start; j <= index; j++) {
    for (const item of slides[j].items) out.push({ owner: slides[j].id, item });
  }
  return out;
}

export function itemsOf(owned: OwnedItem[]): Item[] {
  return owned.map((o) => o.item);
}

/** Part of the page that is the actual slide (the rest holds beamer notes). */
export function slideRegion(w: number, h: number, mode: NotesMode): Rect {
  switch (mode) {
    case 'right':
      return { x: 0, y: 0, w: w / 2, h };
    case 'left':
      return { x: w / 2, y: 0, w: w / 2, h };
    case 'bottom':
      return { x: 0, y: 0, w, h: h / 2 };
    case 'top':
      return { x: 0, y: h / 2, w, h: h / 2 };
    default:
      return { x: 0, y: 0, w, h };
  }
}

export function notesRegion(w: number, h: number, mode: NotesMode): Rect | null {
  switch (mode) {
    case 'right':
      return { x: w / 2, y: 0, w: w / 2, h };
    case 'left':
      return { x: 0, y: 0, w: w / 2, h };
    case 'bottom':
      return { x: 0, y: h / 2, w, h: h / 2 };
    case 'top':
      return { x: 0, y: 0, w, h: h / 2 };
    default:
      return null;
  }
}

/** "show notes on second screen=right" doubles the page width: detect that aspect ratio. */
export function detectNotesMode(sizes: { width: number; height: number }[]): NotesMode {
  if (!sizes.length) return 'none';
  const ratios = sizes.map((s) => s.width / s.height).sort((a, b) => a - b);
  const median = ratios[Math.floor(ratios.length / 2)];
  return median >= 2.3 ? 'right' : 'none';
}
