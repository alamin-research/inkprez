import pkg from '../../package.json';
import { Deck, type DeckChange, type UndoResult } from '../core/deck.ts';
import { computeFrames, detectNotesMode, frameRange, itemsOf, notesRegion, slideRegion, visibleItems } from '../core/frames.ts';
import { legacySidecarPathFor, parseSidecar, serializeDeck, sidecarPathFor, type SidecarInfo } from '../core/sidecar.ts';
import type { AudienceView, PresenterMessage, SyncMessage } from '../core/sync.ts';
import { TEXT_FONT_URL } from '../core/text.ts';
import type { BlankPattern, NotesMode, NotesSetting, OwnedItem, PointerMode, PointerState, Rect, ScreenMode, Slide, ToolId } from '../core/types.ts';
import { basename, clamp, dirname, formatDuration, stripExtension } from '../core/util.ts';
import { exportAnnotatedPdf } from '../export/pdf-export.ts';
import { ToolController, isPointerTool, type ToolHost } from '../ink/tools.ts';
import { MediaIndex } from '../pdf/media.ts';
import { PdfDoc, type PdfLink } from '../pdf/pdfdoc.ts';
import type { DisplayInfo, FileStat, Platform } from '../platform/platform.ts';
import { alertDialog, confirmDialog, modalOpen, promptNumber, toast } from '../ui/dialogs.ts';
import { h, isTextInput } from '../ui/dom.ts';
import { icons } from '../ui/icons.ts';
import { Menubar, type MenuDef, type MenuEntry } from '../ui/menubar.ts';
import { Overview } from '../ui/overview.ts';
import {
  AUDIENCE_IN_WINDOW,
  DEFAULT_SETTINGS,
  LASER_SIZES,
  SIZE_PRESETS,
  clampPointer,
  loadSettings,
  saveSettings,
  styleKeyFor,
  type NumericPointerKey,
  type PointerSettings,
  type Settings,
  type Handedness,
  type Theme,
} from '../ui/settings.ts';
import { SlideView, type SlideContent } from '../ui/slide-view.ts';
import { THEME_BACKGROUND, applyTheme } from '../ui/theme.ts';
import { Timer } from '../ui/timer.ts';
import { Toolbar, type ToolbarState } from '../ui/toolbar.ts';
import { titlebarButton, windowControls } from '../ui/window-controls.ts';
import { exportOptionsDialog, pointerSettingsDialog, showAbout, showShortcuts } from './app-dialogs.ts';
import { PresenterVideos } from './presenter-video.ts';

export const APP_VERSION: string = pkg.version;

export interface KeyInfo {
  key: string;
  code: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

export function keyInfo(e: KeyboardEvent): KeyInfo {
  return { key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey };
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/\//g, '\\').toLowerCase();
  return norm(a) === norm(b);
}

const TOOL_KEYS: Record<string, ToolId> = {
  v: 'select',
  p: 'pen',
  h: 'highlighter',
  e: 'eraser',
  t: 'text',
  l: 'line',
  a: 'arrow',
  r: 'rect',
  o: 'ellipse',
  k: 'laser',
  m: 'magnifier',
  s: 'blur',
};

/** Width of the audience slide in pixels assumed until the audience window reports its size. */
const DEFAULT_AUDIENCE_WIDTH = 1920;

/** The presenter window: current slide with annotation tools, next slide, notes, timer. */
export class PresenterApp {
  private readonly p: Platform;
  private readonly s: Settings;

  // document
  private doc: PdfDoc | null = null;
  private docVersion = 0;
  private pdfPath: string | null = null;
  private pdfBytes: Uint8Array | null = null;
  private pdfStat: FileStat | null = null;
  private pendingStat: FileStat | null = null;
  private reloading = false;
  private reloadPoll = 0;
  private deck: Deck | null = null;
  private unsubscribeDeck: (() => void) | null = null;
  private frameOf: number[] = [];
  private notesKeys: (string | null)[] | null = null;
  private index = 0;
  private notesSetting: NotesSetting = 'auto';
  private notesMode: NotesMode = 'none';
  private links: PdfLink[] = [];
  private backStack: number[] = [];
  private fontBytes: Uint8Array | null = null;
  /** Videos in the PDF, read page by page. */
  private media: MediaIndex | null = null;

  // presentation
  private presenting = false;
  private audienceLabel = '';
  /** Where the open audience view is: a display id or AUDIENCE_IN_WINDOW. */
  private audienceOn = AUDIENCE_IN_WINDOW;
  private screen: ScreenMode = 'normal';
  private frozen = false;
  private readonly timer = new Timer();
  private displays: DisplayInfo[] = [];
  /** The PDF manual installed with the app (Help menu). */
  private manualFile: string | null = null;

  // saving
  private sidecarPath: string | null = null;
  private sidecarExists = false;
  private savedRevision = 0;
  private saveTimer = 0;
  private saveChain: Promise<boolean> = Promise.resolve(true);
  private saveState: 'saved' | 'dirty' | 'saving' | 'error' = 'saved';
  private saveErrorShown = false;

  // input
  private jumpBuffer = '';
  private jumpTimer = 0;
  private wheelAccum = 0;
  private wheelLock = 0;
  private pointerWheelAccum = 0;
  /** Slide width in pixels on the audience screen (reported by the audience window). */
  private audienceSlidePx: number | null = null;

  // UI
  private readonly current: SlideView;
  private readonly nextView: SlideView;
  private readonly notesView: SlideView;
  private readonly notesText: HTMLTextAreaElement;
  private readonly tools: ToolController;
  private readonly videos: PresenterVideos;
  private readonly toolbar: Toolbar;
  private readonly menubar: Menubar;
  private readonly overview: Overview;
  private readonly root: HTMLElement;
  private readonly welcome: HTMLElement;
  private readonly recentList: HTMLElement;
  private readonly badges: HTMLElement;
  private readonly nextCaption: HTMLElement;
  private readonly nextEnd: HTMLElement;
  private readonly notesPanel: HTMLElement;
  private readonly side: HTMLElement;
  private readonly st: Record<'counter' | 'frame' | 'elapsed' | 'target' | 'clock' | 'save' | 'audience' | 'jump', HTMLElement>;
  private readonly timerBtn: HTMLButtonElement;
  private readonly titleText: HTMLElement;
  private readonly themeBtn: HTMLButtonElement;

  constructor(platform: Platform, mount: HTMLElement) {
    this.p = platform;
    this.s = loadSettings();
    applyTheme(this.s.theme);

    this.current = new SlideView({ className: 'current', padding: 12, priority: 10, holdPrevious: 120 });
    this.nextView = new SlideView({ className: 'next', padding: 6, priority: 6 });
    this.notesView = new SlideView({ className: 'notes-pdf', padding: 4, priority: 7 });
    this.tools = new ToolController(this.makeToolHost());
    this.videos = new PresenterVideos({
      platform: this.p,
      view: this.current,
      pdfPath: () => this.pdfPath,
      media: () => this.media,
      currentPage: () => {
        const slide = this.currentSlide();
        return this.doc && slide?.source.kind === 'pdf' ? slide.source.page : null;
      },
      presenting: () => this.presenting,
      audienceLive: () => this.presenting && !this.frozen && this.screen === 'normal',
      sendAudience: (msg) => this.sendAudience(msg),
      syncAudience: () => this.syncAudience(),
      changed: () => {},
    });
    this.overview = new Overview({
      doc: () => this.doc,
      count: () => this.deck?.length ?? 0,
      contentFor: (i) => this.contentFor(i),
      caption: (i) => this.caption(i),
      currentIndex: () => this.index,
      frameStart: (i) => i === 0 || this.frameOf[i - 1] !== this.frameOf[i],
      goto: (i) => this.goto(i, true),
    });
    this.toolbar = new Toolbar({
      settings: () => this.s,
      state: () => this.toolbarState(),
      setTool: (t) => this.setTool(t),
      setColor: (c) => this.setColor(c),
      setSize: (f) => this.setSize(f),
      setPointer: (key, value) => this.setPointerSetting(key, value),
      openPointerSettings: () => void this.openPointerSettings(),
      toggleFill: () => this.toggleSetting('fillShapes'),
      setEraserMode: (m) => {
        this.s.eraserMode = m;
        this.persist();
        this.toolbar.sync();
      },
      undo: () => this.undo(),
      redo: () => this.redo(),
      clearSlide: () => this.clearSlide(),
      insertWhiteboard: () => this.insertWhiteboard(),
      openOverview: () => this.overview.open(),
      setScreen: (m) => this.setScreen(m),
      toggleFreeze: () => this.toggleFreeze(),
      togglePresentation: () => void this.togglePresentation(),
      chooseDisplay: (choice) => void this.chooseAudienceDisplay(choice),
      refreshDisplays: () => void this.refreshDisplays(),
    });
    // Menu bar = title bar: logo, menus, document title (drag area), theme switch, window buttons.
    const brand = h('div', { class: 'brand' }, h('img', { src: 'logo.svg', alt: '', draggable: 'false' }), h('span', null, 'inkPrez'));
    this.titleText = h('div', { class: 'titlebar-title' });
    this.themeBtn = titlebarButton('tb-theme', '', '', () => this.setTheme(this.s.theme === 'light' ? 'dark' : 'light'));
    const frame = this.p.windowFrame;
    this.menubar = new Menubar(this.menuDefs(), {
      leading: brand,
      center: this.titleText,
      trailing: [this.themeBtn, ...(frame ? [windowControls(frame, () => void this.p.requestClose())] : [])],
      dragRegion: !!frame,
    });
    this.updateThemeButton();

    // ---- layout ----
    this.badges = h('div', { class: 'stage-badges' });
    const stage = h('section', { class: 'stage' }, this.current.el, this.badges);
    this.nextCaption = h('span', { class: 'panel-sub' });
    this.nextEnd = h('div', { class: 'next-end' }, 'End of presentation');
    const nextPanel = h(
      'div',
      { class: 'panel next-panel' },
      h('div', { class: 'panel-title' }, h('span', null, 'Next'), this.nextCaption),
      h('div', { class: 'next-host', onclick: () => this.next() }, this.nextView.el, this.nextEnd),
    );
    this.notesText = h('textarea', { class: 'notes-text', placeholder: 'Notes for this slide… (saved with the annotations)', spellcheck: true });
    this.notesText.addEventListener('input', () => {
      const slide = this.currentSlide();
      if (slide && this.deck) this.deck.setNotes(slide.id, this.notesText.value);
    });
    this.notesText.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.notesText.blur();
    });
    this.notesPanel = h(
      'div',
      { class: 'panel notes-panel' },
      h('div', { class: 'panel-title' }, h('span', null, 'Notes')),
      h('div', { class: 'notes-pdf-host' }, this.notesView.el),
      this.notesText,
    );
    const hSplit = h('div', { class: 'splitter horizontal', title: 'Drag to resize' });
    this.side = h('aside', { class: 'side' }, nextPanel, hSplit, this.notesPanel);
    const vSplit = h('div', { class: 'splitter vertical', title: 'Drag to resize' });

    this.recentList = h('div', { class: 'recent' });
    this.welcome = h(
      'div',
      { class: 'welcome' },
      h('img', { class: 'welcome-logo', src: 'logo.svg', alt: '' }),
      h('h1', null, 'inkPrez'),
      h('p', { class: 'tagline' }, 'Present LaTeX Beamer slides on two screens and annotate them live.'),
      h('div', { class: 'welcome-actions' }, h('button', { class: 'btn primary big', onclick: () => void this.openPdf() }, h('span', { html: icons.open }), 'Open PDF…')),
      this.recentList,
      h('p', { class: 'hint' }, 'or drop a PDF anywhere in this window · F1 shows all keyboard shortcuts'),
    );
    const workspace = h('main', { class: 'workspace' }, stage, vSplit, this.side, this.welcome);

    this.st = {
      counter: h('button', { class: 'st-counter', title: 'Slide overview (G)', onclick: () => this.overview.open() }),
      frame: h('span', { class: 'st-frame' }),
      jump: h('span', { class: 'st-jump' }),
      elapsed: h('span', { class: 'st-elapsed' }),
      target: h('span', { class: 'st-target' }),
      clock: h('span', { class: 'st-clock' }),
      save: h('span', { class: 'st-save' }),
      audience: h('button', { class: 'st-audience', onclick: () => void this.togglePresentation() }),
    };
    this.timerBtn = h('button', { class: 'st-icon', title: 'Start / pause timer (F9)', onclick: () => this.toggleTimer() });
    const navBtn = (icon: string, title: string, fn: () => void) => h('button', { class: 'st-icon', title, html: icon, onclick: fn });
    const status = h(
      'footer',
      { class: 'statusbar' },
      h('div', { class: 'st-group' }, navBtn(icons.prev, 'Previous (←)', () => this.prev()), this.st.counter, navBtn(icons.next, 'Next (→)', () => this.next()), this.st.frame, this.st.jump),
      h(
        'div',
        { class: 'st-group timer' },
        h('span', { class: 'st-label' }, 'Time'),
        this.st.elapsed,
        this.st.target,
        this.timerBtn,
        navBtn(icons.reset, 'Reset timer (Shift+F9)', () => {
          this.timer.reset();
          this.tick();
        }),
      ),
      h('div', { class: 'st-group' }, h('span', { class: 'st-label' }, 'Clock'), this.st.clock),
      h('div', { class: 'st-spacer' }),
      h('div', { class: 'st-group' }, this.st.save),
      h('div', { class: 'st-group' }, this.st.audience),
    );

    this.root = h('div', { class: 'app presenter' }, this.menubar.el, this.toolbar.el, workspace, status);
    mount.append(this.root);
    this.applyLayoutSettings();
    this.wireSplitters(vSplit, hSplit);
    this.wireInput();
    this.current.onLayout = () => this.tools.relayout();
    setInterval(() => this.tick(), 250);
    this.renderAll();
  }

  // =====================================================================================
  // startup / platform events
  // =====================================================================================

  async init(): Promise<void> {
    this.p.onMessage((m) => this.onMessage(m));
    // Closing the audience window by any means (F5, menu, its own close button) ends the talk.
    this.p.onAudienceClosed(() => this.endPresentation());
    void this.p.manualPath().then(
      (m) => (this.manualFile = m),
      () => {},
    );
    this.p.onFileDrop((paths) => void this.onDrop(paths));
    this.p.onCloseRequested(() => this.beforeClose());
    void this.refreshDisplays();
    const startup = await this.p.startupFile().catch(() => null);
    if (startup) await this.openPdf(startup);
  }

  private async beforeClose(): Promise<boolean> {
    this.tools.finishInteraction();
    const ok = await this.flushSave();
    if (!ok) {
      const close = await confirmDialog('Annotations not saved', 'The latest annotations could not be saved. Close anyway and lose them?', 'Close anyway', true);
      if (!close) return false;
    }
    await this.p.closeAudience().catch(() => {});
    this.persist();
    return true;
  }

  private async onDrop(paths: string[]): Promise<void> {
    const pdf = paths.find((p) => p.toLowerCase().endsWith('.pdf'));
    const json = paths.find((p) => p.toLowerCase().endsWith('.json'));
    if (pdf) await this.openPdf(pdf);
    else if (json && this.doc) await this.loadAnnotationsFrom(json);
  }

  private onMessage(msg: SyncMessage): void {
    switch (msg.t) {
      case 'hello':
        this.presenting = true;
        this.sendDoc();
        this.syncAudience(true);
        this.videos.resync();
        this.updateStatus();
        this.toolbar.sync();
        break;
      case 'key':
        if (!modalOpen() && !this.overview.isOpen) this.handleKey(msg);
        break;
      case 'wheel':
        this.wheelNav(msg.dy);
        break;
      case 'metrics':
        if (msg.slideWidthPx > 0 && msg.slideWidthPx !== this.audienceSlidePx) {
          this.audienceSlidePx = msg.slideWidthPx;
          this.tools.pointerStyleChanged();
        }
        break;
      case 'videoEvent':
        this.videos.audienceEvent(msg);
        break;
    }
  }

  private async refreshDisplays(): Promise<void> {
    this.displays = await this.p.listDisplays().catch(() => []);
    this.toolbar?.sync();
  }

  // =====================================================================================
  // documents
  // =====================================================================================

  async openPdf(path?: string | null): Promise<void> {
    if (!path) {
      path = await this.p.openFileDialog({
        title: 'Open PDF',
        filters: [{ name: 'PDF documents', extensions: ['pdf'] }],
        defaultPath: this.pdfPath ? dirname(this.pdfPath) : undefined,
      });
      if (!path) return;
    }
    const busy = toast(`Opening ${basename(path)}…`, { kind: 'busy' });
    try {
      this.tools.finishInteraction();
      await this.flushSave();
      const bytes = await this.p.readFile(path);
      const doc = await PdfDoc.load(bytes);
      const stat = await this.p.stat(path).catch(() => null);
      await this.setDocument(path, bytes, doc, stat);
      this.addRecent(path);
    } catch (e) {
      await alertDialog('Could not open the PDF', `${basename(path)}: ${errorText(e)}`);
    } finally {
      busy.close();
    }
  }

  private async setDocument(path: string, bytes: Uint8Array, doc: PdfDoc, stat: FileStat | null): Promise<void> {
    const sidecar = sidecarPathFor(path);
    let loadedSidecar = sidecar;
    let text: string | null = null;
    try {
      text = await this.p.readTextFile(sidecar);
    } catch {
      text = null;
    }
    if (text === null) {
      loadedSidecar = legacySidecarPathFor(path);
      try {
        text = await this.p.readTextFile(loadedSidecar);
      } catch {
        text = null;
      }
    }
    let slides: Slide[] | null = null;
    let notesSetting: NotesSetting = this.s.notesDefault;
    const warnings: string[] = [];
    let resave = text !== null && loadedSidecar !== sidecar;
    if (text !== null) {
      try {
        const r = parseSidecar(text, doc.numPages, doc.fingerprint);
        slides = r.slides;
        if (r.notesMode) notesSetting = r.notesMode;
        warnings.push(...r.warnings);
        resave ||= r.warnings.length > 0;
        if (r.lossy) await this.p.writeTextFile(loadedSidecar + '.bak', text).catch(() => {});
      } catch (e) {
        await this.p.writeTextFile(loadedSidecar + '.bak', text).catch(() => {});
        warnings.push(`The annotation file could not be read (${errorText(e)}). A copy was kept as ${basename(loadedSidecar)}.bak.`);
      }
    }

    this.closeDocState();
    this.doc = doc;
    this.docVersion++;
    this.pdfPath = path;
    this.pdfBytes = bytes;
    this.media = new MediaIndex(doc, bytes);
    this.pdfStat = stat;
    this.pendingStat = null;
    this.attachDeck(slides ? new Deck(slides) : Deck.forPdf(doc.numPages));
    this.sidecarPath = sidecar;
    this.sidecarExists = text !== null;
    this.savedRevision = resave ? -1 : this.deck!.revision;
    this.saveState = 'saved';
    this.notesSetting = notesSetting;
    this.index = 0;
    for (const v of [this.current, this.nextView, this.notesView]) v.setDoc(doc);
    this.applyNotesMode();
    this.renderAll();
    this.sendDoc();
    this.syncAudience(true);
    this.startReloadPolling();
    if (resave) this.scheduleSave();
    if (warnings.length) toast(warnings.join(' '), { kind: 'error', timeout: 12000 });
  }

  private attachDeck(deck: Deck): void {
    this.unsubscribeDeck?.();
    this.deck = deck;
    this.unsubscribeDeck = deck.onChange((c) => this.onDeckChange(c));
    this.recomputeFrames();
  }

  private closeDocState(): void {
    this.tools.finishInteraction();
    this.unsubscribeDeck?.();
    this.unsubscribeDeck = null;
    const old = this.doc;
    this.doc = null;
    this.deck = null;
    for (const v of [this.current, this.nextView, this.notesView]) v.setDoc(null);
    old?.destroy();
    this.media?.destroy();
    this.media = null;
    this.videos.update();
    this.links = [];
    this.backStack = [];
    this.notesKeys = null;
  }

  async closePdf(): Promise<void> {
    this.tools.finishInteraction();
    await this.flushSave();
    clearInterval(this.reloadPoll);
    if (this.presenting) await this.stopPresentation();
    this.closeDocState();
    this.pdfPath = this.pdfBytes = this.sidecarPath = null;
    this.renderAll();
  }

  /** Re-read the PDF from disk (after recompiling), keeping annotations by page number. */
  async reloadPdf(auto: boolean): Promise<void> {
    const path = this.pdfPath;
    if (!path || !this.deck || !this.doc || this.reloading) return;
    this.reloading = true;
    try {
      const bytes = await this.p.readFile(path);
      const doc = await PdfDoc.load(bytes);
      const stat = await this.p.stat(path).catch(() => null);
      this.tools.finishInteraction();
      const snapshot = serializeDeck(this.deck.slides, this.sidecarInfo());
      const r = parseSidecar(snapshot, doc.numPages, doc.fingerprint);
      // Annotations on pages that no longer exist would be lost with the next save: keep a copy.
      let backup = '';
      if (r.lossy && this.sidecarPath) {
        const bak = this.sidecarPath + '.bak';
        backup = await this.p.writeTextFile(bak, snapshot).then(
          () => bak,
          () => '',
        );
      }
      const keep = this.index;
      const old = this.doc;
      const oldMedia = this.media;
      this.doc = doc;
      this.docVersion++;
      this.pdfBytes = bytes;
      this.media = new MediaIndex(doc, bytes);
      this.pdfStat = stat;
      this.pendingStat = null;
      this.attachDeck(new Deck(r.slides));
      this.savedRevision = -1;
      for (const v of [this.current, this.nextView, this.notesView]) v.setDoc(doc);
      old.destroy();
      this.videos.update();
      oldMedia?.destroy();
      this.links = [];
      this.applyNotesMode();
      this.index = clamp(keep, 0, this.deck!.length - 1);
      this.renderAll();
      this.sendDoc();
      this.syncAudience(true);
      this.scheduleSave();
      toast(`Reloaded ${basename(path)} (${doc.numPages} pages)`, { timeout: 2500 });
      if (r.lossy) {
        const kept = backup ? ` The previous annotations were kept in ${basename(backup)}.` : '';
        toast(r.warnings.join(' ') + kept, { kind: 'error', timeout: 12000 });
      }
    } catch (e) {
      if (!auto) await alertDialog('Could not reload the PDF', errorText(e));
    } finally {
      this.reloading = false;
    }
  }

  /** Watch the PDF for changes (e.g. LaTeX recompiles) and reload once it is stable. */
  private startReloadPolling(): void {
    clearInterval(this.reloadPoll);
    if (this.p.kind !== 'tauri') return;
    this.reloadPoll = window.setInterval(async () => {
      const path = this.pdfPath;
      if (!this.s.autoReload || !path || this.reloading) return;
      const st = await this.p.stat(path).catch(() => null);
      if (!st || path !== this.pdfPath) return;
      const base = this.pdfStat;
      if (base && st.modified === base.modified && st.size === base.size) {
        this.pendingStat = null;
        return;
      }
      const pend = this.pendingStat;
      if (pend && pend.modified === st.modified && pend.size === st.size) {
        this.pendingStat = null;
        await this.reloadPdf(true);
      } else {
        this.pendingStat = st;
      }
    }, 900);
  }

  private addRecent(path: string): void {
    this.s.recent = [path, ...this.s.recent.filter((r) => !samePath(r, path))].slice(0, 10);
    this.persist();
  }

  // =====================================================================================
  // annotations file (sidecar)
  // =====================================================================================

  private sidecarInfo(): SidecarInfo {
    return {
      generator: `inkPrez ${APP_VERSION}`,
      pdfFile: basename(this.pdfPath ?? 'document.pdf'),
      pages: this.doc?.numPages ?? 0,
      fingerprint: this.doc?.fingerprint ?? null,
      labels: this.doc?.labels ?? null,
      notesMode: this.notesSetting,
    };
  }

  /** Nothing worth an annotation file (no ink, notes, whiteboards or layout choice). */
  private deckIsEmpty(): boolean {
    if (this.notesSetting !== 'auto') return false;
    return !this.deck || this.deck.slides.every((s) => s.source.kind === 'pdf' && !s.items.length && !s.notes);
  }

  private scheduleSave(): void {
    if (!this.deck) return;
    if (this.deck.revision !== this.savedRevision) this.saveState = 'dirty';
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.saveNow(), 1200);
    this.updateSaveStatus();
  }

  private saveNow(force = false): Promise<boolean> {
    clearTimeout(this.saveTimer);
    this.saveChain = this.saveChain.then(() => this.writeSidecar(force));
    return this.saveChain;
  }

  private flushSave(): Promise<boolean> {
    return this.deck ? this.saveNow() : Promise.resolve(true);
  }

  private async writeSidecar(force: boolean): Promise<boolean> {
    const deck = this.deck;
    const path = this.sidecarPath;
    if (!deck || !this.doc || !path) return true;
    const rev = deck.revision;
    const finish = (state: typeof this.saveState) => {
      this.saveState = state;
      this.updateSaveStatus();
      this.updateTitle();
    };
    if (!force && rev === this.savedRevision) {
      finish('saved');
      return true;
    }
    if (!force && !this.sidecarExists && this.deckIsEmpty()) {
      this.savedRevision = rev;
      finish('saved');
      return true;
    }
    finish('saving');
    try {
      await this.p.writeTextFile(path, serializeDeck(deck.slides, this.sidecarInfo()));
      this.sidecarExists = true;
      this.saveErrorShown = false;
      if (this.deck === deck) this.savedRevision = rev;
      finish(this.deck === deck && deck.revision !== rev ? 'dirty' : 'saved');
      return true;
    } catch (e) {
      finish('error');
      if (!this.saveErrorShown) {
        this.saveErrorShown = true;
        toast(`Could not save annotations to ${basename(path)}: ${errorText(e)}. Use File → Save Annotations As…`, { kind: 'error', timeout: 10000 });
      }
      return false;
    }
  }

  private async saveAnnotationsAs(): Promise<void> {
    if (!this.doc) return;
    const out = await this.p.saveFileDialog({
      title: 'Save Annotations As',
      defaultPath: this.sidecarPath ?? undefined,
      filters: [{ name: 'inkPrez annotations', extensions: ['json'] }],
    });
    if (!out) return;
    this.sidecarPath = out;
    this.sidecarExists = false;
    if (await this.saveNow(true)) toast(`Annotations saved to ${basename(out)}; further changes are saved there automatically.`, { kind: 'success' });
  }

  private async loadAnnotationsFrom(file?: string): Promise<void> {
    const doc = this.doc;
    if (!doc) return;
    file ??= (await this.p.openFileDialog({
      title: 'Load Annotations',
      filters: [{ name: 'inkPrez annotations', extensions: ['json'] }],
      defaultPath: this.pdfPath ? dirname(this.pdfPath) : undefined,
    })) ?? undefined;
    if (!file) return;
    try {
      const text = await this.p.readTextFile(file);
      if (text === null) throw new Error('file not found');
      const r = parseSidecar(text, doc.numPages, doc.fingerprint);
      if (!this.deckIsEmpty()) {
        const ok = await confirmDialog('Replace the current annotations?', `The annotations shown now will be replaced by those in ${basename(file)}.`, 'Replace');
        if (!ok) return;
      }
      await this.flushSave();
      this.tools.finishInteraction();
      this.attachDeck(new Deck(r.slides));
      this.sidecarPath = file;
      this.sidecarExists = true;
      this.savedRevision = this.deck!.revision;
      if (r.notesMode) this.notesSetting = r.notesMode;
      this.applyNotesMode();
      this.index = 0;
      this.renderAll();
      toast(`Loaded annotations from ${basename(file)}; changes are saved there.`, { kind: 'success' });
      if (r.warnings.length) toast(r.warnings.join(' '), { kind: 'error', timeout: 10000 });
    } catch (e) {
      await alertDialog('Could not load annotations', errorText(e));
    }
  }

  // =====================================================================================
  // export
  // =====================================================================================

  private async loadFontBytes(): Promise<Uint8Array | null> {
    if (this.fontBytes) return this.fontBytes;
    try {
      const res = await fetch(TEXT_FONT_URL);
      if (res.ok) this.fontBytes = new Uint8Array(await res.arrayBuffer());
    } catch {
      /* text items will be skipped with a warning */
    }
    return this.fontBytes;
  }

  private async exportPdf(): Promise<void> {
    const doc = this.doc;
    const deck = this.deck;
    if (!doc || !deck || !this.pdfBytes) return;
    this.tools.finishInteraction();
    const whiteboards = deck.slides.filter((s) => s.source.kind === 'blank').length;
    const noted = deck.slides.filter((s) => s.notes.trim()).length;
    const hasOverlays = this.frameOf.length > 0 && (this.frameOf.at(-1) ?? 0) + 1 < deck.length;
    const opts = await exportOptionsDialog(this.s.export, { notesMode: this.notesMode, whiteboards, notedSlides: noted, hasOverlays });
    if (!opts) return;
    this.s.export = opts;
    this.persist();
    const base = this.pdfPath ? stripExtension(this.pdfPath) : 'presentation';
    const out = await this.p.saveFileDialog({
      title: 'Save PDF with Annotations',
      defaultPath: base + (opts.handout ? '_handout.pdf' : '_annotated.pdf'),
      filters: [{ name: 'PDF documents', extensions: ['pdf'] }],
    });
    if (!out) return;
    if (this.pdfPath && samePath(out, this.pdfPath)) {
      const ok = await confirmDialog(
        'Overwrite the original PDF?',
        'The annotations would become a permanent part of the slides, and they would be drawn twice when the PDF is opened again with its annotation file. Saving to a new file is recommended.',
        'Overwrite',
        true,
      );
      if (!ok) return;
    }
    const busy = toast('Writing the annotated PDF…', { kind: 'busy' });
    try {
      const res = await exportAnnotatedPdf({
        pdfBytes: this.pdfBytes,
        slides: deck.slides,
        frameOf: this.frameOf,
        notesMode: this.notesMode,
        geometry: doc.pages,
        labels: doc.labels,
        fontBytes: await this.loadFontBytes(),
        options: opts,
        producer: `inkPrez ${APP_VERSION}`,
      });
      await this.p.writeFile(out, res.bytes);
      busy.close();
      const actions = this.p.kind === 'tauri'
        ? [
            { label: 'Open', run: () => void this.p.openExternal(out) },
            { label: 'Show in folder', run: () => void this.p.revealInFolder(out) },
          ]
        : [];
      toast(`Saved ${basename(out)} — ${res.pageCount} pages, ${res.annotatedPages} annotated.`, { kind: 'success', timeout: 9000, actions });
      for (const w of res.warnings) toast(w, { kind: 'error' });
    } catch (e) {
      busy.close();
      await alertDialog('Could not save the annotated PDF', errorText(e));
    }
  }

  // =====================================================================================
  // deck / frames / content
  // =====================================================================================

  private currentSlide(): Slide | null {
    return this.deck?.slides[this.index] ?? null;
  }

  private onDeckChange(c: DeckChange): void {
    if (c.structural) {
      this.recomputeFrames();
      this.index = clamp(this.index, 0, Math.max(0, (this.deck?.length ?? 1) - 1));
      this.renderAll();
    } else if (!c.notesOnly) {
      this.refreshItems();
    }
    this.scheduleSave();
    this.toolbar.sync();
    this.updateTitle();
  }

  private recomputeFrames(): void {
    if (!this.deck) {
      this.frameOf = [];
      return;
    }
    const keys = this.notesMode === 'none' ? (this.doc?.labels ?? null) : this.notesKeys;
    this.frameOf = computeFrames(this.deck.slides, keys);
  }

  private applyNotesMode(): void {
    if (!this.doc) return;
    this.notesMode = this.notesSetting === 'auto' ? detectNotesMode(this.doc.pages) : this.notesSetting;
    this.notesKeys = null;
    this.recomputeFrames();
    if (this.notesMode !== 'none') void this.computeNotesKeys();
  }

  /**
   * With pgfpages ("notes on second screen") beamer's page labels are unreliable. Overlays of
   * one frame share the same notes text, so group pages by the notes-half text minus the
   * words of the slide half (the notes page repeats the slide as a miniature).
   */
  private async computeNotesKeys(): Promise<void> {
    const doc = this.doc;
    const mode = this.notesMode;
    if (!doc || mode === 'none') return;
    const keys: (string | null)[] = [];
    for (let i = 0; i < doc.numPages; i++) {
      const pg = doc.pages[i];
      const regions = [slideRegion(pg.width, pg.height, mode), notesRegion(pg.width, pg.height, mode)!];
      const [slideWords, noteWords] = await doc.wordsIn(i, regions).catch(() => [[], []] as string[][]);
      if (this.doc !== doc || this.notesMode !== mode) return;
      const counts = new Map<string, number>();
      for (const w of slideWords) counts.set(w, (counts.get(w) ?? 0) + 1);
      const rest = noteWords.filter((w) => {
        const n = counts.get(w) ?? 0;
        if (n > 0) counts.set(w, n - 1);
        return n === 0;
      });
      keys.push(rest.length ? rest.join(' ') : null);
    }
    this.notesKeys = keys;
    this.recomputeFrames();
    this.refreshItems();
    this.updateStatus();
  }

  private regionFor(slide: Slide): Rect {
    if (slide.source.kind === 'blank') return { x: 0, y: 0, w: slide.source.width, h: slide.source.height };
    const pg = this.doc!.pages[slide.source.page];
    return slideRegion(pg.width, pg.height, this.notesMode);
  }

  private visibleOwned(i: number): OwnedItem[] {
    return this.deck ? visibleItems(this.deck.slides, this.frameOf, i, this.s.carryOverlays) : [];
  }

  private contentFor(i: number): SlideContent {
    const slide = this.deck!.slides[i];
    const items = this.visibleOwned(i)
      .filter((o) => !this.tools.hidden.has(o.item.id))
      .map((o) => o.item);
    return { source: slide.source, region: this.regionFor(slide), items };
  }

  private notesContentFor(i: number): SlideContent | null {
    const slide = this.deck?.slides[i];
    if (!slide || slide.source.kind !== 'pdf' || this.notesMode === 'none') return null;
    const pg = this.doc!.pages[slide.source.page];
    return { source: slide.source, region: notesRegion(pg.width, pg.height, this.notesMode)!, items: [] };
  }

  private caption(i: number): string {
    const slide = this.deck!.slides[i];
    if (slide.source.kind === 'blank') return `${i + 1} · whiteboard`;
    const label = this.doc?.labels?.[slide.source.page];
    return label && label !== String(i + 1) ? `${i + 1} · ${label}` : String(i + 1);
  }

  // =====================================================================================
  // rendering
  // =====================================================================================

  private renderAll(): void {
    const deck = this.deck;
    const hasDoc = !!(deck && this.doc);
    this.root.classList.toggle('no-doc', !hasDoc);
    if (!deck || !this.doc) {
      for (const v of [this.current, this.nextView, this.notesView]) v.setContent(null);
      this.videos.update();
      this.renderRecent();
      this.updateStatus();
      this.updateTitle();
      this.toolbar.sync();
      return;
    }
    const i = this.index;
    this.current.setContent(this.contentFor(i));
    this.videos.update();
    const hasNext = i + 1 < deck.length;
    this.nextView.setContent(hasNext ? this.contentFor(i + 1) : null);
    this.nextEnd.hidden = hasNext;
    this.nextCaption.textContent = hasNext ? this.nextCaptionText(i) : '';

    const notes = this.notesContentFor(i);
    this.notesPanel.classList.toggle('with-pdf-notes', this.notesMode !== 'none');
    this.notesView.setContent(notes);
    if (document.activeElement !== this.notesText) this.notesText.value = deck.slides[i].notes;

    const near = [i + 1, i + 2, i - 1].filter((j) => j >= 0 && j < deck.length);
    this.current.prefetch(near.map((j) => this.contentFor(j)));
    this.videos.prefetch(near.flatMap((j) => (deck.slides[j].source.kind === 'pdf' ? [(deck.slides[j].source as { page: number }).page] : [])));
    if (i + 2 < deck.length) this.nextView.prefetch([this.contentFor(i + 2)]);
    const nextNotes = this.notesContentFor(i + 1);
    if (nextNotes) this.notesView.prefetch([nextNotes]);

    this.loadLinks();
    this.updateStatus();
    this.updateTitle();
    this.toolbar.sync();
    this.syncAudience();
  }

  private nextCaptionText(i: number): string {
    const sameFrame = this.frameOf[i + 1] === this.frameOf[i];
    if (this.deck!.slides[i + 1].source.kind === 'blank') return 'whiteboard';
    if (!sameFrame) return 'next frame';
    const [a, b] = frameRange(this.frameOf, i + 1);
    return `overlay ${i + 1 - a + 1}/${b - a + 1}`;
  }

  /** Items changed but the slide did not. */
  private refreshItems(): void {
    const deck = this.deck;
    if (!deck || !this.doc) return;
    this.current.setItems(this.contentFor(this.index).items);
    if (this.index + 1 < deck.length) this.nextView.setItems(this.contentFor(this.index + 1).items);
    this.syncAudience();
  }

  private loadLinks(): void {
    this.links = [];
    const slide = this.currentSlide();
    if (!this.doc || !slide || slide.source.kind !== 'pdf') return;
    const id = slide.id;
    void this.doc.getLinks(slide.source.page).then((links) => {
      if (this.currentSlide()?.id === id) this.links = links;
    });
  }

  private linkAt(x: number, y: number): PdfLink | null {
    const video = this.videos.hit(x, y);
    if (video) return { rect: video.rect, video: { id: video.id, op: video.op } };
    return this.links.find((l) => x >= l.rect.x && x <= l.rect.x + l.rect.w && y >= l.rect.y && y <= l.rect.y + l.rect.h) ?? null;
  }

  private followLink(link: PdfLink): void {
    const deck = this.deck;
    if (!deck) return;
    if (link.video) {
      this.videos.command(link.video.id, link.video.op);
    } else if (link.page !== undefined) {
      const i = deck.slides.findIndex((s) => s.source.kind === 'pdf' && s.source.page === link.page);
      if (i >= 0) this.goto(i, true);
    } else if (link.url) {
      void this.p.openExternal(link.url);
    } else if (link.action) {
      const actions: Record<string, () => void> = {
        NextPage: () => this.next(),
        PrevPage: () => this.prev(),
        FirstPage: () => this.goto(0, true),
        LastPage: () => this.goto(deck.length - 1, true),
        GoBack: () => this.goBack(),
        GoToPage: () => this.overview.open(),
      };
      actions[link.action]?.();
    }
  }

  private goBack(): void {
    const i = this.backStack.pop();
    if (i !== undefined) this.goto(i);
  }

  private badgesUpdate(): void {
    const b: string[] = [];
    if (this.presenting && this.screen === 'black') b.push('BLACK SCREEN');
    if (this.presenting && this.screen === 'white') b.push('WHITE SCREEN');
    if (this.presenting && this.frozen) b.push('AUDIENCE FROZEN');
    this.badges.replaceChildren(...b.map((t) => h('span', { class: 'badge' }, t)));
  }

  private updateStatus(): void {
    const deck = this.deck;
    if (!deck || !this.doc) {
      this.st.counter.textContent = '– / –';
      this.st.frame.textContent = '';
    } else {
      this.st.counter.textContent = `${this.index + 1} / ${deck.length}`;
      const slide = deck.slides[this.index];
      if (slide.source.kind === 'blank') {
        this.st.frame.textContent = 'Whiteboard';
      } else {
        const [a, b] = frameRange(this.frameOf, this.index);
        const frames = (this.frameOf.at(-1) ?? 0) + 1;
        this.st.frame.textContent = `Frame ${this.frameOf[this.index] + 1}/${frames}` + (b > a ? ` · overlay ${this.index - a + 1}/${b - a + 1}` : '');
      }
    }
    this.st.jump.textContent = this.jumpBuffer ? `Go to ${this.jumpBuffer}…` : '';
    this.st.audience.textContent = this.presenting
      ? `● Audience: ${this.audienceLabel || 'window'}${this.frozen ? ' · frozen' : ''}${this.screen !== 'normal' ? ` · ${this.screen}` : ''}`
      : '○ Audience off — F5 to present';
    this.st.audience.classList.toggle('live', this.presenting);
    this.badgesUpdate();
    this.updateSaveStatus();
    this.tick();
  }

  private updateSaveStatus(): void {
    const text: Record<typeof this.saveState, string> = {
      saved: this.sidecarExists ? '✓ Annotations saved' : '',
      dirty: '● Unsaved changes',
      saving: 'Saving…',
      error: '⚠ Not saved',
    };
    this.st.save.textContent = this.doc ? text[this.saveState] : '';
    this.st.save.className = `st-save ${this.saveState}`;
    if (this.sidecarPath) this.st.save.title = this.sidecarPath;
  }

  private updateTitle(): void {
    const name = this.pdfPath ? basename(this.pdfPath) : null;
    const dirty = this.saveState === 'dirty' || this.saveState === 'error';
    this.p.setTitle(name ? `${dirty ? '● ' : ''}${name} — inkPrez` : 'inkPrez');
    this.titleText.textContent = name ? `${dirty ? '● ' : ''}${name}` : '';
    this.titleText.title = this.pdfPath ?? '';
  }

  private tick(): void {
    const ms = this.timer.elapsed();
    this.st.elapsed.textContent = formatDuration(ms);
    this.timerBtn.innerHTML = this.timer.running ? icons.pause : icons.play;
    const target = this.s.talkMinutes * 60000;
    if (target > 0) {
      this.st.target.textContent = `/ ${formatDuration(target)}`;
      const f = ms / target;
      this.st.elapsed.className = 'st-elapsed' + (f >= 1 ? ' over' : f >= 0.85 ? ' warn' : '');
    } else {
      this.st.target.textContent = '';
      this.st.elapsed.className = 'st-elapsed';
    }
    this.st.elapsed.classList.toggle('paused', !this.timer.running && ms > 0);
    this.st.clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  private renderRecent(): void {
    const items = this.s.recent.slice(0, 6);
    this.recentList.replaceChildren(
      ...(items.length ? [h('div', { class: 'recent-title' }, 'Recent')] : []),
      ...items.map((r) => h('button', { class: 'recent-item', title: r, onclick: () => void this.openPdf(r) }, h('span', { class: 'recent-name' }, basename(r)), h('span', { class: 'recent-dir' }, dirname(r)))),
    );
  }

  // =====================================================================================
  // navigation
  // =====================================================================================

  goto(i: number, remember = false): void {
    const deck = this.deck;
    if (!deck) return;
    i = clamp(i, 0, deck.length - 1);
    if (i === this.index) return;
    if (remember) {
      this.backStack.push(this.index);
      if (this.backStack.length > 50) this.backStack.shift();
    }
    this.tools.finishInteraction();
    this.index = i;
    this.renderAll();
  }

  next(): void {
    this.goto(this.index + 1);
  }

  prev(): void {
    this.goto(this.index - 1);
  }

  private nextFrame(): void {
    const [, end] = frameRange(this.frameOf, this.index);
    this.goto(end + 1);
  }

  private prevFrame(): void {
    const [start] = frameRange(this.frameOf, this.index);
    if (start === 0) return this.goto(0);
    this.goto(frameRange(this.frameOf, start - 1)[0]);
  }

  private wheelNav(dy: number): void {
    const now = performance.now();
    if (now < this.wheelLock) return;
    this.wheelAccum += dy;
    if (Math.abs(this.wheelAccum) < 40) return;
    if (this.wheelAccum > 0) this.next();
    else this.prev();
    this.wheelAccum = 0;
    this.wheelLock = now + 220;
  }

  // =====================================================================================
  // presentation / audience window
  // =====================================================================================

  private async togglePresentation(): Promise<void> {
    if (this.presenting) await this.stopPresentation();
    else await this.startPresentation();
  }

  /** Open the audience view where it is set to go; while presenting, move it there. */
  private async startPresentation(): Promise<void> {
    if (!this.doc) {
      toast('Open a PDF first.');
      return;
    }
    await this.refreshDisplays();
    const target = this.pickDisplay();
    const moving = this.presenting;
    try {
      await this.p.openAudience(target);
    } catch (e) {
      await alertDialog('Could not open the audience window', errorText(e));
      return;
    }
    this.presenting = true;
    this.audienceLabel = target ? target.label : 'window';
    this.audienceOn = target?.id ?? AUDIENCE_IN_WINDOW;
    if (!moving) {
      // The talk is timed from zero, even after a rehearsal with F9.
      this.timer.reset();
      this.timer.start();
    }
    this.sendDoc();
    this.syncAudience(true);
    if (!moving) this.videos.presentationStarted();
    if (!target && this.s.audienceDisplay !== AUDIENCE_IN_WINDOW) {
      toast(
        this.displays.length > 1
          ? 'The audience view opened in a window.'
          : 'Only one display detected, so the audience view opened in a window. Move it to the projector and double-click it for full screen.',
        { timeout: 8000 },
      );
    }
    this.updateStatus();
    this.toolbar.sync();
  }

  /**
   * The display for the audience view: the chosen one if it is connected and not the
   * presenter's own, otherwise the first other display; null means a window.
   */
  private pickDisplay(): DisplayInfo | null {
    if (this.s.audienceDisplay === AUDIENCE_IN_WINDOW) return null;
    const others = this.displays.filter((d) => !d.current);
    return others.find((d) => d.id === this.s.audienceDisplay) ?? others[0] ?? null;
  }

  private async stopPresentation(): Promise<void> {
    await this.p.closeAudience().catch(() => {});
    this.endPresentation();
  }

  /**
   * The audience window is gone: the presentation is over. The timer stops and goes back to
   * zero for the next talk (the time is shown once more in a message), videos stop.
   */
  private endPresentation(): void {
    const was = this.presenting;
    this.presenting = false;
    this.frozen = false;
    this.audienceSlidePx = null;
    this.tools.pointerStyleChanged();
    this.videos.presentationEnded();
    if (was) {
      const ms = this.timer.elapsed();
      this.timer.pause();
      this.timer.reset();
      if (ms >= 1000) toast(`Presentation ended after ${formatDuration(ms)}.`, { timeout: 6000 });
    }
    this.updateStatus();
    this.toolbar.sync();
  }

  /** Choose the audience screen (a display id or AUDIENCE_IN_WINDOW); a running presentation moves there. */
  private async chooseAudienceDisplay(choice: string): Promise<void> {
    this.s.audienceDisplay = choice;
    this.persist();
    this.toolbar.sync();
    if (this.presenting && choice !== this.audienceOn) await this.startPresentation();
  }

  private send(msg: PresenterMessage): void {
    if (this.presenting) this.p.send(msg);
  }

  private sendAudience(msg: PresenterMessage): void {
    if (this.presenting && !this.frozen) this.p.send(msg);
  }

  private sendDoc(): void {
    if (!this.doc || !this.pdfPath) return;
    // The platform decides how the bytes travel (shared buffer in the app, structured clone in a browser).
    this.send({ t: 'doc', version: this.docVersion, path: this.pdfPath, name: basename(this.pdfPath), bytes: this.pdfBytes ?? undefined });
  }

  private audienceView(): AudienceView | null {
    const deck = this.deck;
    if (!deck || !this.doc) return null;
    const i = this.index;
    const slide = deck.slides[i];
    const prefetch = [i + 1, i + 2, i - 1]
      .filter((j) => j >= 0 && j < deck.length)
      .map((j) => ({ source: deck.slides[j].source, region: this.regionFor(deck.slides[j]) }));
    return {
      docVersion: this.docVersion,
      source: slide.source,
      region: this.regionFor(slide),
      items: itemsOf(this.visibleOwned(i)),
      screen: this.screen,
      prefetch,
      videos: this.videos.audienceSpecs(),
    };
  }

  private syncAudience(force = false): void {
    if (!this.presenting || (this.frozen && !force)) return;
    const view = this.audienceView();
    if (view) this.p.send({ t: 'view', view });
  }

  private setScreen(mode: ScreenMode): void {
    this.screen = mode;
    if (mode !== 'normal') this.videos.pauseAll(); // a blank screen should not keep playing sound
    this.syncAudience(true);
    this.updateStatus();
    this.toolbar.sync();
  }

  private toggleFreeze(): void {
    // The frozen picture should not keep a pointer that no longer follows the mouse, or play on.
    if (!this.frozen) {
      this.send({ t: 'pointer', state: null });
      this.videos.freezeAudience();
    }
    this.frozen = !this.frozen;
    if (!this.frozen) {
      this.syncAudience();
      this.videos.resync();
    }
    this.updateStatus();
    this.toolbar.sync();
  }

  private toggleTimer(): void {
    this.timer.toggle();
    this.tick();
  }

  // =====================================================================================
  // editing commands
  // =====================================================================================

  private makeToolHost(): ToolHost {
    return {
      view: this.current,
      deck: () => this.deck,
      slide: () => this.currentSlide(),
      visible: () => this.visibleOwned(this.index),
      settings: () => this.s,
      sizeRef: () => {
        const r = this.current.region;
        return r ? Math.sqrt(r.w * r.h) : 300;
      },
      emitLive: (item) => this.sendAudience({ t: 'live', item }),
      emitPointer: (state) => this.sendAudience({ t: 'pointer', state }),
      pointerStyle: (mode) => this.pointerStyle(mode),
      redrawCurrent: () => this.refreshItems(),
      linkAt: (x, y) => this.linkAt(x, y),
      followLink: (l) => this.followLink(l),
      setTool: (t) => this.setTool(t),
      selectionChanged: () => this.toolbar?.sync(),
    };
  }

  private toolbarState(): ToolbarState {
    return {
      hasDoc: !!this.doc,
      canUndo: !!this.deck?.canUndo,
      canRedo: !!this.deck?.canRedo,
      presenting: this.presenting,
      screen: this.screen,
      frozen: this.frozen,
      selection: this.tools?.selection.size > 0,
      onWhiteboard: this.currentSlide()?.source.kind === 'blank',
      displays: this.displays,
      audienceDisplay: this.presenting ? this.audienceOn : (this.pickDisplay()?.id ?? AUDIENCE_IN_WINDOW),
    };
  }

  private setTool(t: ToolId): void {
    this.s.tool = t;
    this.tools.toolChanged();
    this.toolbar.sync();
    this.persist();
  }

  private setColor(c: string): void {
    if (this.tools.styleSelection({ color: c })) return;
    if (this.s.tool === 'laser') {
      this.setPointerSetting('laserColor', c);
      return;
    }
    let key = styleKeyFor(this.s.tool);
    if (!key) {
      this.setTool('pen');
      key = 'pen';
    }
    this.s.styles[key].color = c;
    this.persist();
    this.toolbar.sync();
  }

  private setSize(f: number): void {
    if (!styleKeyFor(this.s.tool)) this.setTool('pen');
    this.s.styles[styleKeyFor(this.s.tool)!].size = f;
    this.persist();
    this.toolbar.sync();
  }

  private stepSize(dir: number): void {
    const t = this.s.tool;
    if (t === 'laser') {
      const cur = this.s.pointer.laserSize;
      const preset = dir > 0 ? LASER_SIZES.find((v) => v > cur + 0.5) : LASER_SIZES.findLast((v) => v < cur - 0.5);
      this.setPointerSetting('laserSize', preset ?? cur * (dir > 0 ? 1.2 : 1 / 1.2));
      return;
    }
    if (t === 'magnifier' || t === 'blur') {
      const k = t === 'magnifier' ? 'magnifierSize' : 'blurSize';
      this.setPointerSetting(k, this.s.pointer[k] * (dir > 0 ? 1.1 : 1 / 1.1));
      return;
    }
    const key = styleKeyFor(t) ?? 'pen';
    const presets = SIZE_PRESETS[key];
    const cur = this.s.styles[key].size;
    let idx = presets.reduce((best, v, i) => (Math.abs(v - cur) < Math.abs(presets[best] - cur) ? i : best), 0);
    idx = clamp(idx + dir, 0, presets.length - 1);
    this.setSize(presets[idx]);
  }

  /** Change a pointer setting (clamped), store it and show the result right away. */
  private setPointerSetting<K extends keyof PointerSettings>(key: K, value: PointerSettings[K]): void {
    const v = key === 'laserColor' ? value : clampPointer(key as NumericPointerKey, value as number);
    if (this.s.pointer[key] === v) return;
    this.s.pointer = { ...this.s.pointer, [key]: v };
    this.persist();
    this.tools.pointerStyleChanged();
    this.toolbar.sync();
  }

  /**
   * Style of a pointer for the current slide. Sizes are set in pixels of the audience screen
   * and converted to page units here, so the pointer covers the same part of the slide on
   * both screens.
   */
  private pointerStyle(mode: PointerMode): Omit<PointerState, 'x' | 'y'> {
    const p = this.s.pointer;
    const width = this.current.region?.w ?? 960;
    const unit = width / (this.audienceSlidePx ?? DEFAULT_AUDIENCE_WIDTH); // page units per audience pixel
    const size = mode === 'laser' ? p.laserSize : mode === 'magnifier' ? p.magnifierSize : p.blurSize;
    return { mode, color: p.laserColor, size: size * unit, zoom: p.magnifierZoom, blur: p.blurStrength * unit };
  }

  private async openPointerSettings(): Promise<void> {
    await pointerSettingsDialog({
      pointer: () => this.s.pointer,
      palette: this.s.palette,
      set: (key, value) => this.setPointerSetting(key, value),
      reset: () => {
        for (const k of Object.keys(DEFAULT_SETTINGS.pointer) as (keyof PointerSettings)[]) this.setPointerSetting(k, DEFAULT_SETTINGS.pointer[k]);
      },
    });
  }

  /** Ctrl+wheel: pointer size; Shift+wheel: magnifier zoom or blur strength. */
  private pointerWheel(e: WheelEvent): void {
    // Chromium turns Shift+wheel into horizontal scrolling.
    this.pointerWheelAccum += e.deltaY || e.deltaX;
    if (Math.abs(this.pointerWheelAccum) < 50) return;
    const dir = this.pointerWheelAccum < 0 ? 1 : -1; // wheel up = bigger
    this.pointerWheelAccum = 0;
    const t = this.s.tool;
    if (e.shiftKey && t === 'magnifier') this.setPointerSetting('magnifierZoom', this.s.pointer.magnifierZoom + dir * 0.25);
    else if (e.shiftKey && t === 'blur') this.setPointerSetting('blurStrength', this.s.pointer.blurStrength + dir);
    else this.stepSize(dir);
  }

  private setTheme(theme: Theme): void {
    if (this.s.theme === theme) return;
    this.s.theme = theme;
    this.persist();
    applyTheme(theme);
    this.p.setBackgroundColor(THEME_BACKGROUND[theme]);
    this.updateThemeButton();
  }

  private updateThemeButton(): void {
    const dark = this.s.theme === 'dark';
    const label = dark ? 'Switch to the light theme' : 'Switch to the dark theme';
    this.themeBtn.innerHTML = dark ? icons.sun : icons.moon;
    this.themeBtn.title = label;
    this.themeBtn.setAttribute('aria-label', label);
  }

  private toggleSetting(key: 'fillShapes' | 'pressure' | 'carryOverlays' | 'autoReload'): void {
    this.s[key] = !this.s[key];
    this.persist();
    if (key === 'carryOverlays') this.refreshItems();
    this.toolbar.sync();
  }

  /** The pen cursor leans with the writing hand. */
  private setHandedness(hand: Handedness): void {
    this.s.handedness = hand;
    this.persist();
    this.tools.updateCursor();
  }

  private undo(): void {
    if (this.tools.editing || this.tools.busy) return;
    const r = this.deck?.undo();
    if (r) this.afterHistory(r);
  }

  private redo(): void {
    if (this.tools.editing || this.tools.busy) return;
    const r = this.deck?.redo();
    if (r) this.afterHistory(r);
  }

  private afterHistory(r: UndoResult): void {
    const deck = this.deck!;
    if (r.focusIndex !== undefined) {
      this.index = clamp(r.focusIndex, 0, deck.length - 1);
      this.renderAll();
    } else if (r.focusSlideId) {
      const i = deck.indexOfId(r.focusSlideId);
      const visibleHere = i >= 0 && i <= this.index && (i === this.index || (this.s.carryOverlays && this.frameOf[i] === this.frameOf[this.index]));
      if (i >= 0 && !visibleHere) this.goto(i);
    }
    toast(`Undo/redo: ${r.label}`, { timeout: 1200 });
  }

  private clearSlide(): void {
    const deck = this.deck;
    if (!deck) return;
    this.tools.finishInteraction();
    const owners = new Set(this.visibleOwned(this.index).map((o) => o.owner));
    if (!owners.size) return;
    deck.setItems([...owners].map((slideId) => ({ slideId, items: [] })), 'Clear slide');
    toast('Slide cleared (Ctrl+Z to undo)', { timeout: 2500 });
  }

  private async clearAll(): Promise<void> {
    const deck = this.deck;
    if (!deck) return;
    const withItems = deck.slides.filter((s) => s.items.length);
    if (!withItems.length) return;
    const ok = await confirmDialog('Clear all annotations?', `Remove the annotations from ${withItems.length} slide(s)? Ctrl+Z undoes this.`, 'Clear all', true);
    if (ok) deck.setItems(withItems.map((s) => ({ slideId: s.id, items: [] })), 'Clear all');
  }

  private insertWhiteboard(): void {
    const deck = this.deck;
    const cur = this.currentSlide();
    if (!deck || !cur) return;
    this.tools.finishInteraction();
    const r = this.regionFor(cur);
    const slide = Deck.newSlide({ kind: 'blank', width: r.w, height: r.h, pattern: this.s.whiteboardPattern });
    deck.insertSlide(this.index + 1, slide, 'Insert whiteboard', this.index);
    this.goto(this.index + 1);
    if (this.s.tool === 'pointer' || isPointerTool(this.s.tool)) this.setTool('pen');
  }

  private deleteWhiteboard(): void {
    const deck = this.deck;
    const cur = this.currentSlide();
    if (!deck || !cur || cur.source.kind !== 'blank') return;
    this.tools.finishInteraction();
    const target = Math.max(0, this.index - 1);
    deck.removeSlide(this.index, 'Delete whiteboard', target);
    this.index = target;
    this.renderAll();
  }

  private setWhiteboardPattern(pattern: BlankPattern): void {
    this.s.whiteboardPattern = pattern;
    this.persist();
    const cur = this.currentSlide();
    if (cur && cur.source.kind === 'blank' && this.deck) this.deck.updateSource(cur.id, { ...cur.source, pattern });
  }

  private setNotesSetting(n: NotesSetting): void {
    if (n === this.notesSetting) return;
    this.notesSetting = n;
    this.applyNotesMode();
    this.renderAll();
    // The layout choice is stored in the annotation file.
    this.savedRevision = -1;
    this.scheduleSave();
  }

  private async setTalkDuration(): Promise<void> {
    const v = await promptNumber('Talk duration', 'Minutes (0 = no target):', this.s.talkMinutes, 0, 600);
    if (v === null) return;
    this.s.talkMinutes = v;
    this.persist();
    this.tick();
  }

  private persist(): void {
    saveSettings(this.s);
  }

  private async openManual(): Promise<void> {
    if (!this.manualFile) return;
    await this.p.openExternal(this.manualFile).catch((e: unknown) => toast(`Could not open the manual: ${errorText(e)}`, { kind: 'error' }));
  }

  // =====================================================================================
  // menus
  // =====================================================================================

  private menuDefs(): MenuDef[] {
    const hasDoc = () => !!this.doc;
    const isTauri = this.p.kind === 'tauri';
    const tool = (label: string, id: ToolId, key: string): MenuEntry => ({ label, shortcut: key, radio: true, checked: this.s.tool === id, enabled: hasDoc(), action: () => this.setTool(id) });
    return [
      {
        label: 'File',
        items: () => [
          { label: 'Open PDF…', shortcut: 'Ctrl+O', action: () => void this.openPdf() },
          {
            label: 'Open Recent',
            submenu: () =>
              this.s.recent.length
                ? this.s.recent.map((r) => ({ label: r, action: () => void this.openPdf(r) }))
                : [{ label: '(no recent files)', enabled: false }],
          },
          { label: 'Reload PDF', shortcut: 'Ctrl+R', enabled: hasDoc() && isTauri, action: () => void this.reloadPdf(false) },
          { label: 'Reload Automatically When the PDF Changes', checked: this.s.autoReload, enabled: isTauri, action: () => this.toggleSetting('autoReload') },
          '-',
          { label: 'Save Annotations', shortcut: 'Ctrl+S', enabled: hasDoc(), action: () => void this.saveNow(true) },
          { label: 'Save Annotations As…', enabled: hasDoc(), action: () => void this.saveAnnotationsAs() },
          { label: 'Load Annotations…', enabled: hasDoc(), action: () => void this.loadAnnotationsFrom() },
          '-',
          { label: 'Save PDF with Annotations…', shortcut: 'Ctrl+Shift+S', enabled: hasDoc(), action: () => void this.exportPdf() },
          '-',
          { label: 'Close PDF', enabled: hasDoc(), action: () => void this.closePdf() },
          { label: 'Exit', shortcut: 'Alt+F4', action: () => void this.p.requestClose() },
        ],
      },
      {
        label: 'Edit',
        items: () => {
          const u = this.deck?.undoLabel();
          const r = this.deck?.redoLabel();
          const sel = this.tools.selection.size > 0;
          const onBoard = this.currentSlide()?.source.kind === 'blank';
          return [
            { label: u ? `Undo ${u}` : 'Undo', shortcut: 'Ctrl+Z', enabled: !!u, action: () => this.undo() },
            { label: r ? `Redo ${r}` : 'Redo', shortcut: 'Ctrl+Y', enabled: !!r, action: () => this.redo() },
            '-',
            { label: 'Cut', shortcut: 'Ctrl+X', enabled: sel, action: () => this.tools.handleKey({ key: 'x', ctrl: true, shift: false }) },
            { label: 'Copy', shortcut: 'Ctrl+C', enabled: sel, action: () => this.tools.copySelection() },
            { label: 'Paste', shortcut: 'Ctrl+V', enabled: hasDoc(), action: () => this.tools.paste() },
            { label: 'Delete Selection', shortcut: 'Del', enabled: sel, action: () => this.tools.deleteSelection() },
            { label: 'Select All on Slide', shortcut: 'Ctrl+A', enabled: hasDoc(), action: () => { this.setTool('select'); this.tools.selectAll(); } },
            '-',
            { label: 'Clear Slide Annotations', enabled: hasDoc(), action: () => this.clearSlide() },
            { label: 'Clear All Annotations…', enabled: hasDoc(), action: () => void this.clearAll() },
            '-',
            { label: 'Insert Whiteboard Slide', shortcut: 'Ctrl+M', enabled: hasDoc(), action: () => this.insertWhiteboard() },
            {
              label: 'Whiteboard Background',
              submenu: () =>
                (['plain', 'grid', 'ruled', 'dotted'] as BlankPattern[]).map((p) => ({
                  label: p[0].toUpperCase() + p.slice(1),
                  radio: true,
                  checked: (onBoard && this.currentSlide()!.source.kind === 'blank' ? (this.currentSlide()!.source as { pattern: BlankPattern }).pattern : this.s.whiteboardPattern) === p,
                  action: () => this.setWhiteboardPattern(p),
                })),
            },
            { label: 'Delete Whiteboard Slide', enabled: onBoard, action: () => this.deleteWhiteboard() },
            '-',
            { label: 'Type Notes for This Slide', enabled: hasDoc(), action: () => this.notesText.focus() },
          ];
        },
      },
      {
        label: 'View',
        items: () => {
          void this.refreshDisplays();
          const notes = (label: string, n: NotesSetting): MenuEntry => ({ label, radio: true, checked: this.notesSetting === n, enabled: hasDoc(), action: () => this.setNotesSetting(n) });
          return [
            { label: this.presenting ? 'Stop Presentation' : 'Start Presentation', shortcut: 'F5', enabled: hasDoc() || this.presenting, action: () => void this.togglePresentation() },
            {
              label: 'Audience Display',
              submenu: () => {
                const at = this.toolbarState().audienceDisplay;
                return [
                  ...this.displays.map((d) => ({
                    label: d.label + (d.current ? ' — presenter screen' : ''),
                    radio: true,
                    checked: at === d.id,
                    enabled: !d.current,
                    action: () => void this.chooseAudienceDisplay(d.id),
                  })),
                  '-' as const,
                  { label: 'In a window', radio: true, checked: at === AUDIENCE_IN_WINDOW, action: () => void this.chooseAudienceDisplay(AUDIENCE_IN_WINDOW) },
                ];
              },
            },
            '-',
            { label: 'Black Screen', shortcut: 'B', checked: this.screen === 'black', enabled: hasDoc(), action: () => this.setScreen(this.screen === 'black' ? 'normal' : 'black') },
            { label: 'White Screen', shortcut: 'W', checked: this.screen === 'white', enabled: hasDoc(), action: () => this.setScreen(this.screen === 'white' ? 'normal' : 'white') },
            { label: 'Freeze Audience Screen', shortcut: 'F', checked: this.frozen, enabled: hasDoc(), action: () => this.toggleFreeze() },
            '-',
            { label: this.videos.anyPlaying ? 'Pause Video' : 'Play Video', shortcut: 'Alt+P', enabled: this.videos.hasVideos, action: () => void this.videos.togglePlayback() },
            { label: 'Stop Video', shortcut: 'Alt+Q', enabled: this.videos.hasVideos, action: () => void this.videos.stopAll() },
            '-',
            { label: 'Slide Overview', shortcut: 'G', enabled: hasDoc(), action: () => this.overview.open() },
            { label: 'Next Frame', shortcut: '↓', enabled: hasDoc(), action: () => this.nextFrame() },
            { label: 'Previous Frame', shortcut: '↑', enabled: hasDoc(), action: () => this.prevFrame() },
            { label: 'Back (after following a link)', enabled: this.backStack.length > 0, action: () => this.goBack() },
            '-',
            {
              label: 'Beamer Notes',
              submenu: () => [
                notes(`Automatic (${this.notesSetting === 'auto' ? this.notesMode : 'detect'})`, 'auto'),
                '-',
                notes('No notes', 'none'),
                notes('Notes on the right half', 'right'),
                notes('Notes on the left half', 'left'),
                notes('Notes on the bottom half', 'bottom'),
                notes('Notes on the top half', 'top'),
              ],
            },
            { label: 'Keep Annotations Across Overlays', checked: this.s.carryOverlays, action: () => this.toggleSetting('carryOverlays') },
            '-',
            {
              label: 'Theme',
              submenu: () => [
                { label: 'Light', radio: true, checked: this.s.theme === 'light', action: () => this.setTheme('light') },
                { label: 'Dark', radio: true, checked: this.s.theme === 'dark', action: () => this.setTheme('dark') },
              ],
            },
            { label: 'Full Screen Presenter', shortcut: 'F11', action: () => void this.p.toggleFullscreen() },
          ];
        },
      },
      {
        label: 'Tools',
        items: () => [
          tool('Pointer (follow links)', 'pointer', 'Esc'),
          tool('Select & Move', 'select', 'V'),
          tool('Pen', 'pen', 'P'),
          tool('Highlighter', 'highlighter', 'H'),
          tool('Eraser', 'eraser', 'E'),
          tool('Text', 'text', 'T'),
          tool('Line', 'line', 'L'),
          tool('Arrow', 'arrow', 'A'),
          tool('Rectangle', 'rect', 'R'),
          tool('Ellipse', 'ellipse', 'O'),
          '-',
          tool('Laser Pointer', 'laser', 'K'),
          tool('Magnifier', 'magnifier', 'M'),
          tool('Blur Pointer', 'blur', 'S'),
          { label: 'Pointer Settings…', action: () => void this.openPointerSettings() },
          '-',
          {
            label: 'Eraser Mode',
            submenu: () => [
              { label: 'Erase whole strokes', radio: true, checked: this.s.eraserMode === 'stroke', action: () => { this.s.eraserMode = 'stroke'; this.persist(); this.toolbar.sync(); } },
              { label: 'Erase partially', radio: true, checked: this.s.eraserMode === 'partial', action: () => { this.s.eraserMode = 'partial'; this.persist(); this.toolbar.sync(); } },
            ],
          },
          { label: 'Fill Rectangles and Ellipses', checked: this.s.fillShapes, action: () => this.toggleSetting('fillShapes') },
          { label: 'Pen Pressure Sensitivity', checked: this.s.pressure, action: () => this.toggleSetting('pressure') },
          {
            label: 'Writing Hand',
            submenu: () => [
              { label: 'Right-handed', radio: true, checked: this.s.handedness === 'right', action: () => this.setHandedness('right') },
              { label: 'Left-handed', radio: true, checked: this.s.handedness === 'left', action: () => this.setHandedness('left') },
            ],
          },
          '-',
          { label: this.timer.running ? 'Pause Timer' : 'Start Timer', shortcut: 'F9', action: () => this.toggleTimer() },
          { label: 'Reset Timer', shortcut: 'Shift+F9', action: () => { this.timer.reset(); this.tick(); } },
          { label: 'Set Talk Duration…', action: () => void this.setTalkDuration() },
        ],
      },
      {
        label: 'Help',
        items: () => [
          { label: 'Keyboard Shortcuts', shortcut: 'F1', action: () => void showShortcuts() },
          { label: 'inkPrez Manual (PDF)', enabled: !!this.manualFile, action: () => void this.openManual() },
          '-',
          { label: 'About inkPrez', action: () => void showAbout(APP_VERSION) },
        ],
      },
    ];
  }

  // =====================================================================================
  // input
  // =====================================================================================

  private wireInput(): void {
    document.addEventListener('keydown', (e) => {
      if (modalOpen() || this.menubar.isOpen || this.overview.isOpen) return;
      if (isTextInput(e.target)) {
        // While typing notes, only function keys and Ctrl+S keep their global meaning.
        const passthrough = /^F\d+$/.test(e.key) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's');
        if (!passthrough) return;
      }
      if (this.handleKey(keyInfo(e))) e.preventDefault();
    });
    const wheel = (e: WheelEvent, onSlide: boolean) => {
      if (!this.deck) return;
      if (onSlide && isPointerTool(this.s.tool) && (e.ctrlKey || e.shiftKey)) {
        e.preventDefault();
        this.pointerWheel(e);
        return;
      }
      if (e.ctrlKey) return;
      e.preventDefault();
      this.wheelNav(e.deltaY);
    };
    this.current.el.addEventListener('wheel', (e) => wheel(e, true), { passive: false });
    this.nextView.el.addEventListener('wheel', (e) => wheel(e, false), { passive: false });
    // A projector plugged in or out shows up in the audience screen list on return to the window.
    window.addEventListener('focus', () => void this.refreshDisplays());
    window.addEventListener('beforeunload', () => {
      if (this.p.kind === 'browser') void this.flushSave();
    });
  }

  private wireSplitters(vSplit: HTMLElement, hSplit: HTMLElement): void {
    const drag = (el: HTMLElement, onMove: (e: PointerEvent) => void) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        el.classList.add('dragging');
        const move = (ev: PointerEvent) => onMove(ev);
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.classList.remove('dragging');
          this.persist();
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
      });
    };
    drag(vSplit, (e) => {
      this.s.sideWidth = clamp(window.innerWidth - e.clientX, 240, window.innerWidth * 0.6);
      this.applyLayoutSettings();
    });
    drag(hSplit, (e) => {
      const r = this.side.getBoundingClientRect();
      this.s.nextRatio = clamp((e.clientY - r.top) / r.height, 0.15, 0.85);
      this.applyLayoutSettings();
    });
  }

  private applyLayoutSettings(): void {
    this.root.style.setProperty('--side-width', `${this.s.sideWidth}px`);
    this.root.style.setProperty('--next-ratio', String(this.s.nextRatio));
  }

  /** Go to the slide number typed so far (1-based, clamped to the deck). */
  private commitJump(): void {
    clearTimeout(this.jumpTimer);
    const n = Number(this.jumpBuffer);
    this.jumpBuffer = '';
    if (n >= 1) this.goto(n - 1, true);
    this.updateStatus();
  }

  /** Keyboard handling shared by the presenter window and keys forwarded from the audience. */
  handleKey(k: KeyInfo): boolean {
    const ctrl = k.ctrl || k.meta;
    const key = k.key;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    if (this.tools.handleKey({ key, ctrl, shift: k.shift })) return true;

    if (ctrl) {
      switch (lower) {
        case 'o':
          void this.openPdf();
          return true;
        case 's':
          if (k.shift) void this.exportPdf();
          else void this.saveNow(true).then((ok) => ok && toast('Annotations saved', { kind: 'success', timeout: 1500 }));
          return true;
        case 'r':
          void this.reloadPdf(false);
          return true;
        case 'z':
          if (k.shift) this.redo();
          else this.undo();
          return true;
        case 'y':
          this.redo();
          return true;
        case 'm':
          this.insertWhiteboard();
          return true;
      }
      if (/^[1-8]$/.test(key)) {
        const c = this.s.palette[Number(key) - 1];
        if (c) this.setColor(c);
        return true;
      }
      return false;
    }
    if (k.alt) {
      // PowerPoint's video keys.
      if (!k.shift && (k.code === 'KeyP' || lower === 'p')) return this.videos.togglePlayback();
      if (!k.shift && (k.code === 'KeyQ' || lower === 'q')) return this.videos.stopAll();
      return false;
    }

    switch (key) {
      case 'MediaPlayPause':
      case 'MediaPlay':
      case 'MediaPause':
        return this.videos.togglePlayback();
      case 'MediaStop':
        return this.videos.stopAll();
      case 'F1':
        void showShortcuts();
        return true;
      case 'F5':
        void this.togglePresentation();
        return true;
      case 'F9':
        if (k.shift) this.timer.reset();
        else this.timer.toggle();
        this.tick();
        return true;
      case 'F11':
        void this.p.toggleFullscreen();
        return true;
    }
    if (!this.deck) return false;

    if (/^[0-9]$/.test(key)) {
      // PowerPoint-style: typing a slide number jumps there. The jump happens at once when no
      // further digit could name a slide (e.g. "5" in a 40-page deck waits, "5" in a 12-page
      // deck goes), otherwise after a short pause; Enter jumps immediately.
      this.jumpBuffer = (this.jumpBuffer + key).replace(/^0+/, '').slice(-4);
      clearTimeout(this.jumpTimer);
      if (this.jumpBuffer && Number(this.jumpBuffer) * 10 > this.deck.length) this.commitJump();
      else {
        this.jumpTimer = window.setTimeout(() => this.commitJump(), 900);
        this.updateStatus();
      }
      return true;
    }
    switch (key) {
      case 'ArrowRight':
      case 'PageDown':
      case ' ':
        this.next();
        return true;
      case 'Enter':
        if (this.jumpBuffer) this.commitJump();
        else this.next();
        return true;
      case 'ArrowLeft':
      case 'PageUp':
        this.prev();
        return true;
      case 'Backspace':
        if (this.jumpBuffer) {
          this.jumpBuffer = this.jumpBuffer.slice(0, -1);
          clearTimeout(this.jumpTimer);
          if (this.jumpBuffer) this.jumpTimer = window.setTimeout(() => this.commitJump(), 900);
          this.updateStatus();
        } else this.prev();
        return true;
      case 'ArrowDown':
        this.nextFrame();
        return true;
      case 'ArrowUp':
        this.prevFrame();
        return true;
      case 'Home':
        this.goto(0, true);
        return true;
      case 'End':
        this.goto(this.deck.length - 1, true);
        return true;
      case 'Escape':
        if (this.jumpBuffer) {
          clearTimeout(this.jumpTimer);
          this.jumpBuffer = '';
          this.updateStatus();
        } else if (this.videos.exitFull()) {
          /* a video filled the slide: back to its place */
        } else if (this.s.tool !== 'pointer') this.setTool('pointer');
        else if (this.screen !== 'normal') this.setScreen('normal');
        else if (this.frozen) this.toggleFreeze();
        else if (this.presenting) void this.stopPresentation();
        return true;
      case '[':
        this.stepSize(-1);
        return true;
      case ']':
        this.stepSize(1);
        return true;
      case '.':
        this.setScreen(this.screen === 'black' ? 'normal' : 'black');
        return true;
      case ',':
        this.setScreen(this.screen === 'white' ? 'normal' : 'white');
        return true;
    }
    switch (lower) {
      case 'n':
        this.next();
        return true;
      case 'g':
        this.overview.open();
        return true;
      case 'b':
        this.setScreen(this.screen === 'black' ? 'normal' : 'black');
        return true;
      case 'w':
        this.setScreen(this.screen === 'white' ? 'normal' : 'white');
        return true;
      case 'f':
        this.toggleFreeze();
        return true;
    }
    const t = TOOL_KEYS[lower];
    if (t) {
      this.setTool(t);
      return true;
    }
    return false;
  }
}
