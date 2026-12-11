import type { Rect } from '../core/types.ts';
import { clamp, formatDuration } from '../core/util.ts';
import { VIDEO_RATES, VideoLoadError, expectedTime, popupRect, type VideoFailureKind, type VideoOp, type VideoSpec, type VideoState } from '../core/video.ts';
import { h } from './dom.ts';
import { icons } from './icons.ts';
import type { MediaFrame, SlideView } from './slide-view.ts';

export interface VideoFailure {
  kind: VideoFailureKind;
  message: string;
}

/** What a control bar asks for: a playback op, or a new position, speed or volume (`value`), mute or full slide. */
export type VideoCommand = VideoOp | 'seek' | 'rate' | 'volume' | 'mute' | 'full';

export interface VideoLayerHost {
  /** Presenter: show the control bar (play/pause, seek, speed, sound, full slide, stop) on each video. */
  controls: boolean;
  /** URL the video element loads (rejects with a VideoLoadError or a message). */
  resolve(spec: VideoSpec): Promise<string>;
  /** Playback changed (play, pause, seek, end), whatever caused it. */
  onChange?(): void;
  /** The video cannot be loaded or played. */
  onError?(spec: VideoSpec, failure: VideoFailure): void;
  /** play() was refused with sound (autoplay policy): the video plays muted instead. */
  onBlocked?(spec: VideoSpec): void;
  /** A control of the bar was used (presenter). */
  onCommand?(id: string, op: VideoCommand, value?: number): void;
}

/** Leeway (s) before a following video is moved to the leader's position. */
const DRIFT_PLAYING = 0.3;
const DRIFT_PAUSED = 0.04;

class Entry {
  spec: VideoSpec;
  readonly box: HTMLDivElement;
  readonly el: HTMLVideoElement;
  readonly bar: HTMLDivElement | null;
  readonly playBtn: HTMLButtonElement | null;
  readonly seek: HTMLInputElement | null;
  readonly time: HTMLSpanElement | null;
  readonly rateSel: HTMLSelectElement | null;
  readonly muteBtn: HTMLButtonElement | null;
  readonly volume: HTMLInputElement | null;
  readonly fullBtn: HTMLButtonElement | null;
  shown = false;
  rate = 1;
  /** 0 to 1. */
  level = 1;
  /** Sound off by choice (starts as the PDF's mute option). */
  userMuted: boolean;
  /** Enlarged to fill the slide. */
  full = false;
  /** Sound was refused (autoplay policy): stays muted until the next start. */
  blocked = false;
  /** Reached its end (not looping): the next play starts over. */
  finished = false;
  failure: VideoFailure | null = null;
  seeking = false;
  /** URL being played; until it is known, play and seek requests wait (setting src cancels them). */
  src: string | null = null;
  pendingPlay = false;
  pendingTime: number | null = null;

  constructor(spec: VideoSpec, controls: boolean) {
    this.spec = spec;
    this.userMuted = spec.mute;
    this.el = h('video', { class: 'video-el', preload: 'auto', playsInline: true, disablePictureInPicture: true, disableRemotePlayback: true });
    this.el.controls = false;
    this.box = h('div', { class: 'video-box', hidden: true }, this.el);
    if (controls) {
      const keep = (e: Event) => e.preventDefault(); // buttons must not take the keyboard focus
      this.playBtn = h('button', { class: 'vb-btn vb-play', tabindex: '-1', onpointerdown: keep });
      this.time = h('span', { class: 'vb-time' });
      this.seek = h('input', { class: 'vb-seek', type: 'range', min: '0', max: '1000', step: '1', value: '0', tabindex: '-1' });
      this.rateSel = h(
        'select',
        { class: 'vb-rate', tabindex: '-1', title: 'Playback speed' },
        ...VIDEO_RATES.map((r) => h('option', { value: String(r) }, `${r}×`)),
      );
      this.muteBtn = h('button', { class: 'vb-btn vb-mute', tabindex: '-1', onpointerdown: keep });
      this.volume = h('input', { class: 'vb-volume', type: 'range', min: '0', max: '100', step: '1', value: '100', tabindex: '-1', title: 'Volume' });
      this.fullBtn = h('button', { class: 'vb-btn vb-full', tabindex: '-1', onpointerdown: keep });
      const stop = h('button', { class: 'vb-btn vb-stop', tabindex: '-1', title: 'Stop (Alt+Q)', html: icons.stop, onpointerdown: keep });
      this.bar = h('div', { class: 'video-bar' }, this.playBtn, this.time, this.seek, this.rateSel, this.muteBtn, this.volume, this.fullBtn, stop);
    } else {
      this.bar = this.playBtn = this.seek = this.time = this.rateSel = this.muteBtn = this.volume = this.fullBtn = null;
    }
  }

  get playing(): boolean {
    return this.pendingPlay || (!this.el.paused && !this.el.ended);
  }
}

/**
 * The <video> elements of the slide shown in a SlideView: placed over their poster in the
 * PDF, hidden until started, with annotations drawn on top (SlideView.mediaInk). The presenter
 * drives playback (and gets small control bars); the audience window follows its states.
 */
export class VideoLayer {
  private readonly view: SlideView;
  private readonly host: VideoLayerHost;
  private readonly entries = new Map<string, Entry>();
  private readonly backdrop: HTMLDivElement;
  private muted = false;
  /** Audience: black or white screen; nothing plays. */
  private covered = false;
  /** Last playback received from the presenter (audience). */
  private followed: VideoState[] = [];

  constructor(view: SlideView, host: VideoLayerHost) {
    this.view = view;
    this.host = host;
    this.backdrop = h('div', { class: 'video-backdrop', hidden: true });
    view.media.append(this.backdrop);
    view.addLayoutListener(() => this.layout());
    view.mediaHooks = { frames: () => this.frames(), playing: () => this.anyPlaying() };
  }

  ids(): string[] {
    return [...this.entries.keys()];
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  isShown(id: string): boolean {
    return !!this.entries.get(id)?.shown;
  }

  anyPlaying(): boolean {
    for (const e of this.entries.values()) if (e.playing) return true;
    return false;
  }

  playingIds(): string[] {
    return [...this.entries.values()].filter((e) => e.playing).map((e) => e.spec.id);
  }

  failure(id: string): VideoFailure | null {
    return this.entries.get(id)?.failure ?? null;
  }

  /** Show these videos; videos with the same id keep playing (next overlay of a frame). */
  setVideos(specs: VideoSpec[]): void {
    const keep = new Set(specs.map((s) => s.id));
    for (const [id, e] of this.entries) if (!keep.has(id)) this.remove(e);
    for (const s of specs) {
      const e = this.entries.get(s.id);
      if (e) e.spec = s;
      else this.create(s);
    }
    this.layout();
    if (this.followed.length) this.applyStates(this.followed);
  }

  clear(): void {
    this.followed = [];
    this.setVideos([]);
  }

  // ---- playback (presenter) ------------------------------------------------------------

  play(id: string, restart = false): void {
    const e = this.entries.get(id);
    if (!e || e.failure) return;
    if (restart || e.finished || !e.shown || e.el.currentTime < e.spec.start) this.moveTo(e, e.spec.start);
    e.finished = false;
    this.setShown(e, true);
    this.playElement(e);
  }

  pause(id: string): void {
    const e = this.entries.get(id);
    if (e) this.pauseEntry(e);
  }

  toggle(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    if (e.playing) this.pauseEntry(e);
    else this.play(id);
  }

  private pauseEntry(e: Entry): void {
    if (e.pendingPlay) {
      e.pendingPlay = false;
      this.updateBar(e);
      this.host.onChange?.();
    }
    if (!e.el.paused) e.el.pause();
  }

  /** Back to the poster. */
  stop(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    e.pendingPlay = false;
    e.el.pause();
    e.finished = false;
    e.full = false;
    this.moveTo(e, e.spec.start);
    this.setShown(e, false);
    this.updateBar(e);
    this.host.onChange?.();
  }

  seek(id: string, time: number): void {
    const e = this.entries.get(id);
    if (!e) return;
    const end = e.spec.end ?? (Number.isFinite(e.el.duration) ? e.el.duration : time);
    this.moveTo(e, clamp(time, e.spec.start, end));
    e.finished = false;
    this.setShown(e, true);
  }

  setRate(id: string, rate: number): void {
    const e = this.entries.get(id);
    if (!e || !(rate > 0)) return;
    this.applyRate(e, rate);
    this.changed(e);
  }

  /** Volume 0 to 1; raising it turns the sound back on. */
  setVolume(id: string, level: number): void {
    const e = this.entries.get(id);
    if (!e) return;
    e.level = clamp(level, 0, 1);
    e.el.volume = e.level;
    if (e.level > 0) e.userMuted = false;
    this.applyMute(e);
    this.changed(e);
  }

  toggleMute(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    e.userMuted = !e.userMuted;
    if (!e.userMuted && e.level === 0) {
      e.level = 1;
      e.el.volume = 1;
    }
    this.applyMute(e);
    this.changed(e);
  }

  /** Enlarge the video to fill the slide, or back to its place. */
  toggleFull(id: string): void {
    const e = this.entries.get(id);
    if (e) this.setFull(e, !e.full);
  }

  /** Esc: videos filling the slide go back to their place; false if there were none. */
  exitFull(): boolean {
    let any = false;
    for (const e of this.entries.values()) {
      if (!e.full) continue;
      any = true;
      this.setFull(e, false);
    }
    return any;
  }

  private setFull(e: Entry, full: boolean): void {
    if (e.full === full) return;
    e.full = full;
    if (full) this.setShown(e, true);
    this.layout();
    this.changed(e);
  }

  /** Presenter: silent while the audience window plays the sound. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const e of this.entries.values()) this.applyMute(e);
  }

  states(): VideoState[] {
    const at = Date.now();
    return [...this.entries.values()].map((e) => ({
      id: e.spec.id,
      shown: e.shown,
      playing: e.playing,
      time: e.el.currentTime,
      at,
      rate: e.rate,
      volume: e.level,
      muted: e.userMuted,
      full: e.full,
    }));
  }

  // ---- following (audience) -----------------------------------------------------------

  /** Follow the presenter's videos. */
  applyStates(states: VideoState[]): void {
    this.followed = states;
    const byId = new Map(states.map((s) => [s.id, s]));
    let relayout = false;
    for (const e of this.entries.values()) {
      const s = byId.get(e.spec.id);
      if (!s) {
        if (!e.el.paused) e.el.pause();
        if (e.full) relayout = true;
        e.full = false;
        this.setShown(e, false);
        continue;
      }
      if (e.full !== !!s.full) {
        e.full = !!s.full;
        relayout = true;
      }
      this.applyRate(e, s.rate ?? 1);
      e.level = clamp(s.volume ?? 1, 0, 1);
      e.el.volume = e.level;
      e.userMuted = s.muted ?? e.spec.mute;
      this.applyMute(e);
      this.setShown(e, s.shown);
      const duration = Number.isFinite(e.el.duration) ? e.el.duration : Infinity;
      const target = clamp(expectedTime(s), 0, duration);
      const playing = s.playing && !this.covered;
      if (Math.abs(e.el.currentTime - target) > (playing ? DRIFT_PLAYING : DRIFT_PAUSED)) this.moveTo(e, target);
      if (playing && e.el.paused && !e.failure) this.playElement(e);
      else if (!playing) this.pauseEntry(e);
    }
    if (relayout) this.layout();
  }

  /** Audience: black or white screen hides the slide, so its videos pause. */
  setCovered(covered: boolean): void {
    if (covered === this.covered) return;
    this.covered = covered;
    if (covered) for (const e of this.entries.values()) this.pauseEntry(e);
    else this.applyStates(this.followed);
  }

  // ---- geometry -------------------------------------------------------------------------

  /** Where a video is drawn (page units): a pop-up player covers most of the slide. */
  displayRect(id: string): Rect | null {
    const e = this.entries.get(id);
    if (!e) return null;
    const region = this.view.region;
    if (!e.shown || !region) return e.spec.rect;
    if (e.full) return region;
    return e.spec.popup ? popupRect(region) : e.spec.rect;
  }

  /** Visible video frames, for the magnifier and blur pointers. */
  private frames(): MediaFrame[] {
    const out: MediaFrame[] = [];
    for (const e of this.entries.values()) {
      if (!e.shown || e.spec.audio || e.el.readyState < 2) continue;
      out.push({ el: e.el, rect: this.displayRect(e.spec.id)!, backdrop: e.spec.popup || e.full });
    }
    return out;
  }

  private layout(): void {
    const region = this.view.region;
    let popup = false;
    for (const e of this.entries.values()) {
      const r = this.displayRect(e.spec.id);
      if (!r || !region) continue;
      const css = this.view.pageRectToCss(r);
      Object.assign(e.box.style, { left: `${css.left}px`, top: `${css.top}px`, width: `${css.width}px`, height: `${css.height}px` });
      if ((e.spec.popup || e.full) && e.shown) popup = true;
      e.box.classList.toggle('full', e.full && e.shown);
      if (e.bar) this.placeBar(e, r);
    }
    this.backdrop.hidden = !popup;
    this.view.setMediaRects(this.inkRects());
  }

  private placeBar(e: Entry, r: Rect): void {
    const bar = e.bar!;
    // A pop-up video only gets its bar while it is open (the PDF just has a small link).
    bar.hidden = e.spec.popup && !e.shown;
    const css = this.view.pageRectToCss(r);
    const width = Math.max(css.width, 340);
    const left = Math.max(0, css.left + (css.width - width) / 2);
    const top = e.spec.audio ? css.top : css.top + css.height - 30;
    Object.assign(bar.style, { left: `${left}px`, top: `${Math.max(0, top)}px`, width: `${width}px` });
  }

  /** Areas where videos cover the slide, so the ink is drawn again on top of them. */
  private inkRects(): Rect[] {
    const out: Rect[] = [];
    for (const e of this.entries.values()) {
      if (!e.shown || e.spec.audio) continue;
      if ((e.spec.popup || e.full) && this.view.region) return [this.view.region];
      out.push(this.displayRect(e.spec.id)!);
    }
    return out;
  }

  // ---- entries ----------------------------------------------------------------------------

  private create(spec: VideoSpec): void {
    const e = new Entry(spec, this.host.controls);
    this.entries.set(spec.id, e);
    e.box.classList.toggle('popup', spec.popup);
    this.applyMute(e);
    e.el.loop = spec.loop && spec.start === 0 && spec.end === null;
    this.view.media.append(e.box);
    if (e.bar) {
      this.view.mediaUi.append(e.bar);
      const button = (el: HTMLButtonElement, op: VideoOp) =>
        el.addEventListener('click', () => {
          el.blur();
          this.host.onCommand?.(spec.id, op);
        });
      button(e.playBtn!, 'toggle');
      button(e.bar.querySelector<HTMLButtonElement>('.vb-stop')!, 'stop');
      const command = (el: HTMLButtonElement, op: 'mute' | 'full') =>
        el.addEventListener('click', () => {
          el.blur();
          this.host.onCommand?.(spec.id, op);
        });
      command(e.muteBtn!, 'mute');
      command(e.fullBtn!, 'full');
      const rate = e.rateSel!;
      rate.addEventListener('change', () => {
        this.host.onCommand?.(spec.id, 'rate', Number(rate.value));
        rate.blur(); // the keys go back to the slides
      });
      const volume = e.volume!;
      volume.addEventListener('input', () => this.host.onCommand?.(spec.id, 'volume', Number(volume.value) / 100));
      volume.addEventListener('change', () => volume.blur());
      const seek = e.seek!;
      seek.addEventListener('input', () => {
        e.seeking = true;
        const t = this.seekRange(e);
        this.host.onCommand?.(spec.id, 'seek', t.from + (Number(seek.value) / 1000) * (t.to - t.from));
      });
      seek.addEventListener('change', () => {
        e.seeking = false;
        seek.blur();
      });
      this.updateBar(e);
    }
    const el = e.el;
    const changed = () => {
      this.updateBar(e);
      this.host.onChange?.();
    };
    el.addEventListener('loadedmetadata', () => {
      if (el.currentTime < e.spec.start) this.moveTo(e, e.spec.start);
      this.updateBar(e);
    });
    el.addEventListener('loadeddata', () => this.view.setMediaRects(this.inkRects()));
    el.addEventListener('play', changed);
    el.addEventListener('pause', changed);
    el.addEventListener('seeked', changed);
    el.addEventListener('ratechange', changed);
    el.addEventListener('timeupdate', () => {
      this.checkEnd(e);
      this.updateBar(e);
    });
    el.addEventListener('ended', () => {
      if (e.spec.loop) {
        this.moveTo(e, e.spec.start);
        this.playElement(e);
        return;
      }
      this.finish(e);
      changed();
    });
    el.addEventListener('error', () => {
      const code = el.error?.code ?? 0;
      const format = code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED || code === MediaError.MEDIA_ERR_DECODE;
      this.fail(e, { kind: format ? 'format' : 'other', message: el.error?.message || (format ? 'unsupported format' : 'playback error') });
    });
    this.host.resolve(spec).then(
      (url) => {
        if (this.entries.get(spec.id) !== e) return;
        e.src = url;
        el.src = url;
        if (e.pendingTime !== null) this.moveTo(e, e.pendingTime);
        e.pendingTime = null;
        if (e.pendingPlay) {
          e.pendingPlay = false;
          this.playElement(e);
        }
      },
      (err: unknown) => {
        if (this.entries.get(spec.id) !== e) return;
        const kind = err instanceof VideoLoadError ? err.kind : 'other';
        this.fail(e, { kind, message: err instanceof Error ? err.message : String(err) });
      },
    );
  }

  private remove(e: Entry): void {
    this.entries.delete(e.spec.id);
    e.el.pause();
    e.el.removeAttribute('src');
    e.el.load(); // release the decoder and the file
    e.box.remove();
    e.bar?.remove();
  }

  private fail(e: Entry, failure: VideoFailure): void {
    if (e.failure) return;
    e.failure = failure;
    e.pendingPlay = false;
    this.setShown(e, false);
    e.bar?.classList.add('failed');
    if (e.time) e.time.textContent = failure.kind === 'missing' ? 'file not found' : failure.kind === 'format' ? 'format not supported' : 'cannot play';
    this.host.onError?.(e.spec, failure);
  }

  private setShown(e: Entry, shown: boolean): void {
    if (e.shown === shown) return;
    e.shown = shown;
    e.box.hidden = !shown || e.spec.audio;
    this.layout();
  }

  private finish(e: Entry): void {
    e.finished = true;
    const wasFull = e.full;
    e.full = false;
    if (e.spec.popup) this.setShown(e, false);
    else if (wasFull) this.layout();
  }

  private applyRate(e: Entry, rate: number): void {
    e.rate = rate;
    // Loading a file resets playbackRate to defaultPlaybackRate, so set both.
    e.el.defaultPlaybackRate = rate;
    e.el.playbackRate = rate;
  }

  private applyMute(e: Entry): void {
    e.el.muted = this.muted || e.userMuted || e.blocked;
  }

  private changed(e: Entry): void {
    this.updateBar(e);
    this.host.onChange?.();
  }

  private moveTo(e: Entry, t: number): void {
    if (!e.src) {
      e.pendingTime = t;
      return;
    }
    try {
      e.el.currentTime = t;
    } catch {
      /* not seekable yet */
    }
  }

  private playElement(e: Entry): void {
    e.blocked = false;
    this.applyMute(e);
    if (!e.src) {
      e.pendingPlay = true; // starts as soon as the file is found
      this.updateBar(e);
      return;
    }
    e.el.play().catch((err: unknown) => {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' && !e.el.muted) {
        e.blocked = true;
        this.applyMute(e);
        this.host.onBlocked?.(e.spec);
        void e.el.play().catch(() => {});
      }
      // AbortError: pause() or a new source interrupted play(); nothing to do.
    });
  }

  /** Part of the file the seek bar spans. */
  private seekRange(e: Entry): { from: number; to: number } {
    const d = Number.isFinite(e.el.duration) ? e.el.duration : 0;
    const to = e.spec.end !== null ? Math.min(e.spec.end, d || e.spec.end) : d;
    return { from: e.spec.start, to: Math.max(to, e.spec.start) };
  }

  private checkEnd(e: Entry): void {
    const end = e.spec.end;
    if (end === null || e.el.paused || e.el.currentTime < end - 0.05) return;
    if (e.spec.loop) {
      this.moveTo(e, e.spec.start);
    } else {
      e.el.pause();
      this.finish(e);
    }
  }

  private updateBar(e: Entry): void {
    if (!e.bar || e.failure) return;
    const playing = e.playing;
    e.playBtn!.innerHTML = playing ? icons.pause : icons.play;
    e.playBtn!.title = playing ? 'Pause (Alt+P)' : 'Play (Alt+P)';
    const r = this.seekRange(e);
    const span = r.to - r.from;
    const pos = clamp(e.el.currentTime - r.from, 0, span || 0);
    e.time!.textContent = span > 0 ? `${formatDuration(pos * 1000)} / ${formatDuration(span * 1000)}` : formatDuration(pos * 1000);
    if (!e.seeking) e.seek!.value = String(span > 0 ? Math.round((pos / span) * 1000) : 0);
    if (document.activeElement !== e.rateSel) e.rateSel!.value = String(e.rate);
    const silent = e.userMuted || e.level === 0;
    e.muteBtn!.innerHTML = silent ? icons.muted : icons.volume;
    e.muteBtn!.title = silent ? 'Sound on' : 'Mute';
    if (document.activeElement !== e.volume) e.volume!.value = String(Math.round((e.userMuted ? 0 : e.level) * 100));
    e.fullBtn!.innerHTML = e.full ? icons.shrink : icons.expand;
    e.fullBtn!.title = e.full ? 'Back to its place on the slide (Esc)' : 'Fill the slide (full screen on the projector)';
    e.bar.classList.toggle('playing', playing);
  }
}
