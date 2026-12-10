import type { Item, Rect, ScreenMode, SlideSource } from './types.ts';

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
  | { t: 'laser'; x: number; y: number; visible: boolean }
  | { t: 'close' };

export type AudienceMessage =
  | { t: 'hello' }
  | { t: 'key'; key: string; code: string; shift: boolean; ctrl: boolean; alt: boolean; meta: boolean }
  | { t: 'wheel'; dy: number };

export type SyncMessage = PresenterMessage | AudienceMessage;
