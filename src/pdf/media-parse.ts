/**
 * Finds the videos of a PDF page in the PDF objects (pdf-lib), for the ways LaTeX and office
 * programs put them there:
 *  - Movie annotations (multimedia's \movie) with their activation options, autostart widgets
 *    and \hyperlinkmovie buttons (Movie actions);
 *  - Screen annotations with rendition actions (LibreOffice Impress, PDF 1.5 multimedia),
 *    embedded or linked;
 *  - RichMedia annotations (media9's \includemedia), with the video embedded as an asset and
 *    played by VPlayer.swf or natively.
 * Links to video files (\href{run:clip.mp4}) are read from pdf.js data instead (media.ts).
 * No DOM here, so the parser also runs in the unit tests.
 */
import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  decodePDFRawStream,
  type PDFContext,
  type PDFDocument,
  type PDFObject,
} from 'pdf-lib';
import type { Rect } from '../core/types.ts';
import { isAudioFile, isMediaFile, mimeFor, videoId, type PageMedia, type VideoLink, type VideoOp, type VideoSource, type VideoSpec } from '../core/video.ts';

/** Page geometry from pdf.js: size and the transform from PDF user space to page units. */
export interface PageGeometry {
  width: number;
  height: number;
  transform: number[];
}

const HIDDEN = 1 << 1;
const NO_VIEW = 1 << 5;

/** Small typed accessors over pdf-lib objects. */
class Reader {
  readonly ctx: PDFContext;

  constructor(ctx: PDFContext) {
    this.ctx = ctx;
  }

  resolve(o: PDFObject | undefined): PDFObject | undefined {
    return o instanceof PDFRef ? this.ctx.lookup(o) : o;
  }

  asDict(o: PDFObject | undefined): PDFDict | undefined {
    const r = this.resolve(o);
    return r instanceof PDFDict ? r : r instanceof PDFStream ? r.dict : undefined;
  }

  get(d: PDFDict | undefined, key: string): PDFObject | undefined {
    return d ? this.resolve(d.get(PDFName.of(key))) : undefined;
  }

  dict(d: PDFDict | undefined, key: string): PDFDict | undefined {
    return d ? this.asDict(d.get(PDFName.of(key))) : undefined;
  }

  array(d: PDFDict | undefined, key: string): PDFArray | undefined {
    const v = this.get(d, key);
    return v instanceof PDFArray ? v : undefined;
  }

  items(a: PDFArray | undefined): PDFObject[] {
    return a ? a.asArray().map((o) => this.resolve(o)!).filter(Boolean) : [];
  }

  name(d: PDFDict | undefined, key: string): string | undefined {
    const v = this.get(d, key);
    return v instanceof PDFName ? v.decodeText() : undefined;
  }

  text(d: PDFDict | undefined, key: string): string | undefined {
    const v = this.get(d, key);
    return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : undefined;
  }

  num(d: PDFDict | undefined, key: string): number | undefined {
    const v = this.get(d, key);
    return v instanceof PDFNumber ? v.asNumber() : undefined;
  }

  bool(d: PDFDict | undefined, key: string): boolean | undefined {
    const v = this.get(d, key);
    return v instanceof PDFBool ? v.asBoolean() : undefined;
  }

  /** An action and the actions chained after it with /Next. */
  actionChain(a: PDFObject | undefined, depth = 0): PDFDict[] {
    const d = this.asDict(a);
    if (!d || depth > 8) return [];
    const out = [d];
    const next = this.get(d, 'Next');
    if (next instanceof PDFArray) for (const n of next.asArray()) out.push(...this.actionChain(n, depth + 1));
    else if (next) out.push(...this.actionChain(next, depth + 1));
    return out;
  }
}

function refKey(r: PDFRef): string {
  return `${r.objectNumber} ${r.generationNumber}`;
}

function toPageRect(r: number[], g: PageGeometry): Rect {
  const [a, b, c, d, e, f] = g.transform;
  const pt = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
  const [x1, y1] = pt(r[0], r[1]);
  const [x2, y2] = pt(r[2], r[3]);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}

/** A media source from a file specification (string or dictionary) or an embedded stream. */
function sourceOf(R: Reader, spec: PDFObject | undefined): { source: VideoSource; name: string } | null {
  const o = R.resolve(spec);
  if (o instanceof PDFString || o instanceof PDFHexString) {
    const target = o.decodeText();
    return target ? { source: { kind: 'file', target }, name: target } : null;
  }
  if (!(o instanceof PDFDict)) return null;
  const fs = o;
  if (R.name(fs, 'FS') === 'URL') return null; // online media: not played inside the app
  const name = R.text(fs, 'UF') ?? R.text(fs, 'F') ?? R.text(fs, 'DOS') ?? R.text(fs, 'Unix') ?? '';
  const ef = R.dict(fs, 'EF');
  const raw = ef ? (ef.get(PDFName.of('UF')) ?? ef.get(PDFName.of('F'))) : undefined;
  if (raw instanceof PDFRef && R.resolve(raw) instanceof PDFRawStream) {
    return { source: { kind: 'embedded', ref: refKey(raw), name: name || 'embedded video' }, name: name || 'embedded video' };
  }
  return name ? { source: { kind: 'file', target: name }, name } : null;
}

function sourceKey(R: Reader, s: VideoSource): string {
  if (s.kind === 'file') return 'file:' + s.target.replace(/\\/g, '/').toLowerCase();
  // Overlays may repeat the annotation with a new copy of the file: name + size identify it.
  const stream = R.ctx.lookup(PDFRef.of(...(s.ref.split(' ').map(Number) as [number, number])));
  const size = stream instanceof PDFRawStream ? stream.contents.length : 0;
  return `embedded:${s.name.toLowerCase()}:${size}`;
}

/** Movie time: seconds, or [time timescale]. */
function movieTime(R: Reader, o: PDFObject | undefined): number | null {
  const v = R.resolve(o);
  if (v instanceof PDFNumber) return v.asNumber();
  if (v instanceof PDFArray && v.size() === 2) {
    const [t, s] = R.items(v);
    if (t instanceof PDFNumber && s instanceof PDFNumber && s.asNumber() > 0) return t.asNumber() / s.asNumber();
  }
  return null;
}

/** A media offset or time span (renditions): seconds. */
function spanSeconds(R: Reader, o: PDFObject | undefined): number | null {
  const d = R.asDict(o);
  if (!d) return null;
  const sub = R.dict(d, 'T');
  if (sub) return R.num(sub, 'V') ?? null; // media offset /S /T with a timespan
  return R.num(d, 'V') ?? null; // a timespan itself
}

interface Draft {
  spec: VideoSpec;
  label?: string;
  ref?: string;
}

function makeSpec(R: Reader, src: { source: VideoSource; name: string }, rect: Rect, extra: Partial<VideoSpec>): VideoSpec {
  const tiny = rect.w < 2 || rect.h < 2;
  return {
    id: videoId(sourceKey(R, src.source), rect),
    rect,
    source: src.source,
    name: src.name.split(/[\\/]/).pop() || src.name,
    mime: mimeFor(src.name),
    audio: isAudioFile(src.name) || tiny,
    autoplay: false,
    loop: false,
    start: 0,
    end: null,
    mute: false,
    popup: false,
    ...extra,
  };
}

/** multimedia's \movie: /Movie << /F file >> plus the activation dictionary /A. */
function parseMovie(R: Reader, annot: PDFDict, rect: Rect): Draft | null {
  const movie = R.dict(annot, 'Movie');
  const src = sourceOf(R, movie?.get(PDFName.of('F')));
  if (!src) return null;
  const a = R.get(annot, 'A');
  const act = a instanceof PDFDict ? a : undefined;
  const mode = R.name(act, 'Mode');
  const start = Math.max(0, movieTime(R, act?.get(PDFName.of('Start'))) ?? 0);
  const duration = movieTime(R, act?.get(PDFName.of('Duration')));
  const volume = R.num(act, 'Volume');
  const spec = makeSpec(R, src, rect, {
    loop: mode === 'Repeat' || mode === 'Palindrome',
    start,
    end: duration && duration > 0 ? start + duration : null,
    mute: volume !== undefined && volume <= 0,
  });
  return { spec, label: R.text(annot, 'T') };
}

/** A rendition (media, selector or clip section) as a playable source with play options. */
function parseRendition(R: Reader, r: PDFDict | undefined, depth = 0): { src: { source: VideoSource; name: string }; extra: Partial<VideoSpec> } | null {
  if (!r || depth > 4) return null;
  const kind = R.name(r, 'S');
  if (kind === 'SR') {
    for (const sub of R.items(R.array(r, 'R'))) {
      const found = parseRendition(R, R.asDict(sub), depth + 1);
      if (found) return found;
    }
    return null;
  }
  let clip = R.dict(r, 'C');
  let start = 0;
  let end: number | null = null;
  if (clip && R.name(clip, 'S') === 'MCS') {
    start = spanSeconds(R, clip.get(PDFName.of('B'))) ?? 0;
    end = spanSeconds(R, clip.get(PDFName.of('E')));
    clip = R.dict(clip, 'D');
  }
  if (!clip) return null;
  const src = sourceOf(R, clip.get(PDFName.of('D')));
  if (!src) return null;
  const mime = R.text(clip, 'CT');
  const params = R.dict(r, 'P');
  const pick = <T>(f: (d: PDFDict | undefined) => T | undefined): T | undefined => f(R.dict(params, 'MH')) ?? f(R.dict(params, 'BE'));
  const repeat = pick((d) => R.num(d, 'RC'));
  const volume = pick((d) => R.num(d, 'V'));
  const dur = pick((d) => {
    const dd = R.dict(d, 'D');
    return dd && R.name(dd, 'S') === 'T' ? (spanSeconds(R, dd.get(PDFName.of('T'))) ?? undefined) : undefined;
  });
  if (dur !== undefined && end === null) end = start + dur;
  return {
    src,
    extra: {
      mime: mime || mimeFor(src.name),
      audio: mime ? mime.startsWith('audio/') : isAudioFile(src.name),
      loop: repeat !== undefined && (repeat === 0 || repeat > 1),
      mute: volume === 0,
      start,
      end: end !== null && end > start ? end : null,
    },
  };
}

/** media9's \includemedia: a RichMedia annotation with the video as an embedded asset. */
function parseRichMedia(R: Reader, annot: PDFDict, rect: Rect): Draft | null {
  const content = R.dict(annot, 'RichMediaContent');
  if (!content) return null;
  const assets = new Map<string, PDFObject>();
  const walk = (node: PDFDict | undefined, depth: number) => {
    if (!node || depth > 10) return;
    const names = R.items(R.array(node, 'Names'));
    for (let i = 0; i + 1 < names.length; i += 2) {
      const n = names[i];
      if (n instanceof PDFString || n instanceof PDFHexString) assets.set(n.decodeText(), names[i + 1]);
    }
    for (const kid of R.items(R.array(node, 'Kids'))) walk(R.asDict(kid), depth + 1);
  };
  walk(R.dict(content, 'Assets'), 0);

  let found: { source: VideoSource; name: string } | null = null;
  let native = false;
  let vars = new URLSearchParams();
  for (const cfg of R.items(R.array(content, 'Configurations'))) {
    for (const inst of R.items(R.array(R.asDict(cfg), 'Instances'))) {
      const instance = R.asDict(inst);
      const asset = sourceOf(R, instance?.get(PDFName.of('Asset')));
      const flash = R.text(R.dict(instance, 'Params'), 'FlashVars') ?? '';
      if (asset && isMediaFile(asset.name)) {
        found = asset;
        native = true;
      } else if (flash) {
        const v = new URLSearchParams(flash);
        const source = v.get('source') ?? v.get('src') ?? '';
        if (source && isMediaFile(source)) {
          const embedded = assets.get(source);
          found = embedded ? sourceOf(R, embedded) : /^[a-z][a-z0-9+.-]+:\/\//i.test(source) ? null : { source: { kind: 'file', target: source }, name: source };
          vars = v;
        }
      }
      if (found) break;
    }
    if (found) break;
  }
  if (!found) {
    // No player instance names it: take the first video asset.
    for (const [name, fs] of assets) {
      if (!isMediaFile(name)) continue;
      found = sourceOf(R, fs);
      native = true;
      if (found) break;
    }
  }
  if (!found) return null;
  const activation = R.name(R.dict(R.dict(annot, 'RichMediaSettings'), 'Activation'), 'Condition') ?? 'XA';
  const onOpen = activation === 'PO' || activation === 'PV';
  const flag = (k: string) => (vars.get(k) ?? '').toLowerCase() === 'true';
  return {
    spec: makeSpec(R, found, rect, { autoplay: onOpen && (native || flag('autoPlay') || flag('autoplay')), loop: flag('loop') }),
  };
}

const MOVIE_OPS: Record<string, VideoOp> = { Play: 'play', Stop: 'stop', Pause: 'pause', Resume: 'resume' };
const RENDITION_OPS: Record<number, VideoOp> = { 0: 'play', 1: 'stop', 2: 'pause', 3: 'resume', 4: 'resume' };

/**
 * Videos and video buttons of one page. `pageIndex` is 0-based; `geometry` comes from pdf.js
 * so rectangles match the rendered page.
 */
export function parsePageMedia(lib: PDFDocument, pageIndex: number, geometry: PageGeometry): PageMedia {
  const R = new Reader(lib.context);
  const page = lib.getPage(pageIndex).node;
  const annots: { ref: string | null; dict: PDFDict; rect: Rect | null }[] = [];
  for (const raw of page.Annots()?.asArray() ?? []) {
    const dict = R.asDict(raw);
    if (!dict) continue;
    const flags = R.num(dict, 'F') ?? 0;
    const r = R.items(R.array(dict, 'Rect')).map((n) => (n instanceof PDFNumber ? n.asNumber() : NaN));
    const rect = r.length === 4 && r.every(Number.isFinite) && !(flags & (HIDDEN | NO_VIEW)) ? toPageRect(r, geometry) : null;
    annots.push({ ref: raw instanceof PDFRef ? refKey(raw) : null, dict, rect });
  }

  // Rendition actions anywhere on the page, by the screen annotation they play in.
  const renditionFor = new Map<string, PDFDict>();
  const allActions = (d: PDFDict): PDFDict[] => {
    const out = R.actionChain(d.get(PDFName.of('A')));
    const aa = R.dict(d, 'AA');
    if (aa) for (const [, v] of aa.entries()) out.push(...R.actionChain(v));
    return out;
  };
  for (const a of annots) {
    for (const act of allActions(a.dict)) {
      if (R.name(act, 'S') !== 'Rendition') continue;
      const an = act.get(PDFName.of('AN'));
      const target = an instanceof PDFRef ? refKey(an) : a.ref;
      const r = R.dict(act, 'R');
      if (target && r && !renditionFor.has(target)) renditionFor.set(target, r);
    }
  }

  const drafts: Draft[] = [];
  const byRef = new Map<string, VideoSpec>();
  const byLabel = new Map<string, VideoSpec>();
  for (const a of annots) {
    if (!a.rect) continue;
    const subtype = R.name(a.dict, 'Subtype');
    let draft: Draft | null = null;
    if (subtype === 'Movie') draft = parseMovie(R, a.dict, a.rect);
    else if (subtype === 'RichMedia') draft = parseRichMedia(R, a.dict, a.rect);
    else if (subtype === 'Screen' && a.ref) {
      const found = parseRendition(R, renditionFor.get(a.ref));
      if (found) draft = { spec: makeSpec(R, found.src, a.rect, found.extra) };
    }
    if (!draft) continue;
    draft.ref = a.ref ?? undefined;
    drafts.push(draft);
    if (a.ref) byRef.set(a.ref, draft.spec);
    if (draft.label) byLabel.set(draft.label, draft.spec);
  }
  if (!drafts.length) return { videos: [], links: [] };

  /** The video a Movie or Rendition action controls, and how. */
  const targetOf = (act: PDFDict, self: string | null): { spec: VideoSpec; op: VideoOp } | null => {
    const s = R.name(act, 'S');
    if (s === 'Movie') {
      const an = act.get(PDFName.of('Annotation'));
      const t = R.text(act, 'T');
      const spec = (an instanceof PDFRef ? byRef.get(refKey(an)) : undefined) ?? (t !== undefined ? byLabel.get(t) : undefined);
      return spec ? { spec, op: MOVIE_OPS[R.name(act, 'Operation') ?? 'Play'] ?? 'play' } : null;
    }
    if (s === 'Rendition') {
      const an = act.get(PDFName.of('AN'));
      const spec = byRef.get(an instanceof PDFRef ? refKey(an) : (self ?? ''));
      const op = RENDITION_OPS[R.num(act, 'OP') ?? 0];
      return spec && op ? { spec, op } : null;
    }
    return null;
  };

  // Autostart: page-open actions of the page and of annotations (multimedia's autostart widget).
  const openActions: { act: PDFDict; self: string | null }[] = [];
  const pageAA = R.dict(page, 'AA');
  for (const act of R.actionChain(pageAA?.get(PDFName.of('O')))) openActions.push({ act, self: null });
  for (const a of annots) {
    const aa = R.dict(a.dict, 'AA');
    for (const key of ['PO', 'PV']) for (const act of R.actionChain(aa?.get(PDFName.of(key)))) openActions.push({ act, self: a.ref });
  }
  for (const { act, self } of openActions) {
    const t = targetOf(act, self);
    if (t && (t.op === 'play' || t.op === 'resume')) t.spec.autoplay = true;
  }

  // Buttons: links and widgets with a Movie or Rendition action (\hyperlinkmovie).
  const links: VideoLink[] = [];
  for (const a of annots) {
    if (!a.rect || a.rect.w < 1 || a.rect.h < 1) continue;
    const subtype = R.name(a.dict, 'Subtype');
    if (subtype !== 'Link' && subtype !== 'Widget') continue;
    for (const act of R.actionChain(a.dict.get(PDFName.of('A')))) {
      const t = targetOf(act, a.ref);
      if (t) {
        links.push({ rect: a.rect, videoId: t.spec.id, op: t.op });
        break;
      }
    }
  }
  return { videos: drafts.map((d) => d.spec), links };
}

/** Bytes of a file embedded in the PDF (object "num gen"), decompressed. */
export function embeddedFileData(lib: PDFDocument, ref: string): Uint8Array {
  const [num, gen] = ref.split(' ').map(Number);
  const obj = lib.context.lookup(PDFRef.of(num, gen));
  if (!(obj instanceof PDFRawStream)) throw new Error('the embedded file was not found in the PDF');
  return decodePDFRawStream(obj).decode();
}
