import type { SyncMessage } from '../core/sync.ts';

export interface DisplayInfo {
  id: string;
  label: string;
  x: number; // physical pixels
  y: number;
  width: number;
  height: number;
  scale: number;
  primary: boolean;
  /** The display the presenter window is on. */
  current: boolean;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface FileDialogOptions {
  title: string;
  filters: FileFilter[];
  defaultPath?: string;
}

export interface FileStat {
  modified: number;
  size: number;
}

export type WindowState = 'normal' | 'maximized' | 'fullscreen';

/** Caption-button operations for a window without a native title bar. */
export interface WindowFrame {
  minimize(): Promise<void>;
  /** Maximize or restore; leaves full screen first when the window is in full screen. */
  toggleMaximize(): Promise<void>;
  state(): Promise<WindowState>;
  /** Called after the window was resized, maximized, restored or put in full screen. */
  onStateChange(handler: () => void): void;
}

/** Everything the UI needs from the host (Tauri app or plain browser). */
export interface Platform {
  readonly kind: 'tauri' | 'browser';
  /** Set when the app draws its own title bar (no native frame); null otherwise. */
  readonly windowFrame: WindowFrame | null;

  openFileDialog(opts: FileDialogOptions): Promise<string | null>;
  saveFileDialog(opts: FileDialogOptions): Promise<string | null>;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  /** Returns null when the file does not exist. */
  readTextFile(path: string): Promise<string | null>;
  writeTextFile(path: string, text: string): Promise<void>;
  stat(path: string): Promise<FileStat | null>;
  startupFile(): Promise<string | null>;
  revealInFolder(path: string): Promise<void>;
  /** Web links, PDFs the app wrote and video files (default program). */
  openExternal(target: string): Promise<void>;
  /**
   * A video or sound file named in the PDF at `pdfPath` (`target` relative to the PDF's folder,
   * or absolute): the URL a video element can play and the file's full path. Rejects with a
   * VideoLoadError('missing') when the file does not exist.
   */
  mediaFile(pdfPath: string, target: string): Promise<{ url: string; path: string }>;
  /** Path of the PDF manual installed with the app, or null (browser, development builds). */
  manualPath(): Promise<string | null>;

  setTitle(title: string): void;
  /** Colour shown behind the page while it loads or resizes (follows the theme). */
  setBackgroundColor(color: string): void;
  toggleFullscreen(): Promise<void>;
  /** Handler returns false to keep the window open. */
  onCloseRequested(handler: () => Promise<boolean>): void;
  onFileDrop(handler: (paths: string[]) => void): void;
  focusSelf(): Promise<void>;
  /** Ask the window to close (runs the close-requested handler). */
  requestClose(): Promise<void>;

  listDisplays(): Promise<DisplayInfo[]>;
  openAudience(display: DisplayInfo | null): Promise<void>;
  closeAudience(): Promise<void>;
  isAudienceOpen(): boolean;
  onAudienceClosed(handler: () => void): void;

  /** Presenter -> audience or audience -> presenter. */
  send(msg: SyncMessage): void;
  onMessage(handler: (msg: SyncMessage) => void): void;
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
