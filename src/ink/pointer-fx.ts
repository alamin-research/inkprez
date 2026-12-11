import type { PointerState, Rect } from '../core/types.ts';
import type { MediaFrame, SlideView } from '../ui/slide-view.ts';
import { LASER_TRAIL_MS, drawItems, drawLaser, drawPattern, type LaserPoint } from './canvas-render.ts';

/** Laser trail and style, kept by each window so the trail can fade after the pointer leaves. */
export interface LaserTrail {
  points: LaserPoint[];
  color: string;
  size: number;
}

export function newLaserTrail(): LaserTrail {
  return { points: [], color: '#ff1f1f', size: 10 };
}

/** Record a new pointer position (laser mode keeps a short trail). */
export function trackPointer(trail: LaserTrail, state: PointerState | null): void {
  if (!state || state.mode !== 'laser') return;
  trail.points.push({ x: state.x, y: state.y, t: performance.now() });
  if (trail.points.length > 64) trail.points.splice(0, trail.points.length - 64);
  trail.color = state.color;
  trail.size = state.size;
}

/**
 * Draw the pointer on a view's live layer. `ctx` must carry the page transform (as returned
 * by SlideView.liveContext). Returns true while the laser trail still needs animation frames.
 * `onAsset` is called when a sharper magnifier image becomes available.
 */
export function drawPointer(view: SlideView, ctx: CanvasRenderingContext2D, state: PointerState | null, trail: LaserTrail, onAsset: () => void): boolean {
  if (state?.mode === 'magnifier') drawMagnifier(view, ctx, state, onAsset);
  else if (state?.mode === 'blur') drawBlur(view, ctx, state);
  // The lens and the blur copy the picture underneath: keep redrawing while a video plays.
  const video = (state?.mode === 'magnifier' || state?.mode === 'blur') && !!view.mediaHooks?.playing();

  if (!trail.points.length) return video;
  const now = performance.now();
  const laserOn = state?.mode === 'laser';
  drawLaser(ctx, trail.points, trail.color, trail.size, now, laserOn);
  const keep = trail.points.filter((p) => now - p.t < LASER_TRAIL_MS);
  if (laserOn && !keep.length) keep.push(trail.points.at(-1)!);
  trail.points = keep;
  const fading = trail.points.some((p) => now - p.t < LASER_TRAIL_MS);
  if (!fading && !laserOn) trail.points = [];
  return fading || video;
}

/** Draw video frames like the video layer shows them (fitted, black bars, dimmed backdrop). */
function drawFrames(ctx: CanvasRenderingContext2D, frames: MediaFrame[], region: Rect): void {
  for (const f of frames) {
    if (f.backdrop) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.fillRect(region.x, region.y, region.w, region.h);
    }
    const r = f.rect;
    ctx.fillStyle = '#000';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const vw = f.el.videoWidth;
    const vh = f.el.videoHeight;
    if (!vw || !vh) continue;
    const s = Math.min(r.w / vw, r.h / vh);
    ctx.drawImage(f.el, r.x + (r.w - vw * s) / 2, r.y + (r.h - vh * s) / 2, vw * s, vh * s);
  }
}

/** A round lens that shows the slide magnified around the pointer. */
function drawMagnifier(view: SlideView, ctx: CanvasRenderingContext2D, p: PointerState, onAsset: () => void): void {
  const c = view.current;
  if (!c || !view.base.width) return;
  const g = c.region;
  const r = Math.max(1, p.size / 2);
  const z = Math.max(1, p.zoom);
  const unit = 1 / view.cssScale; // one CSS pixel in page units

  ctx.save();
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.clip();
  // Magnify about the pointer so the point under it stays in place.
  ctx.translate(p.x, p.y);
  ctx.scale(z, z);
  ctx.translate(-p.x, -p.y);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(g.x, g.y, g.w, g.h);
  if (c.source.kind === 'blank') {
    drawPattern(ctx, c.source.pattern, c.source.width, c.source.height);
    drawItems(ctx, c.items);
  } else {
    const sharp = view.hires(z, onAsset);
    if (sharp) {
      ctx.drawImage(sharp, g.x, g.y, g.w, g.h);
      drawItems(ctx, c.items); // vector ink stays crisp at any zoom
    } else {
      ctx.drawImage(view.base, g.x, g.y, g.w, g.h); // already contains the ink
    }
    const frames = view.mediaHooks?.frames() ?? [];
    if (frames.length) {
      drawFrames(ctx, frames, g);
      ctx.beginPath();
      for (const f of frames) {
        const r = f.backdrop ? g : f.rect;
        ctx.rect(r.x, r.y, r.w, r.h);
      }
      ctx.clip();
      drawItems(ctx, c.items); // the ink stays on top of the video
    }
  }
  ctx.restore();

  // Rim: white ring with a soft shadow and a thin dark edge, visible on any slide.
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 14;
  ctx.lineWidth = 3 * unit;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.2 * unit;
  ctx.strokeStyle = 'rgba(30, 34, 44, 0.6)';
  ctx.beginPath();
  ctx.arc(p.x, p.y, r + 1.6 * unit, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Blur everything except a round area around the pointer (soft edge). */
function drawBlur(view: SlideView, ctx: CanvasRenderingContext2D, p: PointerState): void {
  const c = view.current;
  if (!c || !view.base.width) return;
  const s = view.base.width / c.region.w; // device pixels per page unit
  const blurred = view.blurred(Math.max(0.5, p.blur * s));
  if (!blurred) return;
  const cx = (p.x - c.region.x) * s;
  const cy = (p.y - c.region.y) * s;
  const R = Math.max(1, (p.size / 2) * s);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(blurred, 0, 0);
  const frames = view.mediaHooks?.frames() ?? [];
  if (frames.length) {
    // Videos are above the slide bitmap: blur their current frame as well.
    ctx.save();
    ctx.setTransform(s, 0, 0, s, -c.region.x * s, -c.region.y * s);
    ctx.filter = `blur(${Math.max(0.5, p.blur * s).toFixed(1)}px)`;
    drawFrames(ctx, frames, c.region);
    ctx.restore();
  }
  // Punch the sharp hole into the blurred overlay.
  ctx.globalCompositeOperation = 'destination-out';
  const hole = ctx.createRadialGradient(cx, cy, R * 0.82, cx, cy, R);
  hole.addColorStop(0, 'rgba(0, 0, 0, 1)');
  hole.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
