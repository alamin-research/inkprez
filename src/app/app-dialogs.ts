import type { NotesMode } from '../core/types.ts';
import type { ExportOptions } from '../export/pdf-export.ts';
import { sliderField } from '../ui/controls.ts';
import { showModal } from '../ui/dialogs.ts';
import { h } from '../ui/dom.ts';
import { POINTER_LIMITS, type NumericPointerKey, type PointerSettings } from '../ui/settings.ts';

function checkbox(label: string, hint: string, checked: boolean, disabled = false): [HTMLElement, HTMLInputElement] {
  const input = h('input', { type: 'checkbox', checked, disabled });
  const row = h('label', { class: 'check-row' + (disabled ? ' disabled' : '') }, input, h('span', null, h('strong', null, label), h('small', null, hint)));
  return [row, input];
}

export async function exportOptionsDialog(
  initial: ExportOptions,
  ctx: { notesMode: NotesMode; whiteboards: number; notedSlides: number; hasOverlays: boolean },
): Promise<ExportOptions | null> {
  const [carryRow, carry] = checkbox(
    'Repeat annotations on later overlays',
    'Ink drawn on one overlay of a frame also appears on the following overlays (as during the talk).',
    initial.carryOverlays,
    !ctx.hasOverlays,
  );
  const [handoutRow, handout] = checkbox(
    'Handout: one page per frame',
    'Keep only the last overlay of every frame, with the annotations of all its overlays.',
    initial.handout,
    !ctx.hasOverlays,
  );
  const [boardsRow, boards] = checkbox(
    `Include whiteboard slides (${ctx.whiteboards})`,
    'Inserted whiteboard pages are added at their position in the deck.',
    initial.includeWhiteboards,
    ctx.whiteboards === 0,
  );
  const [notesRow, notes] = checkbox(
    `Typed notes as PDF comments (${ctx.notedSlides} ${ctx.notedSlides === 1 ? 'slide' : 'slides'})`,
    'Adds a sticky-note comment with your typed notes to each slide that has notes.',
    initial.notesAsComments,
    ctx.notedSlides === 0,
  );
  const [cropRow, crop] = checkbox(
    'Remove the beamer notes half',
    'Crop every page to the slide area (only for "notes on second screen" PDFs).',
    initial.cropToSlide,
    ctx.notesMode === 'none',
  );
  const sync = () => {
    carry.disabled = handout.checked || !ctx.hasOverlays;
    carryRow.classList.toggle('disabled', carry.disabled);
  };
  handout.addEventListener('change', sync);
  sync();
  const body = h(
    'div',
    { class: 'export-options' },
    h('p', { class: 'modal-text' }, 'Your annotations are drawn into a new PDF as vector graphics. The original PDF and the annotation file stay unchanged.'),
    carryRow,
    handoutRow,
    boardsRow,
    notesRow,
    cropRow,
  );
  const v = await showModal({
    title: 'Save PDF with Annotations',
    body,
    width: 520,
    buttons: [
      { label: 'Cancel', value: 'cancel' },
      { label: 'Choose file…', value: 'ok', primary: true },
    ],
  });
  if (v !== 'ok') return null;
  return {
    carryOverlays: carry.checked,
    handout: handout.checked,
    includeWhiteboards: boards.checked,
    notesAsComments: notes.checked,
    cropToSlide: crop.checked,
  };
}

export interface PointerDialogHost {
  pointer(): PointerSettings;
  palette: string[];
  set<K extends keyof PointerSettings>(key: K, value: PointerSettings[K]): void;
  reset(): void;
}

/** Laser colour and size, magnifier zoom and lens, blur area and strength. Changes apply live. */
export async function pointerSettingsDialog(host: PointerDialogHost): Promise<void> {
  const p = host.pointer();
  const preview = h('span', { class: 'laser-preview' });
  const showPreview = () => {
    const cur = host.pointer();
    const d = Math.min(cur.laserSize, 64);
    Object.assign(preview.style, { width: `${d}px`, height: `${d}px`, background: `radial-gradient(circle, #fff 0 18%, ${cur.laserColor} 30% 48%, transparent 72%)` });
  };
  const swatches: HTMLButtonElement[] = [];
  const custom = h('input', { type: 'color', class: 'color-input-inline', value: p.laserColor, title: 'Custom colour', 'aria-label': 'Custom laser colour' });
  const markColor = (c: string) => {
    for (const s of swatches) s.classList.toggle('active', s.dataset.color?.toLowerCase() === c.toLowerCase());
    custom.value = c;
  };
  const setColor = (c: string) => {
    host.set('laserColor', c);
    markColor(c);
    showPreview();
  };
  for (const c of host.palette) {
    const sw = h('button', { class: 'swatch', title: c, style: { background: c }, onclick: () => setColor(c) });
    sw.dataset.color = c;
    swatches.push(sw);
  }
  custom.addEventListener('input', () => setColor(custom.value));
  markColor(p.laserColor);
  showPreview();

  const field = (key: NumericPointerKey, label: string, unit: string, hint: string) => {
    const f = sliderField({
      label,
      title: hint,
      ...POINTER_LIMITS[key],
      value: p[key],
      unit,
      onChange: (v) => {
        host.set(key, v);
        if (key === 'laserSize') showPreview();
      },
    });
    return h('div', { class: 'pointer-row' }, f.el, h('small', null, hint));
  };

  const body = h(
    'div',
    { class: 'pointer-settings' },
    h(
      'section',
      null,
      h('h3', null, 'Laser pointer ', h('kbd', null, 'K')),
      h('div', { class: 'pointer-colors' }, h('span', { class: 'sf-label' }, 'Colour'), ...swatches, custom, preview),
      field('laserSize', 'Size', 'px', 'Diameter of the dot.'),
    ),
    h(
      'section',
      null,
      h('h3', null, 'Magnifier ', h('kbd', null, 'M')),
      field('magnifierZoom', 'Zoom', '×', 'How much the lens enlarges the slide (Shift+wheel).'),
      field('magnifierSize', 'Lens', 'px', 'Diameter of the lens (Ctrl+wheel).'),
    ),
    h(
      'section',
      null,
      h('h3', null, 'Blur pointer ', h('kbd', null, 'S')),
      field('blurSize', 'Area', 'px', 'Diameter of the sharp area around the pointer (Ctrl+wheel).'),
      field('blurStrength', 'Blur', 'px', 'Blur radius of everything else (Shift+wheel).'),
    ),
    h('p', { class: 'modal-note' }, 'Sizes are pixels on the audience screen, so the pointer looks the same whatever the size of the presenter window. Until the audience window is open, a slide 1920 pixels wide is assumed.'),
  );
  const v = await showModal({
    title: 'Pointer Settings',
    body,
    width: 560,
    className: 'pointer-dialog',
    buttons: [
      { label: 'Reset to Defaults', value: 'reset' },
      { label: 'Done', value: 'ok', primary: true },
    ],
  });
  if (v === 'reset') {
    host.reset();
    return pointerSettingsDialog(host);
  }
}

const SHORTCUTS: [string, [string, string][]][] = [
  [
    'Presentation',
    [
      ['F5', 'Start / stop presentation (audience window)'],
      ['→  PgDn  Space  Enter', 'Next slide / overlay'],
      ['←  PgUp  Backspace', 'Previous slide / overlay'],
      ['↓  /  ↑', 'Next / previous frame (skip overlays)'],
      ['Home  /  End', 'First / last slide'],
      ['5,  12', 'Go to slide 5, 12 (Enter: at once)'],
      ['G', 'Slide overview'],
      ['B  or  .', 'Black screen'],
      ['W  or  ,', 'White screen'],
      ['F', 'Freeze the audience screen'],
      ['Esc', 'End the presentation (when nothing else to cancel)'],
      ['F9  /  Shift+F9', 'Start-pause / reset timer'],
      ['F11', 'Full screen presenter window'],
    ],
  ],
  [
    'Annotation',
    [
      ['Esc', 'Pointer (clicks follow PDF links)'],
      ['P  H  E  T', 'Pen, highlighter, eraser, text'],
      ['L  A  R  O', 'Line, arrow, rectangle, ellipse'],
      ['V', 'Select & move'],
      ['[  /  ]', 'Smaller / larger'],
      ['Ctrl+1 … Ctrl+8', 'Palette colours'],
      ['Shift while drawing', 'Straight line / snap angle / square'],
      ['Right-drag, stylus eraser', 'Erase'],
      ['Ctrl+Z  /  Ctrl+Y', 'Undo / redo'],
      ['Ctrl+C  X  V  D, Del', 'Copy, cut, paste, duplicate, delete selection'],
      ['Ctrl+M', 'Insert whiteboard slide'],
    ],
  ],
  [
    'Pointers',
    [
      ['K', 'Laser pointer'],
      ['M', 'Magnifier'],
      ['S', 'Blur pointer (only the area around the pointer stays sharp)'],
      ['Ctrl+wheel  or  [  /  ]', 'Pointer size: laser dot, lens, sharp area'],
      ['Shift+wheel', 'Magnifier zoom / blur strength'],
    ],
  ],
  [
    'Videos',
    [
      ['Click the video', 'Play / pause (pointer tool, or the bar under the video)'],
      ['Alt+P', 'Play / pause the video on the slide'],
      ['Alt+Q', 'Stop the video (back to the picture in the PDF)'],
    ],
  ],
  [
    'Files',
    [
      ['Ctrl+O', 'Open PDF'],
      ['Ctrl+R', 'Reload PDF (after recompiling)'],
      ['Ctrl+S', 'Save annotations (also saved automatically)'],
      ['Ctrl+Shift+S', 'Save PDF with annotations'],
    ],
  ],
];

export async function showShortcuts(): Promise<void> {
  const body = h(
    'div',
    { class: 'shortcuts' },
    ...SHORTCUTS.map(([group, rows]) =>
      h('section', null, h('h3', null, group), h('table', null, ...rows.map(([k, d]) => h('tr', null, h('td', { class: 'keys' }, k), h('td', null, d))))),
    ),
  );
  await showModal({ title: 'Keyboard Shortcuts', body, width: 760, buttons: [{ label: 'Close', value: 'ok', primary: true }] });
}

export async function showAbout(version: string): Promise<void> {
  const body = h(
    'div',
    { class: 'about' },
    h('img', { src: 'logo.svg', alt: '', class: 'about-logo' }),
    h(
      'div',
      null,
      h('h2', null, 'InkBeam ', h('small', null, version)),
      h('p', null, 'Dual-screen presenter for LaTeX Beamer PDFs with live ink annotations, whiteboard slides and annotated-PDF export.'),
      h(
        'p',
        { class: 'credits' },
        'Built with Tauri, pdf.js (Apache-2.0), pdf-lib (MIT), perfect-freehand (MIT) and the DejaVu fonts (free license). ',
        'Annotations are stored next to the PDF as <name>.inkbeam.json.',
      ),
    ),
  );
  await showModal({ title: 'About InkBeam', body, width: 560, buttons: [{ label: 'Close', value: 'ok', primary: true }] });
}
