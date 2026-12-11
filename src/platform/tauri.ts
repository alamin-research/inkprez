import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { emitTo, type UnlistenFn } from '@tauri-apps/api/event';
import { WebviewWindow, getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { availableMonitors, currentMonitor, type Monitor } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { PresenterMessage, SyncMessage } from '../core/sync.ts';
import { basename, dirname, joinPath } from '../core/util.ts';
import { VideoLoadError, isAbsolutePath } from '../core/video.ts';
import type { DisplayInfo, FileDialogOptions, FileStat, Platform, WindowFrame } from './platform.ts';

const EVENT = 'inkbeam-sync';
const AUDIENCE = 'audience';
const MAIN = 'main';

type Role = 'presenter' | 'audience';

/** A doc message whose bytes were parked in the backend instead of travelling as JSON. */
type SharedDocMessage = Extract<PresenterMessage, { t: 'doc' }> & { shared?: boolean };

function monitorId(m: Monitor, i: number): string {
  return m.name ?? `monitor-${i}`;
}

function sameMonitor(a: Monitor, b: Monitor | null): boolean {
  return !!b && a.position.x === b.position.x && a.position.y === b.position.y && a.size.width === b.size.width && a.size.height === b.size.height;
}

/** Platform implementation for the Tauri desktop app. */
export class TauriPlatform implements Platform {
  readonly kind = 'tauri' as const;
  private readonly role: Role;
  private readonly win = getCurrentWebviewWindow();
  private audience: WebviewWindow | null = null;
  private audienceUnlisten: UnlistenFn | null = null;
  private closedHandlers: (() => void)[] = [];
  private sendChain: Promise<void> = Promise.resolve();
  private receiveChain: Promise<void> = Promise.resolve();
  /** The presenter window has no native title bar (decorations: false); the UI draws one. */
  readonly windowFrame: WindowFrame | null;

  constructor(role: Role) {
    this.role = role;
    if (role === 'presenter') {
      // A leftover audience window (e.g. after a reload of the presenter) would be out of sync.
      void WebviewWindow.getByLabel(AUDIENCE).then((w) => w?.destroy());
    }
    const win = this.win;
    this.windowFrame =
      role === 'presenter'
        ? {
            minimize: () => win.minimize(),
            toggleMaximize: async () => {
              if (await win.isFullscreen()) await win.setFullscreen(false);
              else await win.toggleMaximize();
            },
            state: async () => ((await win.isFullscreen()) ? 'fullscreen' : (await win.isMaximized()) ? 'maximized' : 'normal'),
            onStateChange: (handler) => void win.onResized(() => handler()),
          }
        : null;
  }

  // ---- files -------------------------------------------------------------------------

  async openFileDialog(opts: FileDialogOptions): Promise<string | null> {
    const r = await open({ title: opts.title, filters: opts.filters, defaultPath: opts.defaultPath, multiple: false, directory: false });
    return typeof r === 'string' ? r : null;
  }

  async saveFileDialog(opts: FileDialogOptions): Promise<string | null> {
    return (await save({ title: opts.title, filters: opts.filters, defaultPath: opts.defaultPath })) ?? null;
  }

  async readFile(path: string): Promise<Uint8Array> {
    const buf = await invoke<ArrayBuffer>('read_file', { path });
    return new Uint8Array(buf);
  }

  async writeFile(path: string, data: Uint8Array): Promise<void> {
    await invoke('write_file', data, { headers: { 'x-path': encodeURIComponent(path) } });
  }

  readTextFile(path: string): Promise<string | null> {
    return invoke<string | null>('read_text_file', { path });
  }

  async writeTextFile(path: string, text: string): Promise<void> {
    await invoke('write_text_file', { path, text });
  }

  stat(path: string): Promise<FileStat | null> {
    return invoke<FileStat | null>('file_stat', { path });
  }

  startupFile(): Promise<string | null> {
    return this.role === 'presenter' ? invoke<string | null>('startup_file') : Promise.resolve(null);
  }

  async revealInFolder(path: string): Promise<void> {
    await invoke('reveal_in_folder', { path });
  }

  async openExternal(target: string): Promise<void> {
    await invoke('open_external', { target });
  }

  async mediaFile(pdfPath: string, target: string): Promise<{ url: string; path: string }> {
    const native = target.replace(/\//g, '\\');
    const dir = dirname(pdfPath);
    // As written in the PDF; then next to the PDF, for talks copied to another computer.
    const candidates = [isAbsolutePath(target) ? native : joinPath(dir, native), joinPath(dir, basename(native))];
    for (const candidate of [...new Set(candidates)]) {
      const path = await invoke<string | null>('allow_media', { path: candidate });
      if (path) return { url: convertFileSrc(path), path };
    }
    throw new VideoLoadError('missing', `${basename(native)} was not found (looked in ${candidates[0]})`);
  }

  manualPath(): Promise<string | null> {
    return invoke<string | null>('manual_path');
  }

  // ---- window ------------------------------------------------------------------------

  setTitle(title: string): void {
    void this.win.setTitle(title);
  }

  setBackgroundColor(color: string): void {
    void this.win.setBackgroundColor(color).catch(() => {});
  }

  async toggleFullscreen(): Promise<void> {
    await this.win.setFullscreen(!(await this.win.isFullscreen()));
  }

  onCloseRequested(handler: () => Promise<boolean>): void {
    void this.win.onCloseRequested(async (event) => {
      if (!(await handler())) event.preventDefault();
    });
  }

  onFileDrop(handler: (paths: string[]) => void): void {
    void this.win.onDragDropEvent((e) => {
      if (e.payload.type === 'drop' && e.payload.paths.length) handler(e.payload.paths);
    });
  }

  async focusSelf(): Promise<void> {
    await this.win.setFocus();
  }

  async requestClose(): Promise<void> {
    await this.win.close();
  }

  // ---- displays & audience window -------------------------------------------------------

  async listDisplays(): Promise<DisplayInfo[]> {
    const [monitors, cur] = await Promise.all([availableMonitors(), currentMonitor()]);
    return monitors.map((m, i) => {
      const num = /(\d+)\s*$/.exec(m.name ?? '')?.[1] ?? String(i + 1);
      return {
        id: monitorId(m, i),
        label: `Display ${num} (${m.size.width}×${m.size.height})`,
        x: m.position.x,
        y: m.position.y,
        width: m.size.width,
        height: m.size.height,
        scale: m.scaleFactor,
        primary: m.position.x === 0 && m.position.y === 0,
        current: sameMonitor(m, cur),
      };
    });
  }

  async openAudience(display: DisplayInfo | null): Promise<void> {
    let w = this.audience ?? (await WebviewWindow.getByLabel(AUDIENCE));
    if (!w) {
      w = new WebviewWindow(AUDIENCE, {
        url: 'index.html?view=audience',
        title: 'InkBeam — Audience',
        width: 960,
        height: 540,
        visible: false,
        focus: false,
        backgroundColor: '#000000',
        dragDropEnabled: false,
      });
      await new Promise<void>((resolve, reject) => {
        void w!.once('tauri://created', () => resolve());
        void w!.once('tauri://error', (e) => reject(new Error(String(e.payload))));
      });
      this.audienceUnlisten?.();
      this.audienceUnlisten = await w.once('tauri://destroyed', () => {
        this.audience = null;
        this.audienceUnlisten = null;
        for (const h of this.closedHandlers) h();
      });
    }
    this.audience = w;
    if (await w.isFullscreen()) await w.setFullscreen(false);
    if (display) {
      // Move onto the target display first; full screen then fills that display.
      await w.setPosition(new PhysicalPosition(display.x + 40, display.y + 40));
      await w.show();
      await w.setFullscreen(true);
    } else {
      await w.show();
    }
    await this.win.setFocus();
  }

  async closeAudience(): Promise<void> {
    const w = this.audience ?? (await WebviewWindow.getByLabel(AUDIENCE));
    this.audience = null;
    if (w) await w.destroy();
  }

  isAudienceOpen(): boolean {
    return this.audience !== null;
  }

  onAudienceClosed(handler: () => void): void {
    this.closedHandlers.push(handler);
  }

  // ---- messaging -----------------------------------------------------------------------

  send(msg: SyncMessage): void {
    const target = this.role === 'presenter' ? AUDIENCE : MAIN;
    this.sendChain = this.sendChain
      .then(async () => {
        if (msg.t === 'doc' && msg.bytes) {
          // Large binary payloads go through the backend as raw bytes, not JSON.
          await invoke('put_shared_doc', msg.bytes, { headers: { 'x-version': String(msg.version) } });
          const lite: SharedDocMessage = { ...msg, bytes: undefined, shared: true };
          await emitTo(target, EVENT, lite);
        } else {
          await emitTo(target, EVENT, msg);
        }
      })
      .catch((e) => console.warn('send failed', e));
  }

  onMessage(handler: (msg: SyncMessage) => void): void {
    void this.win.listen<SyncMessage>(EVENT, (e) => {
      const msg = e.payload;
      // Deliver in order; a shared document is fetched before it is handed over.
      this.receiveChain = this.receiveChain
        .then(async () => {
          if (msg.t === 'doc' && (msg as SharedDocMessage).shared) {
            try {
              const buf = await invoke<ArrayBuffer>('get_shared_doc', { version: msg.version });
              handler({ ...msg, bytes: new Uint8Array(buf) });
            } catch {
              /* superseded by a newer document */
            }
          } else {
            handler(msg);
          }
        })
        .catch((e) => console.warn('message handler failed', e));
    });
  }
}
