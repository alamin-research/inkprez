import { h } from './dom.ts';

export interface SliderField {
  readonly el: HTMLElement;
  /** Show a value changed elsewhere (does not fire onChange). */
  set(value: number): void;
}

export interface SliderFieldOptions {
  label?: string;
  title?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  unit?: string;
  /** Narrower slider for the toolbar. */
  compact?: boolean;
  onChange(value: number): void;
}

const fmt = (v: number) => String(Number(v.toFixed(2)));

/**
 * A slider with a number field next to it; both edit the same value. The slider applies
 * values live while dragging; the field applies every valid number as it is typed and
 * clamps the entry when it is committed (Enter, Tab or leaving the field).
 */
export function sliderField(o: SliderFieldOptions): SliderField {
  const attrs = { min: String(o.min), max: String(o.max), step: String(o.step), value: fmt(o.value) };
  const name = o.label ?? o.title ?? '';
  const range = h('input', { type: 'range', class: 'sf-range', ...attrs, 'aria-label': name });
  const num = h('input', { type: 'number', class: 'sf-num', ...attrs, 'aria-label': o.unit ? `${name} (${o.unit})` : name });
  const clamp = (v: number) => Math.min(o.max, Math.max(o.min, v));
  /** The value in effect (as last applied or reported back by set()). */
  let shown = o.value;
  const apply = (v: number) => {
    shown = v;
    o.onChange(v);
  };

  range.addEventListener('input', () => {
    const v = Number(range.value);
    num.value = fmt(v);
    apply(v);
  });
  // Give the keyboard back to the presentation once the slider is released.
  range.addEventListener('change', () => range.blur());

  num.addEventListener('input', () => {
    const v = Number(num.value);
    if (num.value === '' || !Number.isFinite(v) || v < o.min || v > o.max) return; // wait for a valid value
    range.value = String(v);
    apply(v);
  });
  num.addEventListener('change', () => {
    const v = Number(num.value);
    if (num.value === '' || !Number.isFinite(v)) return;
    apply(clamp(v));
  });
  num.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') num.blur();
  });
  // Show what is really in effect (clamped / rounded by the owner) once editing ends.
  num.addEventListener('blur', () => {
    num.value = fmt(shown);
    range.value = String(shown);
  });

  const el = h(
    'label',
    { class: 'slider-field' + (o.compact ? ' compact' : ''), title: o.title ?? '' },
    o.label ? h('span', { class: 'sf-label' }, o.label) : null,
    range,
    num,
    o.unit ? h('span', { class: 'sf-unit' }, o.unit) : null,
  );
  return {
    el,
    set(v: number) {
      shown = v;
      if (range.value !== String(v)) range.value = String(v);
      if (document.activeElement !== num) num.value = fmt(v);
    },
  };
}
