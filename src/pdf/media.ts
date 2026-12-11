import { PDFDocument } from 'pdf-lib';
import { basename } from '../core/util.ts';
import {
  NO_MEDIA,
  VideoLoadError,
  isAudioFile,
  isSmallLink,
  mimeFor,
  parseMediaLink,
  videoId,
  type PageMedia,
  type VideoSpec,
} from '../core/video.ts';
import type { Platform } from '../platform/platform.ts';
import { embeddedFileData, parsePageMedia } from './media-parse.ts';
import type { PdfDoc } from './pdfdoc.ts';

/** Annotation types that can carry a video (their details need the PDF objects). */
const MEDIA_ANNOTATIONS = new Set(['Movie', 'Screen', 'RichMedia']);

/**
 * The videos of a document, found page by page when first needed. pdf.js tells which pages
 * have video links or media annotations; only then are the PDF objects read with pdf-lib
 * (once per document), so PDFs without videos cost nothing extra.
 */
export class MediaIndex {
  private readonly doc: PdfDoc;
  private readonly bytes: Uint8Array;
  private lib: Promise<PDFDocument> | null = null;
  private readonly pending = new Map<number, Promise<PageMedia>>();
  private readonly known = new Map<number, PageMedia>();
  private readonly urls = new Map<string, Promise<string>>();
  private destroyed = false;

  constructor(doc: PdfDoc, bytes: Uint8Array) {
    this.doc = doc;
    this.bytes = bytes;
  }

  /** Media of a page if it was already read. */
  peek(page: number): PageMedia | undefined {
    return this.known.get(page);
  }

  forPage(page: number): Promise<PageMedia> {
    let p = this.pending.get(page);
    if (!p) {
      p = this.scan(page)
        .catch((e: unknown) => {
          if (!this.destroyed) console.warn(`Could not read the videos of page ${page + 1}`, e);
          return NO_MEDIA;
        })
        .then((m) => {
          this.known.set(page, m);
          return m;
        });
      this.pending.set(page, p);
    }
    return p;
  }

  private async scan(page: number): Promise<PageMedia> {
    if (page < 0 || page >= this.doc.numPages) return NO_MEDIA;
    const annots = await this.doc.annotations(page);
    const geometry = this.doc.pages[page];
    const linked: VideoSpec[] = [];
    let needsObjects = false;
    for (const a of annots) {
      if (MEDIA_ANNOTATIONS.has(String(a.subtype))) needsObjects = true;
      if (a.subtype !== 'Link' || !Array.isArray(a.rect)) continue;
      const target = typeof a.unsafeUrl === 'string' ? a.unsafeUrl : typeof a.url === 'string' ? a.url : null;
      const link = target ? parseMediaLink(target) : null;
      if (!link) continue;
      const rect = this.doc.pageRect(page, a.rect as number[]);
      const o = link.options;
      const audio = isAudioFile(link.path);
      linked.push({
        id: videoId('file:' + link.path.replace(/\\/g, '/').toLowerCase(), rect),
        rect,
        source: { kind: 'file', target: link.path },
        name: basename(link.path),
        mime: mimeFor(link.path),
        audio,
        autoplay: o.autostart,
        loop: o.loop,
        start: o.start,
        end: o.end,
        mute: o.mute,
        popup: !audio && isSmallLink(rect, geometry.width, geometry.height),
      });
    }
    let fromObjects: PageMedia = NO_MEDIA;
    if (needsObjects) {
      const lib = await this.pdfLib();
      if (this.destroyed) return NO_MEDIA;
      if (!lib.isEncrypted) fromObjects = parsePageMedia(lib, page, geometry);
    }
    if (!linked.length) return fromObjects;
    return { videos: [...fromObjects.videos, ...linked], links: fromObjects.links };
  }

  private pdfLib(): Promise<PDFDocument> {
    this.lib ??= PDFDocument.load(this.bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    return this.lib;
  }

  /** A URL for a video embedded in the PDF (valid until destroy). */
  embeddedUrl(ref: string, mime: string | null): Promise<string> {
    let p = this.urls.get(ref);
    if (!p) {
      p = this.pdfLib().then((lib) => {
        let data: Uint8Array;
        try {
          data = embeddedFileData(lib, ref);
        } catch (e) {
          throw new VideoLoadError('other', `the video embedded in the PDF could not be read (${e instanceof Error ? e.message : String(e)})`);
        }
        return URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: mime ?? 'application/octet-stream' }));
      });
      this.urls.set(ref, p);
    }
    return p;
  }

  destroy(): void {
    this.destroyed = true;
    for (const p of this.urls.values()) void p.then((u) => URL.revokeObjectURL(u), () => {});
    this.urls.clear();
    this.lib = null;
  }
}

/** The URL a video element loads for a video of the PDF at `pdfPath`. */
export async function resolveVideoUrl(p: Platform, pdfPath: string | null, media: MediaIndex | null, spec: VideoSpec): Promise<string> {
  const src = spec.source;
  if (src.kind === 'embedded') {
    if (!media) throw new VideoLoadError('other', 'the PDF is not loaded');
    return media.embeddedUrl(src.ref, spec.mime);
  }
  if (!pdfPath) throw new VideoLoadError('missing', `${spec.name} cannot be found without the location of the PDF`);
  return (await p.mediaFile(pdfPath, src.target)).url;
}
