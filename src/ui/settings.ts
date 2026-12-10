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
  pen: [0.0024, 0.0041, 0.0064, 0.01],
  highlighter: [0.018, 0.03, 0.046],
  shape: [0.0024, 0.0041, 0.0064, 0.01],
  text: [0.024, 0.032, 0.044, 0.062],
};

export interface Settings {
  tool: ToolId;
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
  audienceDisplay: string | null;
  sideWidth: number;
  nextRatio: number;
  autoReload: boolean;
  export: ExportOptions;
}

export const DEFAULT_SETTINGS: Settings = {
  tool: 'pen',
  styles: {
    pen: { color: '#e53935', size: SIZE_PRESETS.pen[1] },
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

const KEY = 'inkbeam.settings.v1';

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
      return {
        ...d,
        ...raw,
        styles,
        export: { ...d.export, ...(raw.export ?? {}) },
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
