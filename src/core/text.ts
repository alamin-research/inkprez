/**
 * Text annotations use DejaVu Sans both on screen (CSS @font-face) and in exported PDFs
 * (embedded), so layout constants are shared here to keep the two identical.
 */
export const TEXT_FONT_FAMILY = 'inkPrez DejaVu Sans';
export const TEXT_FONT_URL = 'fonts/DejaVuSans.ttf';
/** hhea ascender / descender of DejaVu Sans (1901 / 483 at 2048 units per em). */
export const TEXT_ASCENT = 1901 / 2048;
export const TEXT_DESCENT = 483 / 2048;
export const TEXT_LINE_HEIGHT = 1.2;

export function textLines(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n');
}

/** Baseline of line `i` of a text block whose top-left corner is at y. */
export function lineBaseline(y: number, size: number, i: number): number {
  return y + TEXT_ASCENT * size + i * TEXT_LINE_HEIGHT * size;
}

export function textBlockHeight(lineCount: number, size: number): number {
  return Math.max(1, lineCount) * TEXT_LINE_HEIGHT * size;
}

/** Width measurement; the UI installs a canvas-based measurer, tests use the estimate. */
let measurer: (line: string, size: number) => number = (line, size) => line.length * size * 0.58;

export function setTextMeasurer(fn: (line: string, size: number) => number): void {
  measurer = fn;
}

export function measureLine(line: string, size: number): number {
  return measurer(line, size);
}

export function textBlockWidth(text: string, size: number): number {
  let w = 0;
  for (const line of textLines(text)) w = Math.max(w, measureLine(line, size));
  return w;
}
