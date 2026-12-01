// M14 export — side-by-side: two attempts (from this clip or from a saved session of another clip)
// drawn next to each other, synced by height on the route or by time since the start. Each side has
// its own video element and renderer (the normal frame drawing, follow cam on); the pair is composed
// on one 1080×1920 canvas, shown in the compare dialog and exported as MP4.
import type { Analysis, Attempt } from '../types';
import type { Renderer, ShowKey, StyleName, ViewState } from '../render';
import type { EnvText } from '../environment';
import { drawFrame, STYLES } from '../render';
import { alignAttempts, pairAt, pairCount, type Side, type SyncMode } from '../core/compare';
import { seekTo, clampTime } from '../media';
import { encodeCanvas, OUT_FPS, type ExportProgress } from './video';

export const COMPARE_W = 1080, COMPARE_H = 1920;
const HEAD = 170, GAP = 6;

export interface CompareSide {
  r: Renderer; D: Analysis; att: Attempt; side: Side;
  name: string;          // "ATTEMPT 2" or "ATTEMPT 1 · 12 NOV"
}

const SHOW: Record<ShowKey, number> = { skel: 1, com: 1, limbs: 0, holds: 1, angles: 0, hud: 0, crux: 0, load: 0, ghost: 0 };

/** A renderer for one side: its own canvas and video element. */
export function makeSide(o: { D: Analysis; att: Attempt; video: HTMLVideoElement; style: StyleName; env: EnvText; name: string }): CompareSide {
  const cv = document.createElement('canvas');
  cv.width = (COMPARE_W - GAP) / 2; cv.height = COMPARE_H - HEAD;
  const s: ViewState = {
    D: o.D, style: o.style, show: { ...SHOW }, frame: 'reel', zoom: 1, busy: false, livePose: null,
    endCard: 0, routeProg: null, endCardAlpha: null, cruxFreeze: null, sendFreeze: null, routeBg: null, routePhoto: null, labelMarks: null,
  };
  const r: Renderer = { cv, ctx: cv.getContext('2d')!, video: o.video, s, env: () => o.env, route: () => ({ label: '', tagHex: null, gym: '' }) };
  return { r, D: o.D, att: o.att, side: { comH: o.D.comH, i0: o.att.i0, i1: o.att.i1, fps: o.D.fps }, name: o.name };
}

export interface Pair { a: CompareSide; b: CompareSide; mode: SyncMode; map: Int32Array; total: number; title: string; }

export function makePair(a: CompareSide, b: CompareSide, mode: SyncMode, title: string): Pair {
  return { a, b, mode, title, map: alignAttempts(a.side, b.side, mode), total: pairCount(a.side, OUT_FPS) };
}

const tOf = (D: Analysis, f: number) => D.t0 + (f + 0.25) / D.fps;

/** Seek both videos to output frame n of the pair and draw it on cv (1080×1920). */
export async function drawPair(cv: HTMLCanvasElement, p: Pair, n: number): Promise<void> {
  const { fa, ib, bShort } = pairAt(p.map, p.a.side, p.b.side, n, OUT_FPS);
  const ta = tOf(p.a.D, fa), tb = tOf(p.b.D, ib);
  await Promise.all([seekTo(p.a.r.video, clampTime(p.a.r.video, ta)), seekTo(p.b.r.video, clampTime(p.b.r.video, tb))]);
  drawFrame(p.a.r, ta); drawFrame(p.b.r, tb);
  const ctx = cv.getContext('2d')!, st = STYLES[p.a.r.s.style], W = cv.width, u = W / 1080, pw = (W - GAP * u) / 2;
  ctx.fillStyle = '#0A0B0D'; ctx.fillRect(0, 0, W, cv.height);
  ctx.drawImage(p.a.r.cv, 0, HEAD * u, pw, cv.height - HEAD * u);
  ctx.drawImage(p.b.r.cv, pw + GAP * u, HEAD * u, pw, cv.height - HEAD * u);
  // header: title and how the two sides are synced
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = st.text; ctx.font = `700 ${46 * u}px "Space Grotesk"`; ctx.fillText(p.title || 'SIDE BY SIDE', 36 * u, 74 * u);
  ctx.fillStyle = st.accent; ctx.font = `600 ${26 * u}px "JetBrains Mono"`;
  ctx.fillText(p.mode === 'height' ? 'SYNCED BY HEIGHT ON THE ROUTE' : 'SYNCED BY TIME SINCE THE START', 36 * u, 124 * u);
  ctx.textAlign = 'right'; ctx.fillStyle = st.mute; ctx.font = `700 ${24 * u}px "Space Grotesk"`; ctx.fillText('CLIMB/POSE', W - 36 * u, 74 * u);
  // labels on each side
  const label = (s: CompareSide, x: number, f: number, short: boolean) => {
    const i = Math.round(f), h = s.D.comH[i], dt = (f - s.att.i0) / s.D.fps;
    const status = s.att.sent ? 'SENT ✓' : 'NOT SENT';
    ctx.textAlign = 'left';
    ctx.font = `700 ${28 * u}px "Space Grotesk"`;
    const w = Math.max(ctx.measureText(s.name).width, 200 * u) + 36 * u;
    ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.beginPath(); ctx.roundRect(x + 18 * u, (HEAD + 18) * u, w, 112 * u, 14 * u); ctx.fill();
    ctx.fillStyle = st.text; ctx.fillText(s.name, x + 36 * u, (HEAD + 58) * u);
    ctx.font = `700 ${22 * u}px "JetBrains Mono"`; ctx.fillStyle = s.att.sent ? '#FFD23F' : '#FF4D5E'; ctx.fillText(status, x + 36 * u, (HEAD + 90) * u);
    ctx.fillStyle = st.mute; ctx.fillText(`+${dt.toFixed(1)} s${isFinite(h) ? ` · ${h.toFixed(1)} m` : ''}`, x + 36 * u, (HEAD + 118) * u);
    if (short) {
      const msg = 'DID NOT GET THIS HIGH', mw = ctx.measureText(msg).width + 32 * u, y = cv.height - 90 * u;
      ctx.fillStyle = 'rgba(255,77,94,.88)'; ctx.beginPath(); ctx.roundRect(x + (pw - mw) / 2, y, mw, 50 * u, 12 * u); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(msg, x + pw / 2, y + 34 * u);
    }
  };
  label(p.a, 0, fa, false); label(p.b, pw + GAP * u, ib, bShort);
}

/** The whole pair as an MP4 (WebCodecs), plus a 1 s hold on the last frame. */
export async function renderPairVideo(cv: HTMLCanvasElement, p: Pair, onProgress?: ExportProgress): Promise<Blob> {
  const hold = OUT_FPS, total = p.total + hold;
  async function* frames() {
    for (let n = 0; n < p.total; n++) { await drawPair(cv, p, n); yield; }
    for (let q = 0; q < hold; q++) yield;
  }
  return encodeCanvas(cv, total, frames(), onProgress);
}
