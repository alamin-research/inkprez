import type { Item, Rect, SlideSource } from '../core/types.ts';
import { drawItems, drawPattern } from '../ink/canvas-render.ts';
import type { PdfDoc, RenderHandle, RenderRequest } from '../pdf/pdfdoc.ts';
import { h } from './dom.ts';

export interface SlideContent {
  source: SlideSource;
  /** Part of the page to show, in page units. */
  region: Rect;
  items: Item[];
}

export interface SlideViewOptions {
  className?: string;
  padding?: number;
  /** Render priority of this view's bitmaps. */
  priority?: number;
  /** How long to keep showing the previous slide while the next one renders (ms). */
  holdPrevious?: number;
}

function sameSource(a: SlideSource, b: SlideSource): boolean {
  if (a.kind === 'pdf' && b.kind === 'pdf') return a.page === b.page;
  if (a.kind === 'blank' && b.kind === 'blank') return a.width === b.width && a.height === b.height && a.pattern === b.pattern;
  return false;
}

/** A video frame on the slide (for the magnifier and blur pointers). */
export interface MediaFrame {
  el: HTMLVideoElement;
  /** Where the video is shown, in page units. */
  rect: Rect;
  /** A pop-up player: the rest of the slide is dimmed. */
  backdrop: boolean;
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/**
 * Shows one slide fitted into its element. Layers, bottom to top: base canvas (PDF bitmap +
 * committed ink), videos, ink again over the videos, live canvas (in-progress strokes,
 * pointers, selection), video controls and a DOM overlay (text editor).
 */
export class SlideView {
  /** Largest bitmap rendered for the magnifier (pixels; 16 MP = 64 MB). */
  static maxHiresPixels = 16e6;

  readonly el: HTMLDivElement;
  readonly base: HTMLCanvasElement;
  readonly live: HTMLCanvasElement;
  readonly overlay: HTMLDivElement;
  /** Video elements (VideoLayer). */
  readonly media: HTMLDivElement;
  /** Committed ink redrawn over the areas covered by videos. */
  readonly mediaInk: HTMLCanvasElement;
  /** Video control bars, above the drawing layer so they stay clickable. */
  readonly mediaUi: HTMLDivElement;
  /** Set by a VideoLayer: frames for the magnifier / blur pointers and whether any plays. */
  mediaHooks: { frames(): MediaFrame[]; playing(): boolean } | null = null;
  onLayout: (() => void) | null = null;
  /** Called after the base layer (slide + committed ink) was redrawn. */
  onBaseDrawn: (() => void) | null = null;

  private doc: PdfDoc | null = null;
  private content: SlideContent | null = null;
  private handle: RenderHandle | null = null;
  private prefetches: RenderHandle[] = [];
  private bitmap: HTMLCanvasElement | null = null;
  private bitmapKey = '';
  private wantedKey = '';
  private waiting = false;
  private holdTimer = 0;
  private resizeTimer = 0;
  private dpr = window.devicePixelRatio || 1;
  private box = { left: 0, top: 0, width: 0, height: 0 };
  private readonly padding: number;
  private readonly priority: number;
  private readonly holdPrevious: number;
  // magnifier / blur pointer helpers
  private baseVersion = 0;
  private hiresKey = '';
  private hiresBitmap: HTMLCanvasElement | null = null;
  private hiresHandle: RenderHandle | null = null;
  private blurCache: { key: string; canvas: HTMLCanvasElement } | null = null;
  private mediaRects: Rect[] = [];
  private layoutListeners: (() => void)[] = [];

  constructor(opts: SlideViewOptions = {}) {
    this.padding = opts.padding ?? 0;
    this.priority = opts.priority ?? 5;
    this.holdPrevious = opts.holdPrevious ?? 140;
    // Zero-sized until the first layout (a new canvas would otherwise claim to be 300x150).
    this.base = h('canvas', { class: 'sv-base', width: 0, height: 0 });
    this.live = h('canvas', { class: 'sv-live', width: 0, height: 0 });
    this.overlay = h('div', { class: 'sv-overlay' });
    this.media = h('div', { class: 'sv-media' });
    this.mediaInk = h('canvas', { class: 'sv-media-ink', width: 0, height: 0 });
    this.mediaUi = h('div', { class: 'sv-media-ui' });
    this.el = h('div', { class: 'slide-view ' + (opts.className ?? '') }, this.base, this.media, this.mediaInk, this.live, this.mediaUi, this.overlay);
    new ResizeObserver(() => this.layout()).observe(this.el);
  }

  get hasContent(): boolean {
    return this.content !== null;
  }

  /** What the view shows now. */
  get current(): SlideContent | null {
    return this.content;
  }

  get region(): Rect | null {
    return this.content?.region ?? null;
  }

  /** CSS pixels per page unit. */
  get cssScale(): number {
    return this.content && this.box.width ? this.box.width / this.content.region.w : 1;
  }

  /** Called after every layout (size or slide change), in addition to onLayout. */
  addLayoutListener(fn: () => void): void {
    this.layoutListeners.push(fn);
  }

  setDoc(doc: PdfDoc | null): void {
    this.dropPointerCaches();
    this.doc = doc;
    this.bitmap = null;
    this.bitmapKey = '';
    this.handle?.cancel();
    this.handle = null;
    this.refresh();
  }

  setContent(content: SlideContent | null): void {
    const prev = this.content;
    this.content = content;
    if (prev && content && sameSource(prev.source, content.source) && sameRect(prev.region, content.region)) {
      if (prev.items !== content.items) this.drawBase();
      return;
    }
    this.dropPointerCaches();
    const regionChanged = !prev || !content || !sameRect(prev.region, content.region);
    if (regionChanged) this.layout(true);
    else this.refresh();
  }

  setItems(items: Item[]): void {
    if (!this.content || this.content.items === items) return;
    this.content = { ...this.content, items };
    this.drawBase();
  }

  /** Warm the cache for slides likely to be shown next (same size as this view). */
  prefetch(contents: { source: SlideSource; region: Rect }[]): void {
    for (const p of this.prefetches) p.cancel();
    this.prefetches = [];
    if (!this.doc || !this.content) return;
    for (const c of contents) {
      if (c.source.kind !== 'pdf') continue;
      const size = this.pixelSize(c.region);
      if (!size) continue;
      this.prefetches.push(this.doc.render({ page: c.source.page, region: c.region, ...size, priority: this.priority - 3 }));
    }
  }

  private pixelSize(region: Rect): { width: number; height: number } | null {
    const avail = this.available();
    if (!avail) return null;
    const scale = Math.min(avail.w / region.w, avail.h / region.h);
    return { width: Math.max(1, Math.round(region.w * scale * this.dpr)), height: Math.max(1, Math.round(region.h * scale * this.dpr)) };
  }

  private available(): { w: number; h: number } | null {
    const w = this.el.clientWidth - 2 * this.padding;
    const hgt = this.el.clientHeight - 2 * this.padding;
    return w > 4 && hgt > 4 ? { w, h: hgt } : null;
  }

  private layout(immediate = false): void {
    this.dpr = window.devicePixelRatio || 1;
    const c = this.content;
    const avail = this.available();
    if (!c || !avail) {
      this.base.width = this.live.width = 0;
      this.box = { left: 0, top: 0, width: 0, height: 0 };
      return;
    }
    const size = this.pixelSize(c.region)!;
    const cssW = size.width / this.dpr;
    const cssH = size.height / this.dpr;
    const left = Math.round(((this.el.clientWidth - cssW) / 2) * this.dpr) / this.dpr;
    const top = Math.round(((this.el.clientHeight - cssH) / 2) * this.dpr) / this.dpr;
    const changed = size.width !== this.base.width || size.height !== this.base.height;
    this.box = { left, top, width: cssW, height: cssH };
    for (const el of [this.base, this.media, this.mediaInk, this.live, this.mediaUi, this.overlay]) {
      Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${cssW}px`, height: `${cssH}px` });
    }
    const firstSizing = this.base.width === 0;
    if (changed) {
      this.base.width = this.live.width = size.width;
      this.base.height = this.live.height = size.height;
    }
    if (immediate || (changed && firstSizing)) {
      clearTimeout(this.resizeTimer);
      this.refresh();
    } else if (changed) {
      // While resizing, show the stretched old bitmap and re-render once resizing pauses.
      if (this.bitmap && this.bitmapKey === this.wantedKey) this.drawBase();
      clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => this.refresh(), 120);
    }
    this.onLayout?.();
    for (const fn of this.layoutListeners) fn();
  }

  private refresh(): void {
    clearTimeout(this.holdTimer);
    const c = this.content;
    if (!c || !this.base.width) {
      this.waiting = false;
      this.clearBase();
      return;
    }
    if (c.source.kind !== 'pdf' || !this.doc) {
      this.waiting = false;
      this.drawBase();
      return;
    }
    const req: RenderRequest = { page: c.source.page, region: c.region, width: this.base.width, height: this.base.height, priority: this.priority };
    const key = `${this.base.width}x${this.base.height}|${c.source.page}|${c.region.x},${c.region.y},${c.region.w},${c.region.h}`;
    this.wantedKey = key;
    if (this.bitmapKey === key && this.bitmap) {
      this.waiting = false;
      this.drawBase();
      return;
    }
    const hit = this.doc.peek(req);
    if (hit) {
      this.bitmap = hit;
      this.bitmapKey = key;
      this.waiting = false;
      this.drawBase();
      return;
    }
    this.handle?.cancel();
    const handle = this.doc.render(req);
    this.handle = handle;
    // Keep the previous frame briefly (avoids a white flash), then show a blank page.
    this.waiting = this.holdPrevious > 0;
    if (this.waiting) {
      this.holdTimer = window.setTimeout(() => {
        if (this.wantedKey === key && this.bitmapKey !== key) {
          this.waiting = false;
          this.drawBase();
        }
      }, this.holdPrevious);
    } else {
      this.drawBase();
    }
    void handle.promise.then((canvas) => {
      if (!canvas || this.wantedKey !== key) return;
      clearTimeout(this.holdTimer);
      this.bitmap = canvas;
      this.bitmapKey = key;
      this.waiting = false;
      this.drawBase();
    });
  }

  private clearBase(): void {
    const ctx = this.base.getContext('2d');
    ctx?.clearRect(0, 0, this.base.width, this.base.height);
  }

  /** Redraw PDF bitmap + committed annotations. */
  drawBase(): void {
    const c = this.content;
    if (!c || !this.base.width || this.waiting) return;
    const ctx = this.base.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (c.source.kind === 'pdf' && this.bitmap && this.bitmapKey === this.wantedKey) {
      ctx.drawImage(this.bitmap, 0, 0, this.base.width, this.base.height);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, this.base.width, this.base.height);
    }
    const s = this.base.width / c.region.w;
    ctx.setTransform(s, 0, 0, s, -c.region.x * s, -c.region.y * s);
    if (c.source.kind === 'blank') drawPattern(ctx, c.source.pattern, c.source.width, c.source.height);
    drawItems(ctx, c.items);
    this.baseVersion++;
    this.drawMediaInk();
    this.onBaseDrawn?.();
  }

  // ---- videos ---------------------------------------------------------------------------

  /** Areas (page units) where videos cover the slide; the ink there is drawn above them. */
  setMediaRects(rects: Rect[]): void {
    if (!rects.length && !this.mediaRects.length) return;
    this.mediaRects = rects;
    this.drawMediaInk();
  }

  private drawMediaInk(): void {
    const ink = this.mediaInk;
    const c = this.content;
    if (!this.mediaRects.length || !c || !this.base.width) {
      if (ink.width) ink.width = ink.height = 0;
      return;
    }
    if (ink.width !== this.base.width || ink.height !== this.base.height) {
      ink.width = this.base.width;
      ink.height = this.base.height;
    }
    const ctx = ink.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ink.width, ink.height);
    if (!c.items.length) return;
    const s = ink.width / c.region.w;
    ctx.setTransform(s, 0, 0, s, -c.region.x * s, -c.region.y * s);
    ctx.save();
    ctx.beginPath();
    for (const r of this.mediaRects) ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    drawItems(ctx, c.items);
    ctx.restore();
  }

  /** A page rectangle in CSS pixels, relative to the slide box. */
  pageRectToCss(r: Rect): { left: number; top: number; width: number; height: number } {
    const c = this.content;
    const s = this.cssScale;
    return { left: c ? (r.x - c.region.x) * s : 0, top: c ? (r.y - c.region.y) * s : 0, width: r.w * s, height: r.h * s };
  }

  // ---- magnifier & blur pointer -------------------------------------------------------

  /**
   * A sharper rendering of the current PDF page for the magnifier, about `factor` times the
   * on-screen resolution. Returns null while it renders (onReady fires when it is done) or
   * when the on-screen bitmap is already sharp enough.
   */
  hires(factor: number, onReady: () => void): HTMLCanvasElement | null {
    const c = this.content;
    if (!c || c.source.kind !== 'pdf' || !this.doc || !this.base.width) return null;
    const f = Math.min(factor, Math.sqrt(SlideView.maxHiresPixels / (this.base.width * this.base.height)));
    if (f < 1.2) return null;
    const width = Math.round(this.base.width * f);
    const height = Math.round(this.base.height * f);
    const g = c.region;
    const key = `${c.source.page}|${g.x},${g.y},${g.w},${g.h}|${width}x${height}`;
    if (this.hiresKey === key) return this.hiresBitmap;
    this.dropHires();
    this.hiresKey = key;
    const handle = this.doc.render({ page: c.source.page, region: g, width, height, priority: this.priority - 1, cache: false });
    this.hiresHandle = handle;
    void handle.promise.then((canvas) => {
      if (!canvas || this.hiresKey !== key) return;
      this.hiresBitmap = canvas;
      onReady();
    });
    return null;
  }

  /** The base layer blurred by `radius` device pixels (cached until the base changes). */
  blurred(radius: number): HTMLCanvasElement | null {
    if (!this.base.width || !this.content) return null;
    const key = `${this.baseVersion}|${this.base.width}x${this.base.height}|${radius.toFixed(1)}`;
    if (this.blurCache?.key === key) return this.blurCache.canvas;
    const canvas = this.blurCache?.canvas ?? document.createElement('canvas');
    canvas.width = this.base.width;
    canvas.height = this.base.height;
    const ctx = canvas.getContext('2d')!;
    // The sharp copy underneath keeps the edges from fading out where the blur samples outside.
    ctx.drawImage(this.base, 0, 0);
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(this.base, 0, 0);
    ctx.filter = 'none';
    this.blurCache = { key, canvas };
    return canvas;
  }

  private dropHires(): void {
    this.hiresHandle?.cancel();
    this.hiresHandle = null;
    if (this.hiresBitmap) this.hiresBitmap.width = this.hiresBitmap.height = 0;
    this.hiresBitmap = null;
    this.hiresKey = '';
  }

  private dropPointerCaches(): void {
    this.dropHires();
    if (this.blurCache) this.blurCache.canvas.width = this.blurCache.canvas.height = 0;
    this.blurCache = null;
  }

  /** Clear the live layer and return its context with the page transform applied. */
  liveContext(): CanvasRenderingContext2D | null {
    const ctx = this.live.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
    const c = this.content;
    if (!c || !this.live.width) return null;
    const s = this.live.width / c.region.w;
    ctx.setTransform(s, 0, 0, s, -c.region.x * s, -c.region.y * s);
    return ctx;
  }

  clearLive(): void {
    const ctx = this.live.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
  }

  /** Highlighter strokes in progress must multiply with the slide underneath. */
  setLiveBlend(multiply: boolean): void {
    this.live.style.mixBlendMode = multiply ? 'multiply' : 'normal';
  }

  clientToPage(clientX: number, clientY: number): { x: number; y: number } | null {
    const c = this.content;
    if (!c || !this.box.width) return null;
    const r = this.base.getBoundingClientRect();
    return {
      x: c.region.x + ((clientX - r.left) / r.width) * c.region.w,
      y: c.region.y + ((clientY - r.top) / r.height) * c.region.h,
    };
  }

  /** Position of a page point relative to the overlay element, in CSS px. */
  pageToOverlay(x: number, y: number): { left: number; top: number } {
    const c = this.content!;
    return { left: (x - c.region.x) * this.cssScale, top: (y - c.region.y) * this.cssScale };
  }
}
