import type { WindowFrame, WindowState } from '../platform/platform.ts';
import { h } from './dom.ts';
import { icons } from './icons.ts';

/** Small square button for the title bar that never takes the keyboard focus. */
export function titlebarButton(cls: string, title: string, html: string, onclick: () => void): HTMLButtonElement {
  const b = h('button', { class: cls, title, 'aria-label': title, html, onclick });
  // Keep the focus where it was, so Space / Enter keep driving the presentation.
  b.addEventListener('mousedown', (e) => e.preventDefault());
  return b;
}

/** Minimize / maximize-restore / close, drawn like the Windows caption buttons. */
export function windowControls(frame: WindowFrame, close: () => void): HTMLElement {
  const min = titlebarButton('win-btn min', 'Minimize', icons.minimize, () => void frame.minimize());
  const max = titlebarButton('win-btn max', 'Maximize', icons.maximize, () => void frame.toggleMaximize().then(update));
  const shut = titlebarButton('win-btn close', 'Close', icons.close, close);
  let shown: WindowState | null = null;
  async function update(): Promise<void> {
    const st = await frame.state().catch((): WindowState => 'normal');
    if (st === shown) return;
    shown = st;
    const title = st === 'fullscreen' ? 'Exit Full Screen' : st === 'maximized' ? 'Restore Down' : 'Maximize';
    max.innerHTML = st === 'normal' ? icons.maximize : icons.restore;
    max.title = title;
    max.setAttribute('aria-label', title);
    document.documentElement.dataset.window = st;
  }
  frame.onStateChange(() => void update());
  void update();
  return h('div', { class: 'win-controls' }, min, max, shut);
}
