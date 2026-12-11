/**
 * Core data model. All geometry is in "page units": PDF points in the page's displayed
 * orientation (pdf.js viewport at scale 1), origin top-left, y pointing down.
 */

export type ToolId =
  | 'pointer'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'select'
  | 'laser'
  | 'magnifier'
  | 'blur';

export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse';

export interface StrokeItem {
  type: 'stroke';
  id: string;
  tool: 'pen' | 'highlighter';
  color: string; // '#rrggbb'
  width: number; // nominal diameter
  opacity: number; // 0..1
  pressure: boolean; // width follows stored pen pressure
  pts: number[]; // flat [x, y, pressure, x, y, pressure, ...]
}

export interface ShapeItem {
  type: 'shape';
  id: string;
  shape: ShapeKind;
  color: string;
  width: number;
  opacity: number;
  fill: string | null; // rect / ellipse fill colour, null = outline only
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TextItem {
  type: 'text';
  id: string;
  color: string;
  size: number; // font size
  x: number; // top-left corner of the text block
  y: number;
  text: string;
}

export type Item = StrokeItem | ShapeItem | TextItem;

export type BlankPattern = 'plain' | 'grid' | 'ruled' | 'dotted';

export type SlideSource =
  | { kind: 'pdf'; page: number } // 0-based PDF page index
  | { kind: 'blank'; width: number; height: number; pattern: BlankPattern };

export interface Slide {
  id: string;
  source: SlideSource;
  items: Item[];
  notes: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where beamer's "show notes on second screen" put the notes half of each page. */
export type NotesMode = 'none' | 'right' | 'left' | 'bottom' | 'top';
export type NotesSetting = NotesMode | 'auto';

/** An item as displayed on some slide, together with the slide that owns it. */
export interface OwnedItem {
  owner: string; // slide id
  item: Item;
}

export type ScreenMode = 'normal' | 'black' | 'white';

/** Presentation pointers: a laser dot, a magnifying lens, or a spotlight that blurs the rest. */
export type PointerMode = 'laser' | 'magnifier' | 'blur';

/** A pointer as shown on both screens. Position and sizes are in page units. */
export interface PointerState {
  mode: PointerMode;
  x: number;
  y: number;
  /** Laser colour. */
  color: string;
  /** Diameter of the laser dot, the lens, or the area left sharp by the blur pointer. */
  size: number;
  /** Magnification of the lens. */
  zoom: number;
  /** Blur radius outside the sharp area. */
  blur: number;
}
