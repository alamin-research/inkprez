import type { Item, PointerState, Rect, ScreenMode, SlideSource } from './types.ts';

/** What the audience window should show. Sent by the presenter whenever it changes. */
export interface AudienceView {
  docVersion: number;
  source: SlideSource;
  region: Rect;
  items: Item[];
  screen: ScreenMode;
  /** Slides to pre-render so the next transition is instant. */
  prefetch: { source: SlideSource; region: Rect }[];
}

export type PresenterMessage =
  | { t: 'doc'; version: number; path: string | null; name: string; bytes?: Uint8Array }
  | { t: 'view'; view: AudienceView }
  | { t: 'live'; item: Item | null }
  /** The presenter's pointer (laser, magnifier, blur); null hides it. */
  | { t: 'pointer'; state: PointerState | null }
  | { t: 'close' };

export type AudienceMessage =
  | { t: 'hello' }
  | { t: 'key'; key: string; code: string; shift: boolean; ctrl: boolean; alt: boolean; meta: boolean }
  | { t: 'wheel'; dy: number }
  /** Width of the slide on the audience screen in device pixels (pointer sizes are given in these). */
  | { t: 'metrics'; slideWidthPx: number };

export type SyncMessage = PresenterMessage | AudienceMessage;

const AUDIENCE_TYPES: ReadonlySet<string> = new Set(['hello', 'key', 'wheel', 'metrics']);

export function isAudienceMessage(m: SyncMessage): m is AudienceMessage {
  return AUDIENCE_TYPES.has(m.t);
}
