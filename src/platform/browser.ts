import { isAudienceMessage, type SyncMessage } from '../core/sync.ts';
import { basename } from '../core/util.ts';
import { VideoLoadError } from '../core/video.ts';
import type { DisplayInfo, FileDialogOptions, FileStat, Platform, WindowFrame } from './platform.ts';

const CHANNEL = 'inkbeam-sync';
const TEXT_PREFIX = 'inkbeam.file:';

type Role = 'presenter' | 'audience';

/** Caption buttons that only track their own state (browser mode, `?frame=1`). */
function emulatedFrame(): WindowFrame {
  let maximized = true;
  const handlers: (() => void)[] = [];
  const notify = () => handlers.forEach((h) => h());
  return {
    minimize: async () => {
      document.documentElement.dataset.minimized = String(Number(document.documentElement.dataset.minimized ?? 0) + 1);
    },
    toggleMaximize: async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      else maximized = !maximized;
      notify();
    },
    state: async () => (document.fullscreenElement ? 'fullscreen' : maximized ? 'maximized' : 'normal'),
    onStateChange: (h) => {
      handlers.push(h);
      window.addEventListener('resize', h);
    },
  };
}

/**
 * Platform implementation for a plain browser (development and automated UI tests).
 * PDFs come from a file picker, drag & drop or a URL (`?open=/path/to.pdf`); annotation
 * files live in localStorage; written PDFs are downloaded.
 */
export class BrowserPlatform implements Platform {
  readonly kind = 'browser' as const;
  private readonly role: Role;
  private readonly picked = new Map<string, File>();
  private readonly channel = new BroadcastChannel(CHANNEL);
  private audienceWin: Window | null = null;
  private closedHandlers: (() => void)[] = [];
  private pollTimer = 0;
  /**
   * Browsers have their own frame; `?frame=1` shows the app's title bar anyway (with caption
   * buttons that only change their own state) for screenshots and UI tests.
   */
  readonly windowFrame: WindowFrame | null;

  constructor(role: Role) {
    this.role = role;
    this.windowFrame = role === 'presenter' && new URLSearchParams(location.search).get('frame') === '1' ? emulatedFrame() : null;
  }

  private register(file: File): string {
    const path = `local:/${file.name}`;
    this.picked.set(path, file);
    return path;
  }

  openFileDialog(opts: FileDialogOptions): Promise<string | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = opts.filters.flatMap((f) => f.extensions.map((e) => '.' + e)).join(',');
      input.addEventListener('change', () => resolve(input.files?.[0] ? this.register(input.files[0]) : null));
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
  }

  async saveFileDialog(opts: FileDialogOptions): Promise<string | null> {
    // Browsers download into their own folder; only the file name matters.
    return basename(opts.defaultPath ?? 'document.pdf');
  }

  async readFile(path: string): Promise<Uint8Array> {
    const file = this.picked.get(path);
    if (file) return new Uint8Array(await file.arrayBuffer());
    const res = await fetch(path);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async writeFile(path: string, data: Uint8Array): Promise<void> {
    const blob = new Blob([data.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = basename(path);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async readTextFile(path: string): Promise<string | null> {
    return localStorage.getItem(TEXT_PREFIX + path);
  }

  async writeTextFile(path: string, text: string): Promise<void> {
    localStorage.setItem(TEXT_PREFIX + path, text);
  }

  async stat(): Promise<FileStat | null> {
    return null;
  }

  async startupFile(): Promise<string | null> {
    return this.role === 'presenter' ? new URLSearchParams(location.search).get('open') : null;
  }

  async revealInFolder(): Promise<void> {}

  async openExternal(target: string): Promise<void> {
    if (/^(https?|mailto):/i.test(target)) window.open(target, '_blank', 'noopener');
  }

  async mediaFile(pdfPath: string, target: string): Promise<{ url: string; path: string }> {
    if (pdfPath.startsWith('local:')) {
      throw new VideoLoadError('missing', `${basename(target)}: videos next to a PDF chosen from disk can only be played in the InkBeam app`);
    }
    const url = new URL(target.replace(/\\/g, '/'), new URL(pdfPath, location.href)).href;
    const res = await fetch(url, { method: 'HEAD' }).catch(() => null);
    // A dev server answers unknown paths with its HTML page.
    if (!res?.ok || (res.headers.get('content-type') ?? '').startsWith('text/html')) {
      throw new VideoLoadError('missing', `${basename(target)} was not found (${url})`);
    }
    return { url, path: url };
  }

  async manualPath(): Promise<string | null> {
    return null;
  }

  setTitle(title: string): void {
    document.title = title;
  }

  setBackgroundColor(): void {
    /* the page background follows the CSS theme */
  }

  async toggleFullscreen(): Promise<void> {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }

  onCloseRequested(): void {
    /* browsers cannot ask asynchronously; the presenter flushes on beforeunload */
  }

  onFileDrop(handler: (paths: string[]) => void): void {
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) handler(files.map((f) => this.register(f)));
    });
  }

  async focusSelf(): Promise<void> {
    window.focus();
  }

  async requestClose(): Promise<void> {
    window.close();
  }

  async listDisplays(): Promise<DisplayInfo[]> {
    return [];
  }

  async openAudience(): Promise<void> {
    if (this.audienceWin && !this.audienceWin.closed) {
      this.audienceWin.focus();
      return;
    }
    const url = new URL(location.href);
    url.search = '?view=audience';
    const w = window.open(url.href, 'inkbeam-audience', 'popup,width=960,height=540');
    if (!w) throw new Error('The browser blocked the audience window (allow pop-ups for this page).');
    this.audienceWin = w;
    clearInterval(this.pollTimer);
    this.pollTimer = window.setInterval(() => {
      if (this.audienceWin?.closed) {
        clearInterval(this.pollTimer);
        this.audienceWin = null;
        for (const h of this.closedHandlers) h();
      }
    }, 800);
  }

  async closeAudience(): Promise<void> {
    clearInterval(this.pollTimer);
    this.channel.postMessage({ t: 'close' } satisfies SyncMessage);
    this.audienceWin?.close();
    this.audienceWin = null;
  }

  isAudienceOpen(): boolean {
    return !!this.audienceWin && !this.audienceWin.closed;
  }

  onAudienceClosed(handler: () => void): void {
    this.closedHandlers.push(handler);
  }

  send(msg: SyncMessage): void {
    this.channel.postMessage(msg);
  }

  onMessage(handler: (msg: SyncMessage) => void): void {
    this.channel.addEventListener('message', (e: MessageEvent<SyncMessage>) => {
      const m = e.data;
      // Presenter and audience share one channel: only take messages meant for this side.
      if (isAudienceMessage(m) === (this.role === 'presenter')) handler(m);
    });
  }
}
