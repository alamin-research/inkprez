import type { AudienceView, SyncMessage } from '../core/sync.ts';
import type { Item, PointerState } from '../core/types.ts';
import type { VideoState } from '../core/video.ts';
import { drawItem } from '../ink/canvas-render.ts';
import { drawPointer, newLaserTrail, trackPointer } from '../ink/pointer-fx.ts';
import { MediaIndex, resolveVideoUrl } from '../pdf/media.ts';
import { PdfDoc } from '../pdf/pdfdoc.ts';
import type { Platform } from '../platform/platform.ts';
import { h } from '../ui/dom.ts';
import { SlideView } from '../ui/slide-view.ts';
import { VideoLayer } from '../ui/video-layer.ts';

/** Keys the audience window handles itself instead of forwarding to the presenter. */
const LOCAL_KEYS = new Set(['F11', 'F12']);

/**
 * The audience (projector) window: shows exactly what the presenter sends, including
 * strokes while they are being drawn and the laser pointer. Keys and wheel go back to
 * the presenter so a clicker / keyboard works whichever window has focus.
 */
export class AudienceApp {
  private readonly p: Platform;
  private readonly sv: SlideView;
  private readonly videos: VideoLayer;
  private readonly cover: HTMLElement;
  private readonly waiting: HTMLElement;
  private readonly root: HTMLElement;

  private doc: PdfDoc | null = null;
  private pdfPath: string | null = null;
  private pdfBytes: Uint8Array | null = null;
  private media: MediaIndex | null = null;
  private videoStates: VideoState[] = [];
  private docVersion = -1;
  private wantedDoc = -1;
  private pending: AudienceView | null = null;
  private shown: AudienceView | null = null;
  private live: Item | null = null;
  private pointer: PointerState | null = null;
  private trail = newLaserTrail();
  private raf = 0;
  private cursorTimer = 0;
  private reportedWidth = 0;

  constructor(platform: Platform, mount: HTMLElement) {
    this.p = platform;
    this.sv = new SlideView({ className: 'audience-view', padding: 0, priority: 10, holdPrevious: 250 });
    this.sv.onLayout = () => {
      this.schedule();
      this.reportMetrics();
    };
    this.sv.onBaseDrawn = () => {
      if (this.pointer && this.pointer.mode !== 'laser') this.schedule();
    };
    this.videos = new VideoLayer(this.sv, {
      controls: false,
      resolve: (spec) => resolveVideoUrl(this.p, this.pdfPath, this.mediaIndex(), spec),
      onError: (spec, f) => this.p.send({ t: 'videoEvent', id: spec.id, name: spec.name, kind: 'error', message: f.message }),
      onBlocked: (spec) => this.p.send({ t: 'videoEvent', id: spec.id, name: spec.name, kind: 'blocked', message: '' }),
    });
    this.cover = h('div', { class: 'audience-cover' });
    this.waiting = h(
      'div',
      { class: 'audience-waiting' },
      h('img', { src: 'logo.svg', alt: '' }),
      h('div', null, 'inkPrez'),
      h('small', null, 'Waiting for the presenter…'),
    );
    this.root = h('div', { class: 'app audience' }, this.sv.el, this.cover, this.waiting);
    mount.append(this.root);
    this.p.setTitle('inkPrez — Audience');
    this.wireInput();
  }

  init(): void {
    this.p.onMessage((m) => this.onMessage(m));
    this.p.send({ t: 'hello' });
    this.reportedWidth = 0;
    this.reportMetrics();
  }

  private onMessage(msg: SyncMessage): void {
    switch (msg.t) {
      case 'doc':
        void this.loadDoc(msg.version, msg.path, msg.bytes);
        break;
      case 'view':
        this.pending = msg.view;
        this.applyPending();
        break;
      case 'live':
        this.live = msg.item;
        this.schedule();
        break;
      case 'pointer':
        this.pointer = msg.state;
        trackPointer(this.trail, msg.state);
        this.schedule();
        break;
      case 'video':
        this.videoStates = msg.states;
        this.videos.applyStates(msg.states);
        break;
      case 'close':
        void this.p.requestClose();
        break;
    }
  }

  private async loadDoc(version: number, path: string | null, bytes?: Uint8Array): Promise<void> {
    this.wantedDoc = version;
    try {
      const data = bytes ?? (path ? await this.p.readFile(path) : null);
      if (!data) return;
      const doc = await PdfDoc.load(data);
      if (this.wantedDoc !== version) {
        doc.destroy();
        return;
      }
      const old = this.doc;
      this.doc = doc;
      this.docVersion = version;
      this.pdfPath = path;
      this.pdfBytes = data;
      this.videos.clear();
      this.videoStates = [];
      this.media?.destroy();
      this.media = null;
      this.shown = null;
      this.sv.setDoc(doc);
      old?.destroy();
      this.applyPending();
    } catch (e) {
      console.error('Audience: could not load the PDF', e);
    }
  }

  private applyPending(): void {
    const v = this.pending;
    if (!v) return;
    const needsDoc = v.source.kind === 'pdf';
    if (needsDoc && (!this.doc || v.docVersion !== this.docVersion)) return; // wait for the document
    const prev = this.shown;
    this.shown = v;
    this.waiting.hidden = true;
    this.cover.className = `audience-cover ${v.screen}`;
    const slideChanged =
      !prev || prev.source.kind !== v.source.kind || (prev.source.kind === 'pdf' && v.source.kind === 'pdf' && prev.source.page !== v.source.page);
    if (slideChanged) {
      this.live = null;
      this.trail.points = [];
    }
    this.sv.setContent({ source: v.source, region: v.region, items: v.items });
    this.sv.prefetch(v.prefetch);
    this.videos.setCovered(v.screen !== 'normal');
    this.videos.setVideos(v.videos ?? []);
    this.videos.applyStates(this.videoStates);
    this.schedule();
  }

  /** Read on demand: only videos embedded in the PDF need it. */
  private mediaIndex(): MediaIndex | null {
    if (!this.media && this.doc && this.pdfBytes) this.media = new MediaIndex(this.doc, this.pdfBytes);
    return this.media;
  }

  private schedule(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.renderLive());
  }

  private renderLive(): void {
    this.raf = 0;
    const ctx = this.sv.liveContext();
    if (!ctx) return;
    const live = this.live;
    this.sv.setLiveBlend(!!(live && live.type === 'stroke' && live.tool === 'highlighter'));
    if (live) drawItem(ctx, live, true);
    if (drawPointer(this.sv, ctx, this.pointer, this.trail, () => this.schedule())) this.schedule();
  }

  /** Tell the presenter how wide the slide is here, so pointer sizes are real screen pixels. */
  private reportMetrics(): void {
    const w = this.sv.base.width;
    if (!this.sv.hasContent || !w || w === this.reportedWidth) return;
    this.reportedWidth = w;
    this.p.send({ t: 'metrics', slideWidthPx: w });
  }

  private wireInput(): void {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'F11') {
        e.preventDefault();
        void this.p.toggleFullscreen();
        return;
      }
      if (LOCAL_KEYS.has(e.key) || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'i')) return;
      e.preventDefault();
      this.p.send({ t: 'key', key: e.key, code: e.code, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey });
    });
    document.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!e.ctrlKey) this.p.send({ t: 'wheel', dy: e.deltaY });
      },
      { passive: false },
    );
    document.addEventListener('dblclick', () => void this.p.toggleFullscreen());
    if ('mediaSession' in navigator) {
      // The audience plays the sound, so media keys may arrive here: the presenter decides.
      const forward = (key: string) => () => this.p.send({ t: 'key', key, code: '', shift: false, ctrl: false, alt: false, meta: false });
      const actions: [MediaSessionAction, string][] = [
        ['play', 'MediaPlayPause'],
        ['pause', 'MediaPlayPause'],
        ['stop', 'MediaStop'],
        ['nexttrack', 'PageDown'],
        ['previoustrack', 'PageUp'],
      ];
      for (const [action, key] of actions) {
        try {
          navigator.mediaSession.setActionHandler(action, forward(key));
        } catch {
          /* action not supported */
        }
      }
    }
    const showCursor = () => {
      this.root.classList.remove('hide-cursor');
      clearTimeout(this.cursorTimer);
      this.cursorTimer = window.setTimeout(() => this.root.classList.add('hide-cursor'), 1800);
    };
    document.addEventListener('pointermove', showCursor);
    showCursor();
  }
}
