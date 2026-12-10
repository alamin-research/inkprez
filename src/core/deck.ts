import type { Item, Slide, SlideSource } from './types.ts';
import { uid } from './util.ts';

interface ItemsChange {
  slideId: string;
  before: Item[];
  after: Item[];
}

type HistoryEntry =
  | { kind: 'items'; label: string; changes: ItemsChange[] }
  | { kind: 'slides'; label: string; before: Slide[]; after: Slide[]; focusBefore: number; focusAfter: number };

export interface DeckChange {
  /** Slides whose items changed. */
  slideIds: string[];
  /** Slides were inserted / removed. */
  structural: boolean;
  /** Only typed notes changed (no redraw needed). */
  notesOnly: boolean;
  origin: 'edit' | 'undo' | 'redo';
}

export interface UndoResult {
  label: string;
  /** Slide the user should be shown after undo/redo. */
  focusSlideId?: string;
  focusIndex?: number;
}

const MAX_HISTORY = 400;

/**
 * The presentation as shown: PDF pages in order plus inserted whiteboard slides, each with
 * its annotations and typed notes. Item arrays are immutable values: every edit replaces a
 * slide's `items` array, which keeps undo snapshots cheap and change detection trivial.
 */
export class Deck {
  slides: Slide[];
  /** Increments on every change; used for dirty tracking. */
  revision = 0;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<(c: DeckChange) => void>();
  private gesture: Map<string, Item[]> | null = null;
  private gestureLabel = '';

  constructor(slides: Slide[]) {
    this.slides = slides;
  }

  static forPdf(numPages: number): Deck {
    const slides: Slide[] = [];
    for (let i = 0; i < numPages; i++) slides.push(Deck.newSlide({ kind: 'pdf', page: i }));
    return new Deck(slides);
  }

  static newSlide(source: SlideSource, items: Item[] = [], notes = ''): Slide {
    return { id: uid('s'), source, items, notes };
  }

  get length(): number {
    return this.slides.length;
  }

  indexOfId(id: string): number {
    return this.slides.findIndex((s) => s.id === id);
  }

  byId(id: string): Slide | undefined {
    return this.slides.find((s) => s.id === id);
  }

  onChange(fn: (c: DeckChange) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(c: Partial<DeckChange> & { origin: DeckChange['origin'] }): void {
    this.revision++;
    const full: DeckChange = { slideIds: [], structural: false, notesOnly: false, ...c };
    for (const fn of this.listeners) fn(full);
  }

  private record(entry: HistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
  }

  // ---- item edits -------------------------------------------------------------------

  /** Replace the items of one or more slides as a single undoable step. */
  setItems(changes: { slideId: string; items: Item[] }[], label: string): void {
    const recorded: ItemsChange[] = [];
    for (const ch of changes) {
      const slide = this.byId(ch.slideId);
      if (!slide || slide.items === ch.items) continue;
      const before = slide.items;
      slide.items = ch.items;
      if (this.gesture) {
        if (!this.gesture.has(slide.id)) this.gesture.set(slide.id, before);
      } else {
        recorded.push({ slideId: slide.id, before, after: ch.items });
      }
    }
    if (!this.gesture && recorded.length) this.record({ kind: 'items', label, changes: recorded });
    const ids = changes.map((c) => c.slideId);
    if (ids.length) this.emit({ slideIds: ids, origin: 'edit' });
  }

  addItem(slideId: string, item: Item, label = 'Draw'): void {
    const slide = this.byId(slideId);
    if (slide) this.setItems([{ slideId, items: [...slide.items, item] }], label);
  }

  /** Group all edits until endGesture() into one undo step (eraser drags, moves, ...). */
  beginGesture(label: string): void {
    if (this.gesture) this.endGesture();
    this.gesture = new Map();
    this.gestureLabel = label;
  }

  endGesture(): void {
    const g = this.gesture;
    this.gesture = null;
    if (!g) return;
    const changes: ItemsChange[] = [];
    for (const [slideId, before] of g) {
      const slide = this.byId(slideId);
      if (slide && slide.items !== before) changes.push({ slideId, before, after: slide.items });
    }
    if (changes.length) this.record({ kind: 'items', label: this.gestureLabel, changes });
  }

  get inGesture(): boolean {
    return this.gesture !== null;
  }

  // ---- notes ------------------------------------------------------------------------

  setNotes(slideId: string, notes: string): void {
    const slide = this.byId(slideId);
    if (!slide || slide.notes === notes) return;
    slide.notes = notes;
    this.emit({ slideIds: [slideId], notesOnly: true, origin: 'edit' });
  }

  // ---- structure --------------------------------------------------------------------

  insertSlide(index: number, slide: Slide, label: string, focusBefore: number): void {
    const before = this.slides.slice();
    this.slides.splice(index, 0, slide);
    this.record({ kind: 'slides', label, before, after: this.slides.slice(), focusBefore, focusAfter: index });
    this.emit({ structural: true, slideIds: [slide.id], origin: 'edit' });
  }

  /** Change a slide's source in place (e.g. a whiteboard's background). Not undoable. */
  updateSource(slideId: string, source: SlideSource): void {
    const slide = this.byId(slideId);
    if (!slide) return;
    slide.source = source;
    this.emit({ structural: true, slideIds: [slideId], origin: 'edit' });
  }

  removeSlide(index: number, label: string, focusAfter: number): void {
    if (index < 0 || index >= this.slides.length) return;
    const before = this.slides.slice();
    const [removed] = this.slides.splice(index, 1);
    this.record({ kind: 'slides', label, before, after: this.slides.slice(), focusBefore: index, focusAfter });
    this.emit({ structural: true, slideIds: [removed.id], origin: 'edit' });
  }

  // ---- history ----------------------------------------------------------------------

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }

  redoLabel(): string | null {
    return this.redoStack.at(-1)?.label ?? null;
  }

  undo(): UndoResult | null {
    if (this.gesture) this.endGesture();
    const e = this.undoStack.pop();
    if (!e) return null;
    this.redoStack.push(e);
    return this.applyEntry(e, 'undo');
  }

  redo(): UndoResult | null {
    if (this.gesture) this.endGesture();
    const e = this.redoStack.pop();
    if (!e) return null;
    this.undoStack.push(e);
    return this.applyEntry(e, 'redo');
  }

  private applyEntry(e: HistoryEntry, origin: 'undo' | 'redo'): UndoResult {
    if (e.kind === 'items') {
      const ids: string[] = [];
      for (const ch of e.changes) {
        const slide = this.byId(ch.slideId);
        if (!slide) continue;
        slide.items = origin === 'undo' ? ch.before : ch.after;
        ids.push(slide.id);
      }
      this.emit({ slideIds: ids, origin });
      return { label: e.label, focusSlideId: e.changes.at(-1)?.slideId };
    }
    this.slides = (origin === 'undo' ? e.before : e.after).slice();
    this.emit({ structural: true, origin });
    return { label: e.label, focusIndex: origin === 'undo' ? e.focusBefore : e.focusAfter };
  }

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
