import type { AudienceMessage, PresenterMessage } from '../core/sync.ts';
import type { Rect } from '../core/types.ts';
import { NO_MEDIA, type PageMedia, type VideoLink, type VideoOp, type VideoSpec } from '../core/video.ts';
import { resolveVideoUrl, type MediaIndex } from '../pdf/media.ts';
import type { Platform } from '../platform/platform.ts';
import { toast } from '../ui/dialogs.ts';
import type { SlideView } from '../ui/slide-view.ts';
import { VideoLayer, type VideoCommand, type VideoFailure } from '../ui/video-layer.ts';

export interface VideoHost {
  readonly platform: Platform;
  /** The presenter's current-slide view. */
  readonly view: SlideView;
  pdfPath(): string | null;
  media(): MediaIndex | null;
  /** PDF page of the current slide (null on a whiteboard or without a document). */
  currentPage(): number | null;
  /** The audience window is open. */
  presenting(): boolean;
  /** The audience shows the slide: presenting, not frozen, no black or white screen. */
  audienceLive(): boolean;
  /** To the audience window (dropped while it is frozen). */
  sendAudience(msg: PresenterMessage): void;
  /** Send the audience view again (the slide's videos are known now). */
  syncAudience(): void;
  /** Menus and status should be refreshed. */
  changed(): void;
}

const HEARTBEAT_MS = 2000;

function inside(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/**
 * Videos on the presenter's current slide. The presenter's <video> elements lead: whatever
 * starts, pauses or moves them (control bar, clicks, keys, media keys) is sent to the
 * audience window, which plays the sound while presenting.
 */
export class PresenterVideos {
  readonly layer: VideoLayer;
  private readonly host: VideoHost;
  private specs: VideoSpec[] = [];
  private links: VideoLink[] = [];
  /** Page whose videos are shown; null when none are. */
  private page: number | null = null;
  private source: MediaIndex | null = null;
  private loadToken = 0;
  private heartbeat = 0;
  private queued = false;
  private lastUsed: string | null = null;
  private readonly reported = new Set<string>();

  constructor(host: VideoHost) {
    this.host = host;
    this.layer = new VideoLayer(host.view, {
      controls: true,
      resolve: (spec) => resolveVideoUrl(host.platform, host.pdfPath(), host.media(), spec),
      onChange: () => this.queueBroadcast(),
      onError: (spec, failure) => this.report(spec, failure),
      onCommand: (id, op, value) => this.command(id, op, value),
    });
    if ('mediaSession' in navigator) {
      // Media keys reach the window whose video makes sound; route them through the controller.
      const session = navigator.mediaSession;
      const handlers: [MediaSessionAction, () => void][] = [
        ['play', () => this.togglePlayback()],
        ['pause', () => this.togglePlayback()],
        ['stop', () => this.stopAll()],
      ];
      for (const [action, fn] of handlers) {
        try {
          session.setActionHandler(action, fn);
        } catch {
          /* action not supported */
        }
      }
    }
  }

  get hasVideos(): boolean {
    return this.specs.length > 0;
  }

  get anyPlaying(): boolean {
    return this.layer.anyPlaying();
  }

  /** Videos of the slide the audience should show (empty until they are known). */
  audienceSpecs(): VideoSpec[] {
    return this.page !== null && this.page === this.host.currentPage() ? this.specs : [];
  }

  /** Show the videos of the current slide (call after every slide or document change). */
  update(): void {
    const media = this.host.media();
    if (media !== this.source) {
      this.source = media;
      this.layer.clear();
      this.reported.clear();
      this.page = null;
    }
    const page = this.host.currentPage();
    if (page === null || !media) {
      if (this.page !== null || this.specs.length) this.apply(null, NO_MEDIA);
      return;
    }
    if (page === this.page) return;
    const known = media.peek(page);
    if (known) {
      this.apply(page, known);
      return;
    }
    this.apply(null, NO_MEDIA);
    const token = this.loadToken;
    void media.forPage(page).then((m) => {
      if (token !== this.loadToken || this.host.media() !== media || this.host.currentPage() !== page) return;
      this.apply(page, m);
      this.host.syncAudience();
    });
  }

  /** Read the videos of slides that may come next, so they are ready when shown. */
  prefetch(pages: number[]): void {
    const media = this.host.media();
    if (media) for (const p of pages) void media.forPage(p);
  }

  private apply(page: number | null, m: PageMedia): void {
    this.loadToken++;
    const before = new Set(this.layer.ids());
    this.page = page;
    this.specs = m.videos;
    this.links = m.links;
    this.layer.setVideos(m.videos);
    if (this.host.audienceLive()) {
      for (const s of m.videos) if (s.autoplay && !before.has(s.id)) this.layer.play(s.id, true);
    }
    this.queueBroadcast();
    this.host.changed();
  }

  // ---- commands ---------------------------------------------------------------------------

  command(id: string, op: VideoCommand, value?: number): void {
    if (!this.layer.has(id)) return;
    this.lastUsed = id;
    const failure = this.layer.failure(id);
    if (failure) {
      const spec = this.specs.find((s) => s.id === id);
      if (spec && (op === 'toggle' || op === 'play' || op === 'resume' || op === 'full')) this.report(spec, failure, true);
      return;
    }
    switch (op) {
      case 'toggle':
        this.layer.toggle(id);
        break;
      case 'play':
        this.layer.play(id, true);
        break;
      case 'resume':
        this.layer.play(id, false);
        break;
      case 'pause':
        this.layer.pause(id);
        break;
      case 'stop':
        this.layer.stop(id);
        break;
      case 'seek':
        this.layer.seek(id, value ?? 0);
        break;
      case 'rate':
        this.layer.setRate(id, value ?? 1);
        break;
      case 'volume':
        this.layer.setVolume(id, value ?? 1);
        break;
      case 'mute':
        this.layer.toggleMute(id);
        break;
      case 'full':
        this.layer.toggleFull(id);
        break;
    }
  }

  /** Alt+P: pause what plays, otherwise play the video used last (or the first one). */
  togglePlayback(): boolean {
    if (!this.specs.length) return false;
    const playing = this.layer.playingIds();
    if (playing.length) {
      for (const id of playing) this.layer.pause(id);
      return true;
    }
    const id = this.lastUsed && this.layer.has(this.lastUsed) ? this.lastUsed : this.specs[0].id;
    this.command(id, 'toggle');
    return true;
  }

  /** Alt+Q: all videos of the slide back to their poster. */
  stopAll(): boolean {
    if (!this.specs.length) return false;
    for (const s of this.specs) this.layer.stop(s.id);
    return true;
  }

  /** Esc: a video filling the slide goes back to its place. */
  exitFull(): boolean {
    return this.layer.exitFull();
  }

  pauseAll(): void {
    for (const id of this.layer.playingIds()) this.layer.pause(id);
  }

  /** Video buttons and videos under a point (page units): what a click there does. */
  hit(x: number, y: number): { rect: Rect; id: string; op: VideoOp } | null {
    for (const l of this.links) if (inside(x, y, l.rect)) return { rect: l.rect, id: l.videoId, op: l.op };
    for (const s of this.specs) {
      const r = this.layer.displayRect(s.id);
      if (r && r.w >= 1 && r.h >= 1 && inside(x, y, r)) return { rect: r, id: s.id, op: 'toggle' };
    }
    // Outside an open pop-up player: close it.
    const region = this.host.view.region;
    const open = this.specs.find((s) => s.popup && this.layer.isShown(s.id));
    if (open && region && inside(x, y, region)) return { rect: region, id: open.id, op: 'stop' };
    return null;
  }

  // ---- presentation ---------------------------------------------------------------------

  presentationStarted(): void {
    this.layer.setMuted(true);
    if (this.host.audienceLive()) for (const s of this.specs) if (s.autoplay && !this.layer.isShown(s.id)) this.layer.play(s.id, true);
    this.queueBroadcast();
  }

  presentationEnded(): void {
    for (const s of this.specs) this.layer.stop(s.id);
    this.layer.setMuted(false);
    this.stopHeartbeat();
  }

  /** The audience window (re)connected or was unfrozen: send the current playback. */
  resync(): void {
    this.broadcast();
  }

  /** Before freezing the audience: its videos stop where they are. */
  freezeAudience(): void {
    this.host.sendAudience({ t: 'video', states: this.layer.states().map((s) => ({ ...s, playing: false })) });
  }

  // ---- sync -----------------------------------------------------------------------------

  private queueBroadcast(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.broadcast();
    });
  }

  private broadcast(): void {
    this.layer.setMuted(this.host.presenting());
    if (this.host.presenting()) this.host.sendAudience({ t: 'video', states: this.layer.states() });
    if (this.layer.anyPlaying() && this.host.presenting()) {
      this.heartbeat ||= window.setInterval(() => this.broadcast(), HEARTBEAT_MS);
    } else {
      this.stopHeartbeat();
    }
    this.host.changed();
  }

  private stopHeartbeat(): void {
    clearInterval(this.heartbeat);
    this.heartbeat = 0;
  }

  // ---- errors ---------------------------------------------------------------------------

  /** The audience window could not play a video (with sound). */
  audienceEvent(m: Extract<AudienceMessage, { t: 'videoEvent' }>): void {
    const key = `audience:${m.kind}:${m.id}`;
    if (this.reported.has(key)) return;
    this.reported.add(key);
    if (m.kind === 'blocked') {
      toast(`The audience window was not allowed to play sound, so ${m.name} plays muted there. Click once into the audience window, then start the video again.`, {
        kind: 'error',
        timeout: 12000,
      });
    } else if (!this.reported.has(m.id)) {
      toast(`The audience window could not play ${m.name}: ${m.message}`, { kind: 'error', timeout: 10000 });
    }
  }

  private report(spec: VideoSpec, failure: VideoFailure, again = false): void {
    if (this.reported.has(spec.id) && !again) return;
    this.reported.add(spec.id);
    const p = this.host.platform;
    const pdfPath = this.host.pdfPath();
    if (failure.kind === 'missing') {
      toast(`Video not found: ${failure.message}.`, { kind: 'error', timeout: 10000 });
    } else if (failure.kind === 'format') {
      const canOpen = p.kind === 'tauri' && spec.source.kind === 'file' && pdfPath;
      const target = spec.source.kind === 'file' ? spec.source.target : '';
      toast(`${spec.name} cannot be played in inkPrez: its video format is not supported. MP4 (H.264) and WebM videos play on the slide.`, {
        kind: 'error',
        timeout: 12000,
        actions: canOpen
          ? [{ label: 'Open in video player', run: () => void p.mediaFile(pdfPath, target).then((f) => p.openExternal(f.path)).catch((e: unknown) => toast(String(e), { kind: 'error' })) }]
          : [],
      });
    } else {
      toast(`${spec.name} could not be played: ${failure.message}`, { kind: 'error', timeout: 10000 });
    }
  }
}
