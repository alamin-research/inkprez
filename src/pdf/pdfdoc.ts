import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { pointInRect } from '../core/geometry.ts';
import type { Rect } from '../core/types.ts';
import type { VideoOp } from '../core/video.ts';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const assetUrl = (rel: string) => new URL(rel, document.baseURI).href;

export interface PageInfo {
  width: number;
  height: number;
  /** pdf.js viewport transform at scale 1 (PDF user space -> display space). */
  transform: number[];
}

export interface PdfLink {
  rect: Rect;
  page?: number; // internal destination (0-based)
  url?: string; // external link
  action?: string; // named action: NextPage, PrevPage, FirstPage, LastPage, ...
  video?: { id: string; op: VideoOp }; // a video on the slide, or a button that controls one
}

export interface RenderRequest {
  page: number;
  region: Rect;
  width: number; // device pixels
  height: number;
  priority?: number;
  /** false: do not keep the result in the shared cache (large one-off renders). */
  cache?: boolean;
}

export interface RenderHandle {
  promise: Promise<HTMLCanvasElement | null>;
  cancel(): void;
}

interface Job {
  key: string;
  req: RenderRequest;
  priority: number;
  seq: number;
  started: boolean;
  consumers: number;
  waiters: ((c: HTMLCanvasElement | null) => void)[];
}

function renderKey(r: RenderRequest): string {
  const g = r.region;
  return `${r.page}|${g.x.toFixed(2)},${g.y.toFixed(2)},${g.w.toFixed(2)},${g.h.toFixed(2)}|${r.width}x${r.height}`;
}

/**
 * A loaded PDF (pdf.js) with a small render scheduler: requests are prioritised, deduplicated,
 * cancellable, and results are kept in an LRU bitmap cache so slide changes are instant.
 */
export class PdfDoc {
  static maxCachePixels = 64e6;
  static maxActive = 2;

  readonly proxy: PDFDocumentProxy;
  readonly pages: PageInfo[];
  readonly labels: (string | null)[] | null;
  readonly fingerprint: string | null;

  private cache = new Map<string, HTMLCanvasElement>();
  private cachePixels = 0;
  private jobs = new Map<string, Job>();
  private active = 0;
  private seq = 0;
  private links = new Map<number, Promise<PdfLink[]>>();
  private annots = new Map<number, Promise<Record<string, unknown>[]>>();
  private destroyed = false;

  private constructor(proxy: PDFDocumentProxy, pages: PageInfo[], labels: (string | null)[] | null, fingerprint: string | null) {
    this.proxy = proxy;
    this.pages = pages;
    this.labels = labels;
    this.fingerprint = fingerprint;
  }

  static async load(bytes: Uint8Array): Promise<PdfDoc> {
    const task = pdfjs.getDocument({
      data: bytes.slice(), // the buffer is transferred to the worker; keep the caller's copy
      cMapUrl: assetUrl('pdfjs/cmaps/'),
      cMapPacked: true,
      standardFontDataUrl: assetUrl('pdfjs/standard_fonts/'),
      wasmUrl: assetUrl('pdfjs/wasm/'),
      iccUrl: assetUrl('pdfjs/iccs/'),
      enableXfa: false,
      // Warnings such as "Unimplemented annotation type Movie" are of no use to presenters.
      verbosity: pdfjs.VerbosityLevel.ERRORS,
    });
    const proxy = await task.promise;
    const rawLabels = await proxy.getPageLabels().catch(() => null);
    const pages = await Promise.all(
      Array.from({ length: proxy.numPages }, async (_, i) => {
        const page = await proxy.getPage(i + 1);
        const vp = page.getViewport({ scale: 1 });
        return { width: vp.width, height: vp.height, transform: Array.from(vp.transform as number[]) };
      }),
    );
    const labels = rawLabels && rawLabels.length === proxy.numPages ? rawLabels : null;
    return new PdfDoc(proxy, pages, labels, proxy.fingerprints?.[0] ?? null);
  }

  get numPages(): number {
    return this.pages.length;
  }

  /** Synchronous cache lookup. */
  peek(req: RenderRequest): HTMLCanvasElement | null {
    const key = renderKey(req);
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
    }
    return hit ?? null;
  }

  render(req: RenderRequest): RenderHandle {
    const hit = this.peek(req);
    if (hit || this.destroyed) return { promise: Promise.resolve(hit), cancel() {} };
    const key = renderKey(req);
    let job = this.jobs.get(key);
    if (!job) {
      job = { key, req, priority: req.priority ?? 0, seq: 0, started: false, consumers: 0, waiters: [] };
      this.jobs.set(key, job);
    }
    job.priority = Math.max(job.priority, req.priority ?? 0);
    job.seq = ++this.seq; // newest request wins among equal priorities
    job.consumers++;
    let resolveFn!: (c: HTMLCanvasElement | null) => void;
    const promise = new Promise<HTMLCanvasElement | null>((res) => (resolveFn = res));
    job.waiters.push(resolveFn);
    const j = job;
    let cancelled = false;
    queueMicrotask(() => this.pump());
    return {
      promise,
      cancel: () => {
        if (cancelled) return;
        cancelled = true;
        j.consumers--;
        resolveFn(null);
        if (j.consumers <= 0 && !j.started) this.jobs.delete(j.key);
      },
    };
  }

  private pump(): void {
    while (this.active < PdfDoc.maxActive && !this.destroyed) {
      let best: Job | null = null;
      for (const j of this.jobs.values()) {
        if (j.started || j.consumers <= 0) continue;
        if (!best || j.priority > best.priority || (j.priority === best.priority && j.seq > best.seq)) best = j;
      }
      if (!best) return;
      void this.run(best);
    }
  }

  private async run(job: Job): Promise<void> {
    job.started = true;
    this.active++;
    let result: HTMLCanvasElement | null = null;
    try {
      const { page: index, region, width, height } = job.req;
      const page = await this.proxy.getPage(index + 1);
      const scale = width / region.w;
      const viewport = page.getViewport({ scale, offsetX: -region.x * scale, offsetY: -region.y * scale });
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      await page.render({ canvas, viewport, background: '#ffffff' }).promise;
      result = canvas;
      if (job.req.cache !== false) this.store(job.key, canvas);
    } catch (e) {
      if (!this.destroyed) console.warn('PDF render failed', e);
    } finally {
      this.active--;
      this.jobs.delete(job.key);
      for (const w of job.waiters) w(result);
      this.pump();
    }
  }

  private store(key: string, canvas: HTMLCanvasElement): void {
    this.cache.set(key, canvas);
    this.cachePixels += canvas.width * canvas.height;
    for (const [k, c] of this.cache) {
      if (this.cachePixels <= PdfDoc.maxCachePixels || this.cache.size <= 4) break;
      this.cache.delete(k);
      this.cachePixels -= c.width * c.height;
      c.width = c.height = 0; // release the backing store promptly
    }
  }

  /** Links on a page, in page (display) coordinates. */
  getLinks(pageIndex: number): Promise<PdfLink[]> {
    let p = this.links.get(pageIndex);
    if (!p) {
      p = this.loadLinks(pageIndex).catch(() => []);
      this.links.set(pageIndex, p);
    }
    return p;
  }

  /** pdf.js data of a page's annotations (cached). */
  annotations(pageIndex: number): Promise<Record<string, unknown>[]> {
    let p = this.annots.get(pageIndex);
    if (!p) {
      p = this.proxy
        .getPage(pageIndex + 1)
        .then((page) => page.getAnnotations({ intent: 'display' }) as Promise<Record<string, unknown>[]>)
        .catch(() => []);
      this.annots.set(pageIndex, p);
    }
    return p;
  }

  /** A rectangle [x1 y1 x2 y2] in PDF user space, in page units. */
  pageRect(pageIndex: number, r: number[]): Rect {
    const [a, b, c, d, e, f] = this.pages[pageIndex].transform;
    const x1 = a * r[0] + c * r[1] + e;
    const y1 = b * r[0] + d * r[1] + f;
    const x2 = a * r[2] + c * r[3] + e;
    const y2 = b * r[2] + d * r[3] + f;
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  }

  private async loadLinks(pageIndex: number): Promise<PdfLink[]> {
    const annots = await this.annotations(pageIndex);
    const out: PdfLink[] = [];
    for (const a of annots) {
      if (a.subtype !== 'Link' || !Array.isArray(a.rect)) continue;
      const rect = this.pageRect(pageIndex, a.rect as number[]);
      if (a.dest) {
        const page = await this.resolveDest(a.dest);
        if (page !== null) out.push({ rect, page });
      } else if (typeof a.url === 'string') {
        out.push({ rect, url: a.url });
      } else if (typeof a.action === 'string') {
        out.push({ rect, action: a.action });
      }
    }
    return out;
  }

  private async resolveDest(dest: unknown): Promise<number | null> {
    try {
      const explicit = typeof dest === 'string' ? await this.proxy.getDestination(dest) : dest;
      if (!Array.isArray(explicit) || explicit.length === 0) return null;
      const ref = explicit[0];
      if (ref && typeof ref === 'object') return await this.proxy.getPageIndex(ref as never);
      if (Number.isInteger(ref)) return ref as number;
    } catch {
      /* unresolvable destination */
    }
    return null;
  }

  /** Words of the page text inside each region (used to detect overlays in notes mode). */
  async wordsIn(pageIndex: number, regions: Rect[]): Promise<string[][]> {
    const page = await this.proxy.getPage(pageIndex + 1);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const out: string[][] = regions.map(() => []);
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      regions.forEach((r, i) => {
        if (pointInRect(x, y, r)) out[i].push(...it.str.split(/\s+/).filter(Boolean));
      });
    }
    return out;
  }

  destroy(): void {
    this.destroyed = true;
    for (const j of this.jobs.values()) for (const w of j.waiters) w(null);
    this.jobs.clear();
    for (const c of this.cache.values()) c.width = c.height = 0;
    this.cache.clear();
    void this.proxy.loadingTask.destroy();
  }
}
