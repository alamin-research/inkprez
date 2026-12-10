import type { PdfDoc } from '../pdf/pdfdoc.ts';
import { h } from './dom.ts';
import { SlideView, type SlideContent } from './slide-view.ts';

export interface OverviewHost {
  doc(): PdfDoc | null;
  count(): number;
  contentFor(i: number): SlideContent;
  caption(i: number): string;
  currentIndex(): number;
  frameStart(i: number): boolean;
  goto(i: number): void;
}

/** Full-window grid of slide thumbnails (with annotations) for quick navigation. */
export class Overview {
  private host: OverviewHost;
  private backdrop: HTMLElement | null = null;
  private tiles: HTMLElement[] = [];
  private views: SlideView[] = [];
  private focus = 0;
  private observer: IntersectionObserver | null = null;
  private onKey = (e: KeyboardEvent) => this.key(e);

  constructor(host: OverviewHost) {
    this.host = host;
  }

  get isOpen(): boolean {
    return this.backdrop !== null;
  }

  open(): void {
    if (this.backdrop || !this.host.doc()) return;
    const n = this.host.count();
    const grid = h('div', { class: 'overview-grid' });
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          const i = Number((en.target as HTMLElement).dataset.index);
          const v = this.views[i];
          if (v && !v.hasContent) {
            v.setDoc(this.host.doc());
            v.setContent(this.host.contentFor(i));
          }
        }
      },
      { rootMargin: '200px' },
    );
    for (let i = 0; i < n; i++) {
      const content = this.host.contentFor(i);
      const view = new SlideView({ className: 'thumb', priority: 1, holdPrevious: 0 });
      view.el.style.aspectRatio = `${content.region.w} / ${content.region.h}`;
      const tile = h(
        'button',
        { class: 'overview-tile' + (this.host.frameStart(i) ? ' frame-start' : ''), onclick: () => this.choose(i) },
        view.el,
        h('span', { class: 'overview-caption' }, this.host.caption(i)),
      );
      tile.dataset.index = String(i);
      this.tiles.push(tile);
      this.views.push(view);
      grid.append(tile);
      this.observer.observe(tile);
    }
    this.backdrop = h(
      'div',
      { class: 'modal-backdrop overview' },
      h('div', { class: 'overview-head' }, h('span', null, 'Slide overview'), h('span', { class: 'hint' }, 'Arrows to move · Enter to go · Esc to close'), h('button', { class: 'btn', onclick: () => this.close() }, 'Close')),
      grid,
    );
    document.body.append(this.backdrop);
    document.addEventListener('keydown', this.onKey, true);
    this.setFocus(this.host.currentIndex(), true);
  }

  close(): void {
    this.observer?.disconnect();
    this.observer = null;
    for (const v of this.views) v.setDoc(null);
    this.views = [];
    this.tiles = [];
    this.backdrop?.remove();
    this.backdrop = null;
    document.removeEventListener('keydown', this.onKey, true);
  }

  private choose(i: number): void {
    this.close();
    this.host.goto(i);
  }

  private setFocus(i: number, center = false): void {
    if (!this.tiles.length) return;
    this.focus = Math.max(0, Math.min(this.tiles.length - 1, i));
    this.tiles.forEach((t, j) => t.classList.toggle('focused', j === this.focus));
    this.tiles.forEach((t, j) => t.classList.toggle('current', j === this.host.currentIndex()));
    this.tiles[this.focus].scrollIntoView({ block: center ? 'center' : 'nearest' });
    this.tiles[this.focus].focus({ preventScroll: true });
  }

  private columns(): number {
    if (this.tiles.length < 2) return 1;
    const top = this.tiles[0].offsetTop;
    const idx = this.tiles.findIndex((t) => t.offsetTop !== top);
    return idx < 0 ? this.tiles.length : idx;
  }

  private key(e: KeyboardEvent): void {
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    switch (e.key) {
      case 'Escape':
      case 'g':
      case 'G':
        handled();
        this.close();
        break;
      case 'Enter':
      case ' ':
        handled();
        this.choose(this.focus);
        break;
      case 'ArrowRight':
        handled();
        this.setFocus(this.focus + 1);
        break;
      case 'ArrowLeft':
        handled();
        this.setFocus(this.focus - 1);
        break;
      case 'ArrowDown':
        handled();
        this.setFocus(this.focus + this.columns());
        break;
      case 'ArrowUp':
        handled();
        this.setFocus(this.focus - this.columns());
        break;
      case 'Home':
        handled();
        this.setFocus(0);
        break;
      case 'End':
        handled();
        this.setFocus(this.tiles.length - 1);
        break;
    }
  }
}
