import { h } from './dom.ts';

export type MenuEntry =
  | '-'
  | {
      label: string;
      shortcut?: string;
      action?: () => void;
      enabled?: boolean;
      checked?: boolean;
      radio?: boolean;
      submenu?: () => MenuEntry[];
    };

export interface MenuDef {
  label: string;
  items: () => MenuEntry[];
}

export interface MenubarOptions {
  /** Shown before the menus (logo). */
  leading?: Node;
  /** Fills the free space after the menus (window title). */
  center?: Node;
  /** Shown at the right end (theme switch, window buttons). */
  trailing?: Node[];
  /**
   * The bar doubles as the window title bar: empty space and non-interactive parts move the
   * window (double-click maximizes); buttons keep working normally.
   */
  dragRegion?: boolean;
}

/** Classic File/Edit/View menu bar (HTML, so it follows the app theme and never steals keys). */
export class Menubar {
  readonly el: HTMLElement;
  private menus: MenuDef[];
  private buttons: HTMLButtonElement[] = [];
  private openIndex = -1;
  private dropdown: HTMLElement | null = null;
  private submenu: HTMLElement | null = null;

  constructor(menus: MenuDef[], opts: MenubarOptions = {}) {
    this.menus = menus;
    this.el = h('nav', { class: 'menubar' + (opts.dragRegion ? ' titlebar' : ''), role: 'menubar', 'data-tauri-drag-region': opts.dragRegion ? 'deep' : undefined });
    if (opts.leading) this.el.append(opts.leading);
    menus.forEach((m, i) => {
      const b = h('button', { class: 'menu-top', role: 'menuitem' }, m.label);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.openIndex === i) this.close();
        else this.open(i);
      });
      b.addEventListener('pointerenter', () => {
        if (this.openIndex >= 0 && this.openIndex !== i) this.open(i);
      });
      this.buttons.push(b);
      this.el.append(b);
    });
    this.el.append(h('div', { class: 'menubar-spacer' }, opts.center ?? null), ...(opts.trailing ?? []));
    document.addEventListener('pointerdown', (e) => {
      if (this.openIndex < 0) return;
      const t = e.target as Node;
      if (!this.el.contains(t) && !this.dropdown?.contains(t) && !this.submenu?.contains(t)) this.close();
    });
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('blur', () => this.close());
  }

  get isOpen(): boolean {
    return this.openIndex >= 0;
  }

  open(i: number): void {
    this.close();
    this.openIndex = i;
    this.buttons[i].classList.add('open');
    const r = this.buttons[i].getBoundingClientRect();
    this.dropdown = this.buildList(this.menus[i].items(), r.left, r.bottom);
    this.focusFirst(this.dropdown);
  }

  close(): void {
    this.dropdown?.remove();
    this.submenu?.remove();
    this.dropdown = this.submenu = null;
    if (this.openIndex >= 0) this.buttons[this.openIndex].classList.remove('open');
    this.openIndex = -1;
  }

  private buildList(entries: MenuEntry[], left: number, top: number, isSub = false): HTMLElement {
    const list = h('div', { class: 'menu-list' + (isSub ? ' sub' : ''), role: 'menu' });
    for (const e of entries) {
      if (e === '-') {
        list.append(h('div', { class: 'menu-sep' }));
        continue;
      }
      const enabled = e.enabled !== false;
      const item = h(
        'button',
        { class: 'menu-item' + (enabled ? '' : ' disabled'), role: 'menuitem', tabindex: '-1', disabled: !enabled },
        h('span', { class: 'menu-check' }, e.checked ? (e.radio ? '●' : '✓') : ''),
        h('span', { class: 'menu-label' }, e.label),
        h('span', { class: 'menu-shortcut' }, e.submenu ? '›' : e.shortcut ?? ''),
      );
      if (e.submenu) {
        const open = () => {
          this.submenu?.remove();
          const r = item.getBoundingClientRect();
          this.submenu = this.buildList(e.submenu!(), r.right - 4, r.top - 5, true);
        };
        item.addEventListener('pointerenter', open);
        item.addEventListener('click', open);
        item.dataset.sub = '1';
      } else {
        item.addEventListener('pointerenter', () => {
          if (!isSub) {
            this.submenu?.remove();
            this.submenu = null;
          }
        });
        item.addEventListener('click', () => {
          if (!enabled) return;
          this.close();
          e.action?.();
        });
      }
      list.append(item);
    }
    document.body.append(list);
    const maxLeft = window.innerWidth - list.offsetWidth - 4;
    const maxTop = window.innerHeight - list.offsetHeight - 4;
    list.style.left = `${Math.max(0, Math.min(left, maxLeft))}px`;
    list.style.top = `${Math.max(0, Math.min(top, maxTop))}px`;
    return list;
  }

  private focusFirst(list: HTMLElement): void {
    list.querySelector<HTMLElement>('.menu-item:not(.disabled)')?.focus();
  }

  private onKey(e: KeyboardEvent): void {
    if (this.openIndex < 0) {
      // Alt+F / Alt+E / ... open the matching menu.
      if (e.altKey && !e.ctrlKey && e.key.length === 1) {
        const i = this.menus.findIndex((m) => m.label[0].toLowerCase() === e.key.toLowerCase());
        if (i >= 0) {
          e.preventDefault();
          e.stopPropagation();
          this.open(i);
        }
      }
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const list = active?.closest('.menu-list') as HTMLElement | null;
    const items = list ? [...list.querySelectorAll<HTMLElement>('.menu-item:not(.disabled)')] : [];
    const idx = active ? items.indexOf(active) : -1;
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    switch (e.key) {
      case 'Escape':
        stop();
        if (list?.classList.contains('sub')) {
          this.submenu?.remove();
          this.submenu = null;
          if (this.dropdown) this.focusFirst(this.dropdown);
        } else this.close();
        break;
      case 'ArrowDown':
        stop();
        items[(idx + 1) % items.length]?.focus();
        break;
      case 'ArrowUp':
        stop();
        items[(idx - 1 + items.length) % items.length]?.focus();
        break;
      case 'ArrowRight':
        stop();
        if (active?.dataset.sub) {
          active.click();
          if (this.submenu) this.focusFirst(this.submenu);
        } else this.open((this.openIndex + 1) % this.menus.length);
        break;
      case 'ArrowLeft':
        stop();
        if (list?.classList.contains('sub')) {
          this.submenu?.remove();
          this.submenu = null;
          if (this.dropdown) this.focusFirst(this.dropdown);
        } else this.open((this.openIndex - 1 + this.menus.length) % this.menus.length);
        break;
      case 'Enter':
      case ' ':
        stop();
        active?.click();
        break;
      default:
        if (!e.ctrlKey && !e.altKey && e.key.length === 1) stop();
    }
  }
}
