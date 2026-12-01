// Compare attempts — line up two attempts on the same route by how high the climber has got, so
// a frame of one attempt can be shown next to the matching moment of another. Pure.
import type { Attempt, F32 } from '../../types';

type Span = Pick<Attempt, 'i0' | 'i1'>;

/** Running max of CoM height above the floor over an attempt (progress up the route). */
function progress(comH: F32, a: Span): Float32Array {
  const out = new Float32Array(Math.max(0, a.i1 - a.i0));
  let best = -Infinity;
  for (let i = a.i0; i < a.i1; i++) { const h = comH[i]; if (isFinite(h) && h > best) best = h; out[i - a.i0] = best; }
  return out;
}

/** One attempt to compare: its CoM height track (from its own analysis), frame span and frame rate. */
export interface Side extends Span { comH: F32; fps: number; }
export type SyncMode = 'height' | 'time';

/** For every frame of attempt a: the matching frame of attempt b. 'height': the frame where b first
 *  got as high (-1 if b never did). 'time': the same time since the attempt started (b holds its
 *  last frame once it is over). The two attempts may come from different clips. */
export function alignAttempts(a: Side, b: Side, mode: SyncMode): Int32Array {
  const n = Math.max(0, a.i1 - a.i0), out = new Int32Array(n).fill(-1);
  if (mode === 'time') {
    for (let k = 0; k < n; k++) out[k] = Math.min(b.i1 - 1, b.i0 + Math.round((k * b.fps) / a.fps));
    return out;
  }
  const pa = progress(a.comH, a), pb = progress(b.comH, b);
  let j = 0;
  for (let k = 0; k < n; k++) {
    if (!isFinite(pa[k])) continue;
    while (j < pb.length && !(pb[j] >= pa[k])) j++;
    if (j >= pb.length) break; // b never got this high; neither will later (higher) frames
    out[k] = b.i0 + j;
  }
  return out;
}

/** For every frame of attempt a: the frame of attempt b where b first got as high (or -1 if b never
 *  did). Both attempts from the same analysis. */
export const alignByHeight = (comH: F32, a: Span, b: Span): Int32Array =>
  alignAttempts({ ...a, comH, fps: 1 }, { ...b, comH, fps: 1 }, 'height');

/** The frame where the attempt was highest (CoM). */
export function highFrame(comH: F32, a: Span): number {
  let best = a.i0, h = -Infinity;
  for (let i = a.i0; i < a.i1; i++) if (isFinite(comH[i]) && comH[i] > h) { h = comH[i]; best = i; }
  return best;
}

/** Output frames of a side-by-side video at outFps: as long as attempt a. */
export const pairCount = (a: Side, outFps: number): number => Math.max(1, Math.round(((a.i1 - a.i0) / a.fps) * outFps));

/** Output frame n: the frame (fractional) of a, the frame of b, and whether b never got this high
 *  (then b is held at its own high point). */
export function pairAt(map: Int32Array, a: Side, b: Side, n: number, outFps: number): { fa: number; ib: number; bShort: boolean } {
  const fa = Math.min(a.i1 - 1, a.i0 + (n * a.fps) / outFps), j = map[Math.min(map.length - 1, Math.floor(fa - a.i0))] ?? -1;
  return j >= 0 ? { fa, ib: j, bShort: false } : { fa, ib: highFrame(b.comH, b), bShort: true };
}

/** The attempt to compare with: a sent one if there is one, else the one that got highest. */
export function pickGhost(attempts: Attempt[], current: Attempt): Attempt | null {
  const others = attempts.filter((a) => a.n !== current.n);
  if (!others.length) return null;
  const sent = others.filter((a) => a.sent);
  const pool = sent.length ? sent : others;
  return pool.reduce((b, a) => (a.highComM > b.highComM ? a : b));
}
