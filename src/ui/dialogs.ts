import { h } from './dom.ts';

export interface DialogButton {
  label: string;
  value: string;
  primary?: boolean;
  danger?: boolean;
}

export function modalOpen(): boolean {
  return document.querySelector('.modal-backdrop') !== null;
}

/** Generic modal dialog. Resolves with the clicked button's value, or null (Escape). */
export function showModal(opts: { title: string; body: Node | string; buttons: DialogButton[]; width?: number; className?: string }): Promise<string | null> {
  return new Promise((resolve) => {
    const previous = document.activeElement as HTMLElement | null;
    const close = (v: string | null) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      previous?.focus?.();
      resolve(v);
    };
    const buttons = opts.buttons.map((b) =>
      h('button', { class: `btn${b.primary ? ' primary' : ''}${b.danger ? ' danger' : ''}`, onclick: () => close(b.value) }, b.label),
    );
    const body = typeof opts.body === 'string' ? h('p', { class: 'modal-text' }, opts.body) : opts.body;
    const dialog = h(
      'div',
      { class: 'modal ' + (opts.className ?? ''), role: 'dialog', 'aria-modal': 'true', style: opts.width ? { width: `${opts.width}px` } : undefined },
      h('div', { class: 'modal-title' }, opts.title),
      h('div', { class: 'modal-body' }, body),
      h('div', { class: 'modal-buttons' }, ...buttons),
    );
    const backdrop = h('div', { class: 'modal-backdrop' }, dialog);
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop) close(null);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(null);
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLButtonElement)) {
        const primary = opts.buttons.find((b) => b.primary);
        if (primary) {
          e.preventDefault();
          e.stopPropagation();
          close(primary.value);
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    document.body.append(backdrop);
    const focusTarget = dialog.querySelector<HTMLElement>('input, textarea, select') ?? buttons.find((_, i) => opts.buttons[i].primary) ?? buttons[0];
    requestAnimationFrame(() => focusTarget?.focus());
  });
}

export async function alertDialog(title: string, message: string | Node): Promise<void> {
  await showModal({ title, body: message, buttons: [{ label: 'OK', value: 'ok', primary: true }] });
}

export async function confirmDialog(title: string, message: string | Node, okLabel = 'OK', danger = false): Promise<boolean> {
  const v = await showModal({
    title,
    body: message,
    buttons: [
      { label: 'Cancel', value: 'cancel' },
      { label: okLabel, value: 'ok', primary: true, danger },
    ],
  });
  return v === 'ok';
}

export async function promptNumber(title: string, label: string, value: number, min = 0, max = 600): Promise<number | null> {
  const input = h('input', { type: 'number', min: String(min), max: String(max), value: String(value), class: 'input' });
  const v = await showModal({
    title,
    body: h('label', { class: 'field' }, h('span', null, label), input),
    buttons: [
      { label: 'Cancel', value: 'cancel' },
      { label: 'OK', value: 'ok', primary: true },
    ],
  });
  if (v !== 'ok') return null;
  const n = Number(input.value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
}

// ---- toasts -----------------------------------------------------------------------------

let toastHost: HTMLElement | null = null;

export interface ToastHandle {
  close(): void;
  update(message: string): void;
}

export function toast(
  message: string,
  opts: { kind?: 'info' | 'success' | 'error' | 'busy'; timeout?: number; actions?: { label: string; run: () => void }[] } = {},
): ToastHandle {
  toastHost ??= document.body.appendChild(h('div', { class: 'toast-host' }));
  const text = h('span', { class: 'toast-text' }, message);
  const el = h(
    'div',
    { class: `toast ${opts.kind ?? 'info'}` },
    opts.kind === 'busy' ? h('span', { class: 'spinner' }) : null,
    text,
    ...(opts.actions ?? []).map((a) =>
      h('button', {
        class: 'toast-action',
        onclick: () => {
          a.run();
          close();
        },
      }, a.label),
    ),
  );
  toastHost.append(el);
  let timer = 0;
  const close = () => {
    clearTimeout(timer);
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 200);
  };
  const timeout = opts.timeout ?? (opts.kind === 'busy' ? 0 : opts.kind === 'error' ? 8000 : 3500);
  if (timeout > 0) timer = window.setTimeout(close, timeout);
  return { close, update: (m) => (text.textContent = m) };
}
