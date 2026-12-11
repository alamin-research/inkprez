/**
 * Videos on slides: what a PDF asks to play and how both windows keep playback in step.
 * Pure data and parsing helpers (no DOM), shared by the presenter, the audience and the tests.
 */
import type { Rect } from './types.ts';

/** Where the video data comes from. */
export type VideoSource =
  /** A file named in the PDF: relative to the PDF's folder, or an absolute path. */
  | { kind: 'file'; target: string }
  /** A file embedded in the PDF (stream object "num gen"). */
  | { kind: 'embedded'; ref: string; name: string };

export interface VideoSpec {
  /** Same source at the same place gives the same id, so a video keeps playing across overlays. */
  id: string;
  /** Area of the video on the page (page units). */
  rect: Rect;
  source: VideoSource;
  /** File name, for messages. */
  name: string;
  mime: string | null;
  /** Sound only: plays without covering the slide. */
  audio: boolean;
  /** Start by itself when the slide is shown during a presentation. */
  autoplay: boolean;
  loop: boolean;
  /** Part of the file to play, in seconds (end null = to the end). */
  start: number;
  end: number | null;
  mute: boolean;
  /** Shown in a large player over the slide (the PDF only has a small link for it). */
  popup: boolean;
}

/** What a click on a video or a movie button does. */
export type VideoOp = 'toggle' | 'play' | 'pause' | 'resume' | 'stop';

/** A button that controls a video (\hyperlinkmovie, rendition actions). */
export interface VideoLink {
  rect: Rect;
  videoId: string;
  op: VideoOp;
}

export interface PageMedia {
  videos: VideoSpec[];
  links: VideoLink[];
}

export const NO_MEDIA: PageMedia = Object.freeze({ videos: [], links: [] }) as PageMedia;

/** Playback state of one video, sent by the presenter to the audience window. */
export interface VideoState {
  id: string;
  /** The video covers its poster (it was started and not stopped). */
  shown: boolean;
  playing: boolean;
  /** Position in seconds at time `at`. */
  time: number;
  /** Date.now() when `time` was read (both windows share the clock). */
  at: number;
  /** Playback speed (1 = normal). */
  rate: number;
  /** Volume, 0 to 1. */
  volume: number;
  /** Sound off: the PDF's mute option or the mute button. */
  muted: boolean;
  /** Enlarged to fill the whole slide. */
  full: boolean;
}

/** Speeds offered in the control bar. */
export const VIDEO_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** Why a video cannot be shown: file missing, format the engine cannot decode, or other. */
export type VideoFailureKind = 'missing' | 'format' | 'other';

export class VideoLoadError extends Error {
  readonly kind: VideoFailureKind;

  constructor(kind: VideoFailureKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

/** Position a synced video should have now. */
export function expectedTime(s: VideoState, now = Date.now()): number {
  return s.playing ? s.time + (Math.max(0, now - s.at) / 1000) * (s.rate ?? 1) : s.time;
}

const VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  asf: 'video/x-ms-asf',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  flv: 'video/x-flv',
  '3gp': 'video/3gpp',
};

const AUDIO_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  wma: 'audio/x-ms-wma',
};

/** Lower-case extension of a file name or path (query and fragment ignored). */
export function mediaExtension(name: string): string {
  const path = name.split(/[?#]/)[0];
  const base = path.split(/[\\/]/).pop() ?? '';
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1).toLowerCase() : '';
}

export function isMediaFile(name: string): boolean {
  const ext = mediaExtension(name);
  return ext in VIDEO_TYPES || ext in AUDIO_TYPES;
}

export function isAudioFile(name: string): boolean {
  return mediaExtension(name) in AUDIO_TYPES;
}

export function mimeFor(name: string): string | null {
  const ext = mediaExtension(name);
  return VIDEO_TYPES[ext] ?? AUDIO_TYPES[ext] ?? null;
}

/** Options written after the file name of a video link, as pdfpc reads them. */
export interface LinkOptions {
  autostart: boolean;
  loop: boolean;
  mute: boolean;
  start: number;
  end: number | null;
}

function seconds(v: string | undefined): number | null {
  if (v === undefined || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * A link target that names a video or sound file: `run:clip.mp4?autostart&loop&start=2&stop=8`
 * (pdfpc syntax), `file:clip.mp4`, `clip.mp4`, `file:///C:/talk/clip.mp4`, ... Returns null for
 * anything else (web links, other files).
 */
export function parseMediaLink(raw: string): { path: string; options: LinkOptions } | null {
  let s = raw.trim();
  s = s.replace(/^run:/i, '');
  if (/^file:/i.test(s)) {
    s = s.replace(/^file:(\/\/)?/i, (_m, slashes: string | undefined) => (slashes ? '//' : ''));
    // file:///C:/x -> C:/x ; file:///home/x -> /home/x ; file://server/share -> //server/share
    if (/^\/\/\/[a-zA-Z]:/.test(s)) s = s.slice(3);
    else if (s.startsWith('///')) s = s.slice(2);
    else if (/^\/[a-zA-Z]:/.test(s)) s = s.slice(1); // file:/C:/x
  } else if (/^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(s) && !/^[a-zA-Z]:[\\/]/.test(s)) {
    return null; // http:, mailto:, ... (a drive letter like C:\ is a path)
  }
  const q = s.indexOf('?');
  let path = q >= 0 ? s.slice(0, q) : s;
  const query = q >= 0 ? s.slice(q + 1) : '';
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep it as written */
  }
  if (!path || !isMediaFile(path)) return null;
  const opts: LinkOptions = { autostart: false, loop: false, mute: false, start: 0, end: null };
  for (const part of query.split(/[&;]/)) {
    const eq = part.indexOf('=');
    const key = (eq >= 0 ? part.slice(0, eq) : part).trim().toLowerCase();
    const value = eq >= 0 ? part.slice(eq + 1) : undefined;
    if (key === 'autostart' || key === 'autoplay') opts.autostart = true;
    else if (key === 'loop') opts.loop = true;
    else if (key === 'mute') opts.mute = true;
    else if (key === 'start') opts.start = seconds(value) ?? 0;
    else if (key === 'stop' || key === 'end') opts.end = seconds(value);
  }
  if (opts.end !== null && opts.end <= opts.start) opts.end = null;
  return { path, options: opts };
}

/** True for absolute Windows, UNC or POSIX paths. */
export function isAbsolutePath(p: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('//') || p.startsWith('/');
}

/** Stable id of a video: its source and its place on the page (rounded to whole points). */
export function videoId(sourceKey: string, rect: Rect): string {
  const r = (v: number) => Math.round(v);
  return `${sourceKey}@${r(rect.x)},${r(rect.y)},${r(rect.w)},${r(rect.h)}`;
}

/**
 * Links (not movie annotations) that are much smaller than the slide, typically a few words
 * of text, play in a large player instead of inside the link.
 */
export function isSmallLink(rect: Rect, pageWidth: number, pageHeight: number): boolean {
  return rect.h < pageHeight * 0.12 || rect.w < pageWidth * 0.12;
}

/** Area of a pop-up player: most of the slide, centred. */
export function popupRect(region: Rect): Rect {
  const w = region.w * 0.86;
  const h = region.h * 0.86;
  return { x: region.x + (region.w - w) / 2, y: region.y + (region.h - h) / 2, w, h };
}
