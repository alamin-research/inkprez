import type { ScreenMode, ToolId } from '../core/types.ts';
import { isPointerTool } from '../ink/tools.ts';
import { sliderField, type SliderField } from './controls.ts';
import type { DisplayInfo } from '../platform/platform.ts';
import { h } from './dom.ts';
import { icons, type IconName } from './icons.ts';
import { AUDIENCE_IN_WINDOW, LASER_SIZES, POINTER_LIMITS, SIZE_PRESETS, ZOOM_STEPS, styleKeyFor, type NumericPointerKey, type PointerSettings, type Settings, type StyleKey } from './settings.ts';

export interface ToolbarState {
  hasDoc: boolean;
  canUndo: boolean;
  canRedo: boolean;
  presenting: boolean;
  screen: ScreenMode;
  frozen: boolean;
  selection: boolean;
  onWhiteboard: boolean;
  /** Connected displays (none in the browser version). */
  displays: DisplayInfo[];
  /** Where the audience view is (or goes on F5): a display id or AUDIENCE_IN_WINDOW. */
  audienceDisplay: string;
}

export interface ToolbarHost {
  settings(): Settings;
  state(): ToolbarState;
  setTool(t: ToolId): void;
  setColor(c: string): void;
  setSize(f: number): void;
  setPointer<K extends keyof PointerSettings>(key: K, value: PointerSettings[K]): void;
  openPointerSettings(): void;
  toggleFill(): void;
  setEraserMode(m: 'stroke' | 'partial'): void;
  undo(): void;
  redo(): void;
  clearSlide(): void;
  insertWhiteboard(): void;
  openOverview(): void;
  setScreen(m: ScreenMode): void;
  toggleFreeze(): void;
  togglePresentation(): void;
  chooseDisplay(choice: string): void;
  refreshDisplays(): void;
}

const TOOLS: { id: ToolId; icon: IconName; title: string }[] = [
  { id: 'pointer', icon: 'pointer', title: 'Pointer / follow links (Esc)' },
  { id: 'select', icon: 'select', title: 'Select & move (V)' },
  { id: 'pen', icon: 'pen', title: 'Pen (P)' },
  { id: 'highlighter', icon: 'highlighter', title: 'Highlighter (H)' },
  { id: 'eraser', icon: 'eraser', title: 'Eraser (E) — right-drag or stylus eraser also erases' },
  { id: 'text', icon: 'text', title: 'Text (T)' },
  { id: 'line', icon: 'line', title: 'Line (L) — Shift snaps angle' },
  { id: 'arrow', icon: 'arrow', title: 'Arrow (A)' },
  { id: 'rect', icon: 'rect', title: 'Rectangle (R) — Shift for square' },
  { id: 'ellipse', icon: 'ellipse', title: 'Ellipse (O) — Shift for circle' },
  { id: 'laser', icon: 'laser', title: 'Laser pointer (K) — Ctrl+wheel changes the size' },
  { id: 'magnifier', icon: 'magnifier', title: 'Magnifier (M) — Ctrl+wheel: lens size, Shift+wheel: zoom' },
  { id: 'blur', icon: 'blur', title: 'Blur pointer (S) — blurs all but the area around the pointer. Ctrl+wheel: area, Shift+wheel: blur' },
];

function iconButton(icon: IconName, title: string, onclick: () => void, cls = ''): HTMLButtonElement {
  const b = h('button', { class: `tb-btn ${cls}`, title, 'aria-label': title, onclick });
  b.innerHTML = icons[icon];
  return b;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export class Toolbar {
  readonly el: HTMLElement;
  private host: ToolbarHost;
  private toolButtons = new Map<ToolId, HTMLButtonElement>();
  private swatches: HTMLButtonElement[] = [];
  private colorInput: HTMLInputElement;
  private palette: HTMLElement;
  private sizeGroup: HTMLElement;
  private optionGroup: HTMLElement;
  /** Which option controls are built; they are rebuilt only when this changes (so a slider drag survives sync()). */
  private optionsKey = '';
  private fields = new Map<NumericPointerKey, SliderField>();
  private zoomChips: { zoom: number; el: HTMLButtonElement }[] = [];
  private undoBtn: HTMLButtonElement;
  private redoBtn: HTMLButtonElement;
  private blackBtn: HTMLButtonElement;
  private whiteBtn: HTMLButtonElement;
  private freezeBtn: HTMLButtonElement;
  private presentBtn: HTMLButtonElement;
  private displaySelect: HTMLSelectElement;
  /** The displays the select's options were built for; rebuilt only when they change, so an open list stays open. */
  private displayKey = '';
  private docOnly: HTMLElement[] = [];

  constructor(host: ToolbarHost) {
    this.host = host;
    const tools = h('div', { class: 'tb-group tools' });
    for (const t of TOOLS) {
      const b = iconButton(t.icon, t.title, () => host.setTool(t.id), 'tool');
      this.toolButtons.set(t.id, b);
      tools.append(b);
    }
    this.palette = h('div', { class: 'tb-group palette' });
    host.settings().palette.forEach((c) => {
      const sw = h('button', { class: 'swatch', title: c, style: { background: c }, onclick: () => host.setColor(c) });
      sw.dataset.color = c;
      this.swatches.push(sw);
      this.palette.append(sw);
    });
    this.colorInput = h('input', { type: 'color', class: 'color-input', title: 'Custom colour' });
    this.colorInput.addEventListener('input', () => host.setColor(this.colorInput.value));
    this.palette.append(h('label', { class: 'tb-btn color-pick', title: 'Custom colour…', html: icons.palette }, this.colorInput));

    this.sizeGroup = h('div', { class: 'tb-group sizes' });
    this.optionGroup = h('div', { class: 'tb-group options' });
    this.undoBtn = iconButton('undo', 'Undo (Ctrl+Z)', () => host.undo());
    this.redoBtn = iconButton('redo', 'Redo (Ctrl+Y)', () => host.redo());
    const clear = iconButton('trash', 'Clear annotations on this slide', () => host.clearSlide());
    const board = iconButton('whiteboard', 'Insert whiteboard slide after this one (Ctrl+M)', () => host.insertWhiteboard());
    const edit = h('div', { class: 'tb-group' }, this.undoBtn, this.redoBtn, clear, board);

    const overview = iconButton('grid', 'Slide overview (G)', () => host.openOverview());
    this.blackBtn = iconButton('black', 'Black screen (B)', () => host.setScreen(host.state().screen === 'black' ? 'normal' : 'black'));
    this.whiteBtn = iconButton('white', 'White screen (W)', () => host.setScreen(host.state().screen === 'white' ? 'normal' : 'white'));
    this.freezeBtn = iconButton('freeze', 'Freeze audience screen (F)', () => host.toggleFreeze());
    this.presentBtn = h('button', { class: 'tb-present', onclick: () => host.togglePresentation(), title: 'Start / stop presentation (F5)' });
    this.displaySelect = h('select', { class: 'tb-display', title: 'Screen for the audience view', 'aria-label': 'Screen for the audience view' });
    this.displaySelect.addEventListener('pointerdown', () => host.refreshDisplays());
    this.displaySelect.addEventListener('focus', () => host.refreshDisplays());
    this.displaySelect.addEventListener('change', () => {
      host.chooseDisplay(this.displaySelect.value);
      this.displaySelect.blur(); // arrow keys go back to changing slides
    });
    const show = h('div', { class: 'tb-group right' }, overview, this.blackBtn, this.whiteBtn, this.freezeBtn, this.displaySelect, this.presentBtn);

    this.docOnly = [tools, this.palette, this.sizeGroup, this.optionGroup, edit, show];
    this.el = h('div', { class: 'toolbar' }, tools, this.palette, this.sizeGroup, this.optionGroup, edit, h('div', { class: 'tb-spacer' }), show);
    this.sync();
  }

  private activeStyleKey(): StyleKey {
    return styleKeyFor(this.host.settings().tool) ?? 'pen';
  }

  sync(): void {
    const s = this.host.settings();
    const st = this.host.state();
    for (const g of this.docOnly) g.classList.toggle('disabled', !st.hasDoc);
    for (const [id, b] of this.toolButtons) b.classList.toggle('active', id === s.tool);

    const lensTool = s.tool === 'magnifier' || s.tool === 'blur';
    this.palette.hidden = lensTool;
    this.sizeGroup.hidden = lensTool;
    if (s.tool === 'laser') this.syncLaser(s);
    else if (!lensTool) this.syncStyle(s);
    this.syncOptions(s);

    this.undoBtn.disabled = !st.canUndo;
    this.redoBtn.disabled = !st.canRedo;
    this.blackBtn.classList.toggle('active', st.screen === 'black');
    this.whiteBtn.classList.toggle('active', st.screen === 'white');
    this.freezeBtn.classList.toggle('active', st.frozen);
    this.presentBtn.innerHTML = (st.presenting ? icons.stop : icons.play) + `<span>${st.presenting ? 'Stop' : 'Present'}</span>`;
    this.presentBtn.classList.toggle('live', st.presenting);
    this.syncDisplays(st);
  }

  /** The audience screen list: every display (the presenter's own one disabled) and "In a window". */
  private syncDisplays(st: ToolbarState): void {
    const key = JSON.stringify(st.displays.map((d) => [d.id, d.label, d.primary, d.current]));
    if (key !== this.displayKey) {
      this.displayKey = key;
      this.displaySelect.replaceChildren(
        ...st.displays.map((d) => {
          const notes = [d.primary ? 'main' : '', d.current ? 'presenter screen' : ''].filter(Boolean).join(', ');
          return h('option', { value: d.id, disabled: d.current }, d.label + (notes ? ` — ${notes}` : ''));
        }),
        h('option', { value: AUDIENCE_IN_WINDOW }, 'In a window'),
      );
    }
    this.displaySelect.hidden = st.displays.length === 0;
    this.displaySelect.value = st.audienceDisplay;
  }

  /** Palette and size presets of the drawing style that belongs to the current tool. */
  private syncStyle(s: Settings): void {
    const key = this.activeStyleKey();
    const style = s.styles[key];
    this.markColor(style.color);
    this.sizeGroup.replaceChildren(
      ...SIZE_PRESETS[key].map((f, i) => {
        const dot = key === 'text' ? h('span', { class: 'size-text', style: { fontSize: `${10 + i * 3}px` } }, 'A') : h('span', { class: 'size-dot', style: { width: `${3 + i * 3}px`, height: `${3 + i * 3}px` } });
        return h('button', { class: 'tb-btn size' + (near(f, style.size) ? ' active' : ''), title: `Size ${i + 1}  ( [ / ] )`, onclick: () => this.host.setSize(f) }, dot);
      }),
    );
  }

  /** The laser uses the palette for its colour and its own dot sizes (pixels on the audience screen). */
  private syncLaser(s: Settings): void {
    const p = s.pointer;
    this.markColor(p.laserColor);
    this.sizeGroup.replaceChildren(
      ...LASER_SIZES.map((px, i) => {
        const d = 5 + i * 3;
        const dot = h('span', { class: 'size-dot laser-dot', style: { width: `${d}px`, height: `${d}px`, background: p.laserColor } });
        return h('button', { class: 'tb-btn size' + (near(px, p.laserSize) ? ' active' : ''), title: `Laser dot ${px} px  ( [ / ] )`, onclick: () => this.host.setPointer('laserSize', px) }, dot);
      }),
    );
  }

  private markColor(color: string): void {
    for (const sw of this.swatches) sw.classList.toggle('active', sw.dataset.color?.toLowerCase() === color.toLowerCase());
    this.colorInput.value = color;
  }

  private syncOptions(s: Settings): void {
    const tool = s.tool;
    const key = tool === 'magnifier' || tool === 'blur' ? tool : `${tool}|${s.fillShapes}|${s.eraserMode}`;
    if (key !== this.optionsKey) {
      this.optionsKey = key;
      this.fields.clear();
      this.zoomChips = [];
      const opts = this.buildOptions(s);
      this.optionGroup.replaceChildren(...opts);
      this.optionGroup.hidden = opts.length === 0;
    }
    for (const [k, f] of this.fields) f.set(s.pointer[k]);
    for (const c of this.zoomChips) c.el.classList.toggle('active', near(c.zoom, s.pointer.magnifierZoom));
  }

  private buildOptions(s: Settings): HTMLElement[] {
    const tool = s.tool;
    const opts: HTMLElement[] = [];
    if (tool === 'rect' || tool === 'ellipse') {
      opts.push(h('button', { class: 'tb-btn' + (s.fillShapes ? ' active' : ''), title: 'Fill rectangles / ellipses', html: icons.fill, onclick: () => this.host.toggleFill() }));
    }
    if (tool === 'eraser') {
      opts.push(
        h('button', { class: 'tb-chip' + (s.eraserMode === 'stroke' ? ' active' : ''), onclick: () => this.host.setEraserMode('stroke'), title: 'Erase whole strokes' }, 'Strokes'),
        h('button', { class: 'tb-chip' + (s.eraserMode === 'partial' ? ' active' : ''), onclick: () => this.host.setEraserMode('partial'), title: 'Erase only under the eraser' }, 'Partial'),
      );
    }
    if (tool === 'magnifier') {
      for (const zoom of ZOOM_STEPS) {
        const el = h('button', { class: 'tb-chip', title: `Magnify ${zoom}× (Shift+wheel changes the zoom)`, onclick: () => this.host.setPointer('magnifierZoom', zoom) }, `${zoom}×`);
        this.zoomChips.push({ zoom, el });
        opts.push(el);
      }
      opts.push(this.field(s, 'magnifierSize', 'Lens', 'Lens diameter in pixels on the audience screen (Ctrl+wheel)'));
    }
    if (tool === 'blur') {
      opts.push(
        this.field(s, 'blurSize', 'Area', 'Diameter of the sharp area in pixels on the audience screen (Ctrl+wheel)'),
        this.field(s, 'blurStrength', 'Blur', 'Blur radius in pixels (Shift+wheel)'),
      );
    }
    if (isPointerTool(tool)) opts.push(iconButton('settings', 'Pointer settings…', () => this.host.openPointerSettings()));
    return opts;
  }

  private field(s: Settings, key: NumericPointerKey, label: string, title: string): HTMLElement {
    const f = sliderField({ label, title, ...POINTER_LIMITS[key], value: s.pointer[key], unit: 'px', compact: true, onChange: (v) => this.host.setPointer(key, v) });
    this.fields.set(key, f);
    return f.el;
  }
}
