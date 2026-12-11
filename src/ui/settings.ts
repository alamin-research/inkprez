import type { BlankPattern, NotesSetting, ToolId } from '../core/types.ts';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from '../export/pdf-export.ts';

export type StyleKey = 'pen' | 'highlighter' | 'shape' | 'text';

export interface ToolStyle {
  color: string;
  /** Width (or text size) as a fraction of the slide's size reference sqrt(w*h). */
  size: number;
}

/** Size presets per style, relative to sqrt(slide width * height). */
export const SIZE_PRESETS: Record<StyleKey, number[]> = {
  pen: [0.0014, 0.0024, 0.0041, 0.0064, 0.01],
  highlighter: [0.018, 0.03, 0.046],
  shape: [0.0024, 0.0041, 0.0064, 0.01],
  text: [0.024, 0.032, 0.044, 0.062],
};

export type Theme = 'light' | 'dark';

/** `audienceDisplay` value: show the audience view in a window, not full screen on a display. */
export const AUDIENCE_IN_WINDOW = 'window';

/** Writing hand: the pen cursor leans the way that hand holds a pen. */
export type Handedness = 'right' | 'left';

/**
 * Bumped when a default changes in a way existing installs should pick up once (their stored
 * value is replaced by the new default a single time; later choices are kept).
 * 1: thinnest pen and smallest laser dot by default.
 */
export const DEFAULTS_VERSION = 1;

/**
 * Presentation pointers. Sizes are pixels on the audience screen (a slide 1920 pixels wide is
 * assumed until the audience window reports its real size).
 */
export interface PointerSettings {
  laserColor: string;
  /** Diameter of the laser dot. */
  laserSize: number;
  magnifierZoom: number;
  /** Diameter of the magnifying lens. */
  magnifierSize: number;
  /** Diameter of the area the blur pointer leaves sharp. */
  blurSize: number;
  /** Blur radius outside that area. */
  blurStrength: number;
}

export type PointerKey = keyof PointerSettings;

/** Laser dot sizes offered in the toolbar (px). */
export const LASER_SIZES = [10, 16, 26, 38, 54];
/** Magnifications offered in the toolbar. */
export const ZOOM_STEPS = [1.5, 2, 3, 4];

export type NumericPointerKey = Exclude<PointerKey, 'laserColor'>;

/** Allowed range and step of every numeric pointer setting (sizes in whole pixels). */
export const POINTER_LIMITS: Record<NumericPointerKey, { min: number; max: number; step: number }> = {
  laserSize: { min: 6, max: 160, step: 1 },
  magnifierZoom: { min: 1.25, max: 6, step: 0.05 },
  magnifierSize: { min: 80, max: 1400, step: 1 },
  blurSize: { min: 40, max: 1900, step: 1 },
  blurStrength: { min: 1, max: 40, step: 1 },
};

/** Clamp a pointer setting to its allowed range (and step). */
export function clampPointer(key: NumericPointerKey, v: number): number {
  const { min, max, step } = POINTER_LIMITS[key];
  if (!Number.isFinite(v)) return min;
  const snapped = Math.round(v / step) * step;
  return Math.min(max, Math.max(min, Number(snapped.toFixed(4))));
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Pointer settings from storage, with anything missing or invalid replaced by the default. */
function sanitizePointer(raw: unknown, d: PointerSettings): PointerSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...d };
  if (typeof r.laserColor === 'string' && HEX_COLOR.test(r.laserColor)) out.laserColor = r.laserColor;
  for (const k of Object.keys(POINTER_LIMITS) as NumericPointerKey[]) {
    if (typeof r[k] === 'number' && Number.isFinite(r[k])) out[k] = clampPointer(k, r[k]);
  }
  return out;
}

export interface Settings {
  tool: ToolId;
  theme: Theme;
  handedness: Handedness;
  defaultsVersion: number;
  pointer: PointerSettings;
  styles: Record<StyleKey, ToolStyle>;
  palette: string[];
  fillShapes: boolean;
  eraserMode: 'stroke' | 'partial';
  eraserSize: number; // CSS px radius
  highlighterOpacity: number;
  pressure: boolean;
  carryOverlays: boolean;
  whiteboardPattern: BlankPattern;
  notesDefault: NotesSetting;
  talkMinutes: number;
  recent: string[];
  /** Display id for the audience view, AUDIENCE_IN_WINDOW, or null: the first display other than the presenter's. */
  audienceDisplay: string | null;
  sideWidth: number;
  nextRatio: number;
  autoReload: boolean;
  export: ExportOptions;
}

export const DEFAULT_SETTINGS: Settings = {
  tool: 'pen',
  theme: 'light',
  handedness: 'right',
  defaultsVersion: DEFAULTS_VERSION,
  pointer: {
    laserColor: '#ff1f1f',
    laserSize: LASER_SIZES[0],
    magnifierZoom: 2,
    magnifierSize: 420,
    blurSize: 380,
    blurStrength: 10,
  },
  styles: {
    pen: { color: '#e53935', size: SIZE_PRESETS.pen[0] },
    highlighter: { color: '#ffd400', size: SIZE_PRESETS.highlighter[1] },
    shape: { color: '#1e88e5', size: SIZE_PRESETS.shape[1] },
    text: { color: '#e53935', size: SIZE_PRESETS.text[1] },
  },
  palette: ['#e53935', '#fb8c00', '#ffd400', '#43a047', '#1e88e5', '#8e24aa', '#000000', '#ffffff'],
  fillShapes: false,
  eraserMode: 'stroke',
  eraserSize: 12,
  highlighterOpacity: 0.4,
  pressure: true,
  carryOverlays: true,
  whiteboardPattern: 'grid',
  notesDefault: 'auto',
  talkMinutes: 0,
  recent: [],
  audienceDisplay: null,
  sideWidth: 420,
  nextRatio: 0.45,
  autoReload: true,
  export: { ...DEFAULT_EXPORT_OPTIONS },
};

const KEY = 'inkprez.settings.v1';

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      const d = structuredClone(DEFAULT_SETTINGS);
      const styles = { ...d.styles };
      for (const k of Object.keys(styles) as StyleKey[]) {
        const st = raw.styles?.[k];
        if (st && typeof st.color === 'string' && typeof st.size === 'number') styles[k] = { color: st.color, size: st.size };
      }
      const pointer = sanitizePointer(raw.pointer, d.pointer);
      const version = typeof raw.defaultsVersion === 'number' ? raw.defaultsVersion : 0;
      if (version < 1) {
        styles.pen = { ...styles.pen, size: d.styles.pen.size };
        pointer.laserSize = d.pointer.laserSize;
      }
      return {
        ...d,
        ...raw,
        styles,
        export: { ...d.export, ...(raw.export ?? {}) },
        pointer,
        theme: raw.theme === 'dark' ? 'dark' : 'light',
        handedness: raw.handedness === 'left' ? 'left' : 'right',
        defaultsVersion: DEFAULTS_VERSION,
        palette: Array.isArray(raw.palette) && raw.palette.length ? raw.palette : d.palette,
        recent: Array.isArray(raw.recent) ? raw.recent.filter((r: unknown) => typeof r === 'string') : [],
      };
    }
  } catch {
    /* corrupt settings: use defaults */
  }
  return structuredClone(DEFAULT_SETTINGS);
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full / unavailable */
  }
}

export function styleKeyFor(tool: ToolId): StyleKey | null {
  switch (tool) {
    case 'pen':
      return 'pen';
    case 'highlighter':
      return 'highlighter';
    case 'line':
    case 'arrow':
    case 'rect':
    case 'ellipse':
      return 'shape';
    case 'text':
      return 'text';
    default:
      return null;
  }
}
