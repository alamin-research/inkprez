import type { Deck } from '../core/deck.ts';
import { cloneWithNewId, eraseFromStroke, hitTest, itemIntersectsRect, itemsBBox, pointInRect, translateItem } from '../core/geometry.ts';
import { TEXT_FONT_FAMILY, TEXT_LINE_HEIGHT, textBlockWidth, textLines } from '../core/text.ts';
import type { Item, OwnedItem, PointerMode, PointerState, Rect, ShapeItem, ShapeKind, Slide, StrokeItem, TextItem, ToolId } from '../core/types.ts';
import { r2, uid } from '../core/util.ts';
import type { PdfLink } from '../pdf/pdfdoc.ts';
import { h } from '../ui/dom.ts';
import type { Handedness, Settings, StyleKey } from '../ui/settings.ts';
import type { SlideView } from '../ui/slide-view.ts';
import { drawItem } from './canvas-render.ts';
import { drawPointer, newLaserTrail, trackPointer } from './pointer-fx.ts';

export interface ToolHost {
  view: SlideView;
  deck(): Deck | null;
  slide(): Slide | null;
  /** Items visible on the current slide (including those carried over from earlier overlays). */
  visible(): OwnedItem[];
  settings(): Settings;
  /** sqrt(width * height) of the current slide, the reference for relative sizes. */
  sizeRef(): number;
  emitLive(item: Item | null): void;
  /** Show (or hide, null) the presentation pointer on the audience screen. */
  emitPointer(state: PointerState | null): void;
  /** Current style of a pointer mode, sizes in page units of the current slide. */
  pointerStyle(mode: PointerMode): Omit<PointerState, 'x' | 'y'>;
  redrawCurrent(): void;
  linkAt(x: number, y: number): PdfLink | null;
  followLink(link: PdfLink): void;
  setTool(tool: ToolId): void;
  selectionChanged(): void;
}

interface Drag {
  pointerId: number;
  pointerType: string;
  tool: ToolId;
  start: { x: number; y: number };
  last: { x: number; y: number };
  downClient: { x: number; y: number };
  moved: boolean;
  draft?: StrokeItem | ShapeItem;
  origin?: Map<string, OwnedItem>;
  band?: Rect;
}

const SHAPES: ShapeKind[] = ['line', 'arrow', 'rect', 'ellipse'];

/**
 * A pen as the cursor, its tip on the hot spot. It leans right for a right-handed writer and
 * left for a left-handed one; the white outline keeps it visible on dark slides.
 */
function penCursor(hand: Handedness): string {
  const right = hand === 'right';
  const [x, y] = right ? [5, 29] : [27, 29];
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>` +
    `<g transform='translate(${x} ${y}) rotate(${right ? 35 : -35})' stroke-linejoin='round'>` +
    `<path d='M0 0L-3 -8V-27Q-3 -30 0 -30Q3 -30 3 -27V-8Z' fill='#263238' stroke='#fff' stroke-width='1.5'/>` +
    `<path d='M-0.2 -0.6L-2.6 -7.4H2.6L0.2 -0.6Z' fill='#90a4ae'/>` +
    `<path d='M0 0L-1.2 -3.4H1.2Z' fill='#111'/>` +
    `<path d='M-3 -8H3' stroke='#fff' stroke-width='1'/>` +
    `</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, crosshair`;
}

export function isPointerTool(t: ToolId): t is PointerMode {
  return t === 'laser' || t === 'magnifier' || t === 'blur';
}
let clipboard: Item[] = [];

function pressureOf(e: PointerEvent): number {
  return e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5;
}

/** Light tint of a colour, used as the fill of filled shapes. */
function tint(hex: string, amount = 0.8): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const [r, g, b] = [mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)];
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Turns pointer input on the presenter's current slide into annotations. */
export class ToolController {
  readonly selection = new Set<string>();
  /** Items hidden while being edited (text editor open). */
  readonly hidden = new Set<string>();
  private host: ToolHost;
  private drag: Drag | null = null;
  private hover: { x: number; y: number } | null = null;
  /** The pointer shown now (laser / magnifier / blur), null when hidden. */
  private pointer: PointerState | null = null;
  private trail = newLaserTrail();
  private pointerDirty = false;
  private liveDirty = false;
  private raf = 0;
  private editor: TextEditor | null = null;
  private linkHover = false;

  constructor(host: ToolHost) {
    this.host = host;
    host.view.onBaseDrawn = () => {
      if (this.pointer && this.pointer.mode !== 'laser') this.schedule();
    };
    const el = host.view.live;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.cancel(e));
    el.addEventListener('pointerleave', (e) => this.leave(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.updateCursor();
  }

  get tool(): ToolId {
    return this.host.settings().tool;
  }

  get editing(): boolean {
    return this.editor !== null;
  }

  get busy(): boolean {
    return this.drag !== null;
  }

  // ---- lifecycle --------------------------------------------------------------------

  /** Called before the current slide changes: finish whatever is in progress. */
  finishInteraction(): void {
    this.editor?.commit();
    if (this.drag) this.finishDrag(this.drag);
    this.drag = null;
    if (this.selection.size) {
      this.selection.clear();
      this.host.selectionChanged();
    }
    this.trail.points = [];
    this.host.emitLive(null);
    this.schedule();
  }

  toolChanged(): void {
    this.editor?.commit();
    if (this.tool !== 'select' && this.selection.size) {
      this.selection.clear();
      this.host.selectionChanged();
    }
    if (!isPointerTool(this.tool)) this.hidePointer();
    else if (this.pointer) this.pointerMove(this.pointer); // switch mode in place
    this.updateCursor();
    this.schedule();
  }

  /** Pointer size, colour or zoom changed: show the new style right away. */
  pointerStyleChanged(): void {
    if (this.pointer && isPointerTool(this.tool)) this.pointerMove(this.pointer);
  }

  relayout(): void {
    this.editor?.layout();
    this.schedule();
  }

  /** Show the cursor of the current tool (also after the writing hand changes). */
  updateCursor(): void {
    const cursors: Partial<Record<ToolId, string>> = {
      pointer: this.linkHover ? 'pointer' : 'default',
      pen: penCursor(this.host.settings().handedness),
      highlighter: 'crosshair',
      line: 'crosshair',
      arrow: 'crosshair',
      rect: 'crosshair',
      ellipse: 'crosshair',
      text: 'text',
      select: 'default',
      eraser: 'none',
      laser: 'none',
      magnifier: 'none',
      blur: 'none',
    };
    this.host.view.live.style.cursor = cursors[this.tool] ?? 'default';
  }

  // ---- pointer handling -------------------------------------------------------------

  private down(e: PointerEvent): void {
    if (this.drag) {
      // Palm rejection: a pen touching down replaces a touch interaction in progress.
      if (this.drag.pointerType === 'touch' && e.pointerType === 'pen') this.abortDrag();
      else return;
    }
    if (e.button === 1) return;
    const slide = this.host.slide();
    const p = this.host.view.clientToPage(e.clientX, e.clientY);
    if (!slide || !p) return;

    let tool = this.tool;
    const eraserEnd = e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);
    const secondary = e.button === 2;
    if (eraserEnd || (secondary && tool !== 'pointer' && !isPointerTool(tool))) tool = 'eraser';
    else if (e.button !== 0) return;
    if (this.editor && tool !== 'text') this.editor.commit();

    e.preventDefault();
    this.host.view.live.setPointerCapture(e.pointerId);
    const d: Drag = { pointerId: e.pointerId, pointerType: e.pointerType, tool, start: p, last: p, downClient: { x: e.clientX, y: e.clientY }, moved: false };
    this.drag = d;
    this.hover = p;

    if (tool === 'pen' || tool === 'highlighter') d.draft = this.newStroke(tool, p, e);
    else if (SHAPES.includes(tool as ShapeKind)) d.draft = this.newShape(tool as ShapeKind, p);
    else if (tool === 'eraser') {
      this.host.deck()?.beginGesture('Erase');
      this.eraseAt(p.x, p.y);
    } else if (tool === 'select') this.selectDown(d, p, e.shiftKey);
    else if (isPointerTool(tool)) this.pointerMove(p);
    if (d.draft) this.liveDirty = true;
    this.schedule();
  }

  private move(e: PointerEvent): void {
    const p = this.host.view.clientToPage(e.clientX, e.clientY);
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) {
      this.hover = p;
      if (p && isPointerTool(this.tool)) this.pointerMove(p);
      if (this.tool === 'pointer') this.updateLinkHover(p);
      if (this.tool === 'eraser' || this.tool === 'select') this.schedule();
      return;
    }
    if (!p) return;
    if (!d.moved && Math.hypot(e.clientX - d.downClient.x, e.clientY - d.downClient.y) > 3) d.moved = true;
    this.hover = p;

    switch (d.tool) {
      case 'pen':
      case 'highlighter': {
        const draft = d.draft as StrokeItem;
        if (e.shiftKey) {
          // Shift: straight line from the starting point.
          draft.pts = [draft.pts[0], draft.pts[1], draft.pts[2], r2(p.x), r2(p.y), r2(pressureOf(e))];
        } else {
          const list = e.getCoalescedEvents?.() ?? [];
          for (const ce of list.length ? list : [e]) this.addPoint(draft, ce);
        }
        this.liveDirty = true;
        break;
      }
      case 'line':
      case 'arrow':
      case 'rect':
      case 'ellipse': {
        const q = this.constrain(d, p, e.shiftKey);
        const draft = d.draft as ShapeItem;
        draft.x2 = r2(q.x);
        draft.y2 = r2(q.y);
        this.liveDirty = true;
        break;
      }
      case 'eraser': {
        const r = this.eraserRadius();
        const dist = Math.hypot(p.x - d.last.x, p.y - d.last.y);
        const steps = Math.max(1, Math.ceil(dist / (r * 0.5)));
        for (let i = 1; i <= steps; i++) {
          this.eraseAt(d.last.x + ((p.x - d.last.x) * i) / steps, d.last.y + ((p.y - d.last.y) * i) / steps);
        }
        break;
      }
      case 'select':
        if (d.origin) this.moveSelection(d, p);
        else if (d.band) d.band = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) };
        break;
      case 'laser':
      case 'magnifier':
      case 'blur':
        this.pointerMove(p);
        break;
    }
    d.last = p;
    this.schedule();
  }

  private up(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.drag = null;
    try {
      this.host.view.live.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (d.tool === 'text' && !d.moved) this.openTextEditor(d.start);
    else if (d.tool === 'pointer' && !d.moved) {
      const link = this.host.linkAt(d.start.x, d.start.y);
      if (link) this.host.followLink(link);
    } else if (d.tool === 'select' && d.band) {
      const band = d.band;
      if (!e.shiftKey) this.selection.clear();
      for (const o of this.host.visible()) if (itemIntersectsRect(o.item, band)) this.selection.add(o.item.id);
      this.host.selectionChanged();
    } else this.finishDrag(d);
    this.schedule();
  }

  private cancel(e: PointerEvent): void {
    if (this.drag && e.pointerId === this.drag.pointerId) this.abortDrag();
  }

  private leave(e: PointerEvent): void {
    if (this.drag && e.pointerId === this.drag.pointerId) return;
    this.hover = null;
    this.hidePointer();
    this.schedule();
  }

  private finishDrag(d: Drag): void {
    const deck = this.host.deck();
    const slide = this.host.slide();
    if (d.draft && deck && slide) {
      if (d.draft.type === 'stroke') {
        deck.addItem(slide.id, { ...d.draft, pts: d.draft.pts.slice() }, d.draft.tool === 'pen' ? 'Pen stroke' : 'Highlight');
      } else if (Math.hypot(d.draft.x2 - d.draft.x1, d.draft.y2 - d.draft.y1) > 2 / this.host.view.cssScale) {
        deck.addItem(slide.id, { ...d.draft }, 'Shape');
      }
    }
    if (d.tool === 'eraser' || d.origin) deck?.endGesture();
    this.host.emitLive(null);
  }

  private abortDrag(): void {
    const d = this.drag;
    this.drag = null;
    if (d && (d.tool === 'eraser' || d.origin)) this.host.deck()?.endGesture();
    this.host.emitLive(null);
    this.schedule();
  }

  // ---- drawing ----------------------------------------------------------------------

  private newStroke(tool: 'pen' | 'highlighter', p: { x: number; y: number }, e: PointerEvent): StrokeItem {
    const s = this.host.settings();
    const style = s.styles[tool];
    return {
      type: 'stroke',
      id: uid('i'),
      tool,
      color: style.color,
      width: r2(Math.max(0.2, style.size * this.host.sizeRef())),
      opacity: tool === 'highlighter' ? s.highlighterOpacity : 1,
      pressure: tool === 'pen' && e.pointerType === 'pen' && s.pressure,
      pts: [r2(p.x), r2(p.y), r2(pressureOf(e))],
    };
  }

  private addPoint(draft: StrokeItem, ev: PointerEvent): void {
    const p = this.host.view.clientToPage(ev.clientX, ev.clientY);
    if (!p) return;
    const pts = draft.pts;
    const n = pts.length;
    if (n >= 3 && Math.hypot(p.x - pts[n - 3], p.y - pts[n - 2]) < 0.6 / this.host.view.cssScale) return;
    pts.push(r2(p.x), r2(p.y), r2(pressureOf(ev)));
  }

  private newShape(shape: ShapeKind, p: { x: number; y: number }): ShapeItem {
    const s = this.host.settings();
    const style = s.styles.shape;
    const fill = s.fillShapes && (shape === 'rect' || shape === 'ellipse') ? tint(style.color) : null;
    return {
      type: 'shape',
      id: uid('i'),
      shape,
      color: style.color,
      width: r2(Math.max(0.2, style.size * this.host.sizeRef())),
      opacity: 1,
      fill,
      x1: r2(p.x),
      y1: r2(p.y),
      x2: r2(p.x),
      y2: r2(p.y),
    };
  }

  private constrain(d: Drag, p: { x: number; y: number }, shift: boolean) {
    if (!shift) return p;
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (d.tool === 'line' || d.tool === 'arrow') {
      const step = Math.PI / 12;
      const ang = Math.round(Math.atan2(dy, dx) / step) * step;
      const len = Math.hypot(dx, dy);
      return { x: d.start.x + len * Math.cos(ang), y: d.start.y + len * Math.sin(ang) };
    }
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: d.start.x + Math.sign(dx || 1) * m, y: d.start.y + Math.sign(dy || 1) * m };
  }

  // ---- eraser -----------------------------------------------------------------------

  private eraserRadius(): number {
    return this.host.settings().eraserSize / this.host.view.cssScale;
  }

  private eraseAt(x: number, y: number): void {
    const deck = this.host.deck();
    if (!deck) return;
    const r = this.eraserRadius();
    const partial = this.host.settings().eraserMode === 'partial';
    const changes = new Map<string, Item[]>();
    for (const { owner, item } of this.host.visible()) {
      if (this.hidden.has(item.id) || !hitTest(item, x, y, r)) continue;
      const list = changes.get(owner) ?? deck.byId(owner)?.items.slice();
      if (!list) continue;
      const idx = list.findIndex((i) => i.id === item.id);
      if (idx < 0) continue;
      if (item.type === 'stroke' && partial) {
        const pieces = eraseFromStroke(item, x, y, r);
        if (pieces === null) continue;
        list.splice(idx, 1, ...pieces);
      } else {
        list.splice(idx, 1);
      }
      changes.set(owner, list);
    }
    if (changes.size) deck.setItems([...changes].map(([slideId, items]) => ({ slideId, items })), 'Erase');
  }

  // ---- selection --------------------------------------------------------------------

  private selected(): OwnedItem[] {
    return this.host.visible().filter((o) => this.selection.has(o.item.id));
  }

  selectionBBox(): Rect | null {
    return itemsBBox(this.selected().map((o) => o.item));
  }

  private topItemAt(x: number, y: number, tol: number): OwnedItem | null {
    const vis = this.host.visible();
    for (let i = vis.length - 1; i >= 0; i--) if (hitTest(vis[i].item, x, y, tol)) return vis[i];
    return null;
  }

  private selectDown(d: Drag, p: { x: number; y: number }, shift: boolean): void {
    const tol = 5 / this.host.view.cssScale;
    const box = this.selectionBBox();
    if (box && !shift && pointInRect(p.x, p.y, box, tol)) {
      this.beginMove(d);
      return;
    }
    const hit = this.topItemAt(p.x, p.y, tol);
    if (hit) {
      if (shift) {
        if (this.selection.has(hit.item.id)) this.selection.delete(hit.item.id);
        else this.selection.add(hit.item.id);
        this.host.selectionChanged();
        return;
      }
      if (!this.selection.has(hit.item.id)) {
        this.selection.clear();
        this.selection.add(hit.item.id);
        this.host.selectionChanged();
      }
      this.beginMove(d);
      return;
    }
    if (!shift && this.selection.size) {
      this.selection.clear();
      this.host.selectionChanged();
    }
    d.band = { x: p.x, y: p.y, w: 0, h: 0 };
  }

  private beginMove(d: Drag): void {
    d.origin = new Map(this.selected().map((o) => [o.item.id, o]));
    this.host.deck()?.beginGesture('Move');
  }

  private moveSelection(d: Drag, p: { x: number; y: number }): void {
    const deck = this.host.deck();
    if (!deck || !d.origin) return;
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    const byOwner = new Map<string, Item[]>();
    for (const [id, { owner, item }] of d.origin) {
      const list = byOwner.get(owner) ?? deck.byId(owner)?.items.slice();
      if (!list) continue;
      const idx = list.findIndex((i) => i.id === id);
      if (idx >= 0) list[idx] = translateItem(item, dx, dy);
      byOwner.set(owner, list);
    }
    deck.setItems([...byOwner].map(([slideId, items]) => ({ slideId, items })), 'Move');
  }

  /** Remove the selected items (from whichever slides own them). */
  deleteSelection(label = 'Delete'): void {
    const deck = this.host.deck();
    if (!deck || !this.selection.size) return;
    const owners = new Set(this.selected().map((o) => o.owner));
    deck.setItems(
      [...owners].map((slideId) => ({ slideId, items: deck.byId(slideId)!.items.filter((i) => !this.selection.has(i.id)) })),
      label,
    );
    this.selection.clear();
    this.host.selectionChanged();
    this.schedule();
  }

  /** Recolour / resize the selection; returns false when nothing is selected. */
  styleSelection(change: { color?: string; size?: number; styleKey?: StyleKey }): boolean {
    const deck = this.host.deck();
    if (!deck || !this.selection.size) return false;
    const ref = this.host.sizeRef();
    const byOwner = new Map<string, Item[]>();
    for (const { owner, item } of this.selected()) {
      const list = byOwner.get(owner) ?? deck.byId(owner)!.items.slice();
      const idx = list.findIndex((i) => i.id === item.id);
      let next: Item = item;
      if (change.color) next = { ...next, color: change.color } as Item;
      if (change.size !== undefined) {
        const kind: StyleKey = next.type === 'text' ? 'text' : next.type === 'shape' ? 'shape' : next.tool;
        if (!change.styleKey || change.styleKey === kind) {
          const v = r2(change.size * ref);
          next = next.type === 'text' ? { ...next, size: v } : { ...next, width: v };
        }
      }
      if (idx >= 0) list[idx] = next;
      byOwner.set(owner, list);
    }
    deck.setItems([...byOwner].map(([slideId, items]) => ({ slideId, items })), 'Restyle');
    return true;
  }

  selectAll(): void {
    for (const o of this.host.visible()) this.selection.add(o.item.id);
    this.host.selectionChanged();
    this.schedule();
  }

  copySelection(): boolean {
    const items = this.selected().map((o) => o.item);
    if (!items.length) return false;
    clipboard = items;
    return true;
  }

  paste(): boolean {
    const deck = this.host.deck();
    const slide = this.host.slide();
    if (!deck || !slide || !clipboard.length) return false;
    const onSlide = new Set(this.host.visible().map((o) => o.item.id));
    const offset = clipboard.some((i) => onSlide.has(i.id)) ? 10 : 0;
    const pasted = clipboard.map((i) => cloneWithNewId(translateItem(i, offset, offset)));
    clipboard = pasted;
    deck.setItems([{ slideId: slide.id, items: [...slide.items, ...pasted] }], 'Paste');
    if (this.tool !== 'select') this.host.setTool('select');
    this.selection.clear();
    for (const i of pasted) this.selection.add(i.id);
    this.host.selectionChanged();
    this.schedule();
    return true;
  }

  /** Keyboard shortcuts that act on the selection; returns true when handled. */
  handleKey(e: { key: string; ctrl: boolean; shift: boolean }): boolean {
    if (this.editor) return false;
    const k = e.key.toLowerCase();
    if (this.selection.size) {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        this.deleteSelection();
        return true;
      }
      if (e.key === 'Escape') {
        this.selection.clear();
        this.host.selectionChanged();
        this.schedule();
        return true;
      }
      if (e.ctrl && k === 'c') return this.copySelection();
      if (e.ctrl && k === 'x') {
        this.copySelection();
        this.deleteSelection('Cut');
        return true;
      }
      if (e.ctrl && k === 'd') {
        this.copySelection();
        return this.paste();
      }
    }
    if (e.ctrl && k === 'v') return this.paste();
    if (e.ctrl && k === 'a' && this.tool === 'select') {
      this.selectAll();
      return true;
    }
    return false;
  }

  // ---- text -------------------------------------------------------------------------

  private openTextEditor(p: { x: number; y: number }): void {
    const slide = this.host.slide();
    if (!slide) return;
    const tol = 3 / this.host.view.cssScale;
    const vis = this.host.visible();
    for (let i = vis.length - 1; i >= 0; i--) {
      const o = vis[i];
      if (o.item.type === 'text' && hitTest(o.item, p.x, p.y, tol)) {
        this.editor = new TextEditor(this, this.host, o.owner, o.item, true);
        return;
      }
    }
    const style = this.host.settings().styles.text;
    const size = r2(Math.max(2, style.size * this.host.sizeRef()));
    const item: TextItem = { type: 'text', id: uid('i'), color: style.color, size, x: r2(p.x - size * 0.1), y: r2(p.y - size * 0.65), text: '' };
    this.editor = new TextEditor(this, this.host, slide.id, item, false);
  }

  editorClosed(ed: TextEditor): void {
    if (this.editor === ed) this.editor = null;
  }

  // ---- laser & pointer --------------------------------------------------------------

  private pointerMove(p: { x: number; y: number }): void {
    const tool = this.tool;
    if (!isPointerTool(tool)) return;
    this.pointer = { ...this.host.pointerStyle(tool), x: p.x, y: p.y };
    trackPointer(this.trail, this.pointer);
    this.pointerDirty = true;
    this.schedule();
  }

  private hidePointer(): void {
    if (!this.pointer) return;
    this.pointer = null;
    this.pointerDirty = true;
    this.schedule();
  }

  private updateLinkHover(p: { x: number; y: number } | null): void {
    const over = !!(p && this.host.linkAt(p.x, p.y));
    if (over !== this.linkHover) {
      this.linkHover = over;
      this.updateCursor();
    }
  }

  // ---- live layer -------------------------------------------------------------------

  schedule(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.renderLive());
  }

  private renderLive(): void {
    this.raf = 0;
    const view = this.host.view;
    const d = this.drag;
    if (this.liveDirty) {
      this.liveDirty = false;
      this.host.emitLive(d?.draft ?? null);
    }
    if (this.pointerDirty) {
      this.pointerDirty = false;
      this.host.emitPointer(this.pointer);
    }
    const ctx = view.liveContext();
    if (!ctx) return;
    const unit = 1 / view.cssScale;
    view.setLiveBlend(!!(d?.draft && d.draft.type === 'stroke' && d.draft.tool === 'highlighter'));
    if (d?.draft) drawItem(ctx, d.draft, true);

    if (this.selection.size) {
      const box = this.selectionBBox();
      if (box) {
        ctx.save();
        ctx.strokeStyle = '#2f7cf6';
        ctx.lineWidth = 1.3 * unit;
        ctx.setLineDash([5 * unit, 4 * unit]);
        ctx.strokeRect(box.x - 3 * unit, box.y - 3 * unit, box.w + 6 * unit, box.h + 6 * unit);
        ctx.restore();
      }
    }
    if (d?.band) {
      ctx.save();
      ctx.fillStyle = 'rgba(47, 124, 246, 0.08)';
      ctx.strokeStyle = '#2f7cf6';
      ctx.lineWidth = unit;
      ctx.setLineDash([4 * unit, 3 * unit]);
      ctx.fillRect(d.band.x, d.band.y, d.band.w, d.band.h);
      ctx.strokeRect(d.band.x, d.band.y, d.band.w, d.band.h);
      ctx.restore();
    }
    const erasing = d ? d.tool === 'eraser' : this.tool === 'eraser';
    if (erasing && this.hover) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.hover.x, this.hover.y, this.eraserRadius(), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fill();
      ctx.lineWidth = 1.2 * unit;
      ctx.strokeStyle = 'rgba(40, 40, 40, 0.85)';
      ctx.stroke();
      ctx.restore();
    }
    if (drawPointer(view, ctx, this.pointer, this.trail, () => this.schedule())) this.schedule();
  }
}

/** In-place text editing with a textarea that mirrors the canvas text layout. */
class TextEditor {
  readonly ta: HTMLTextAreaElement;
  private ctl: ToolController;
  private host: ToolHost;
  private slideId: string;
  private item: TextItem;
  private existing: boolean;
  private done = false;

  constructor(ctl: ToolController, host: ToolHost, slideId: string, item: TextItem, existing: boolean) {
    this.ctl = ctl;
    this.host = host;
    this.slideId = slideId;
    this.item = item;
    this.existing = existing;
    this.ta = h('textarea', { class: 'text-editor', spellcheck: false, wrap: 'off' });
    this.ta.value = item.text;
    this.ta.style.fontFamily = `"${TEXT_FONT_FAMILY}", sans-serif`;
    this.ta.style.lineHeight = String(TEXT_LINE_HEIGHT);
    this.ta.addEventListener('input', () => this.autosize());
    this.ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        this.commit();
      }
    });
    this.ta.addEventListener('blur', () => this.commit());
    host.view.overlay.append(this.ta);
    this.layout();
    if (existing) {
      ctl.hidden.add(item.id);
      host.redrawCurrent();
    }
    // Focus right away so no keystroke typed just after the click reaches the global shortcuts
    // (the pointerdown was default-prevented, so nothing moves focus afterwards).
    const focus = () => {
      if (this.done || document.activeElement === this.ta) return;
      this.ta.focus({ preventScroll: true });
      this.ta.setSelectionRange(this.ta.value.length, this.ta.value.length);
    };
    focus();
    requestAnimationFrame(focus);
  }

  layout(): void {
    const s = this.host.view.cssScale;
    const pos = this.host.view.pageToOverlay(this.item.x, this.item.y);
    Object.assign(this.ta.style, {
      left: `${pos.left}px`,
      top: `${pos.top}px`,
      fontSize: `${this.item.size * s}px`,
      color: this.item.color,
    });
    this.autosize();
  }

  private autosize(): void {
    const s = this.host.view.cssScale;
    const text = this.ta.value || ' ';
    const w = (textBlockWidth(text, this.item.size) + this.item.size * 0.8) * s;
    this.ta.style.width = `${Math.max(w, this.item.size * 2 * s)}px`;
    this.ta.style.height = `${textLines(text).length * TEXT_LINE_HEIGHT * this.item.size * s + 2}px`;
  }

  commit(): void {
    if (this.done) return;
    this.done = true;
    const text = this.ta.value.replace(/\s+$/, '');
    this.ta.remove();
    this.ctl.hidden.delete(this.item.id);
    this.ctl.editorClosed(this);
    const deck = this.host.deck();
    const slide = deck?.byId(this.slideId);
    if (!deck || !slide) return;
    if (this.existing) {
      if (!slide.items.some((i) => i.id === this.item.id)) return this.host.redrawCurrent();
      if (!text) deck.setItems([{ slideId: slide.id, items: slide.items.filter((i) => i.id !== this.item.id) }], 'Delete text');
      else if (text !== this.item.text) {
        deck.setItems([{ slideId: slide.id, items: slide.items.map((i) => (i.id === this.item.id ? { ...this.item, text } : i)) }], 'Edit text');
      } else this.host.redrawCurrent();
    } else if (text) {
      deck.addItem(slide.id, { ...this.item, text }, 'Text');
    }
  }
}
