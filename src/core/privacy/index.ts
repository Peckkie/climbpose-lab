// Privacy — where other people's heads are, so exports can pixelate them. Detections come from a
// multi-person pose pass on sampled frames (pose/people.ts); the climber is the detection that sits
// on the analysed skeleton and is left alone. Pure.
import type { Analysis } from '../../types';

export type Box = [number, number, number, number]; // x0, y0, x1, y1 in video pixels

/** Head box from one person's first 13 landmarks (normalised x, y; nose…mouth, shoulders 11–12). */
export function headBox(lm: ArrayLike<number>, vw: number, vh: number): { box: Box; cx: number; cy: number } {
  const P = (k: number): [number, number] => [lm[3 * k] * vw, lm[3 * k + 1] * vh];
  let cx = 0, cy = 0;
  for (let k = 0; k <= 10; k++) { const [x, y] = P(k); cx += x / 11; cy += y / 11; }
  const d = (a: number, b: number) => Math.hypot(P(a)[0] - P(b)[0], P(a)[1] - P(b)[1]);
  const s = Math.max(d(7, 8) * 0.9, d(11, 12) * 0.45, 0.012 * Math.min(vw, vh));
  return { box: [cx - 1.15 * s, cy - 1.45 * s, cx + 1.15 * s, cy + 1.05 * s], cx, cy };
}

/** The climber's head centre at frame i (from the analysis), or null when it isn't tracked there. */
export function climberHead(D: Pick<Analysis, 'X' | 'Y' | 'N'>, i: number): [number, number] | null {
  let x = 0, y = 0, n = 0;
  for (let k = 0; k <= 10; k++) { const a = D.X[k][i], b = D.Y[k][i]; if (isFinite(a) && isFinite(b)) { x += a; y += b; n++; } }
  return n >= 3 ? [x / n, y / n] : null;
}

type Head = { box: Box; cx: number; cy: number };

/** Bones of the climber's skeleton (MediaPipe indices), hands and feet included. */
export const BONES: [number, number][] = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32], [15, 17], [16, 18], [15, 19], [16, 20], [15, 21], [16, 22], [0, 11], [0, 12]];

/** Hand and foot points (wrists…thumbs, ankles…toes). */
export const LIMB_ENDS = [15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32];

/** The climber's skeleton (per-landmark x/y tracks); r: how far from a bone counts as "on the
 *  climber"; rEnd: the same around hands, feet and the head, where false "heads" turn up (a dark
 *  round hold under a shoe reads as a head with the leg as its body). */
export interface Body { X: ArrayLike<number>[]; Y: ArrayLike<number>[]; r: number; rEnd: number; win?: number; }

/** True when (x, y) is on the climber at frame i (see Body). */
export function onBody(x: number, y: number, b: Body, i: number): boolean {
  const P = (k: number): [number, number] => [b.X[k][i], b.Y[k][i]], ok = (p: [number, number]) => isFinite(p[0]) && isFinite(p[1]);
  for (const k of [0, ...LIMB_ENDS]) { const p = P(k); if (ok(p) && Math.hypot(x - p[0], y - p[1]) <= b.rEnd) return true; }
  // the climber's head over the frames around i: the skeleton can be off the climber for a moment
  // (standing at the start, a fast move), and the climber's face must never be blurred
  const n = b.X[0].length, w = b.win ?? 0;
  for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j += 3) {
    const hx = b.X[0][j], hy = b.Y[0][j];
    if (isFinite(hx) && isFinite(hy) && Math.hypot(x - hx, y - hy) <= b.rEnd) return true;
  }
  for (const [u, v] of BONES) {
    const a = P(u), c = P(v); if (!ok(a) || !ok(c)) continue;
    const dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy;
    const s = L2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0;
    if (Math.hypot(x - a[0] - s * dx, y - a[1] - s * dy) <= b.r) return true;
  }
  return false;
}
const boxOnBody = (q: Box, b: Body, i: number) => onBody((q[0] + q[2]) / 2, (q[1] + q[3]) / 2, b, i);

/** One head per person: detections whose centres fall inside another's box are merged (union box). */
export function mergeHeads(heads: Head[]): Head[] {
  const out: Head[] = [];
  for (const h of heads) {
    const o = out.find((q) => h.cx >= q.box[0] && h.cx <= q.box[2] && h.cy >= q.box[1] && h.cy <= q.box[3]);
    if (!o) { out.push({ box: [...h.box] as Box, cx: h.cx, cy: h.cy }); continue; }
    o.box = [Math.min(o.box[0], h.box[0]), Math.min(o.box[1], h.box[1]), Math.max(o.box[2], h.box[2]), Math.max(o.box[3], h.box[3])];
  }
  return out;
}

/** Heads at one sampled frame minus the climber's (the head nearest the climber's head, within
 *  `near` px; a safety net, as the climber is painted over before detecting). With no climber head
 *  known, nothing is dropped (better to blur too much). */
export function othersAt(heads: Head[], climber: [number, number] | null, near: number): Box[] {
  heads = mergeHeads(heads);
  let best = -1, bd = Infinity;
  if (climber) heads.forEach((h, k) => { const dd = Math.hypot(h.cx - climber[0], h.cy - climber[1]); if (dd < bd) { bd = dd; best = k; } });
  return heads.filter((_, k) => !(k === best && bd <= near)).map((h) => h.box);
}

/** Boxes found on frames i0, i0+step, …; frame i shows the boxes of the samples on both sides of it
 *  (covers people moving between samples), minus any that sit on the climber at frame i. */
export interface PeopleTrack { i0: number; step: number; boxes: Box[][]; body?: Body; }

export function boxesAt(t: PeopleTrack, i: number): Box[] {
  const k = Math.floor((i - t.i0) / t.step);
  const out = k < 0 ? t.boxes[0] ?? [] : k >= t.boxes.length - 1 ? t.boxes[t.boxes.length - 1] ?? [] : t.boxes[k].concat(t.boxes[k + 1]);
  return t.body ? out.filter((q) => !boxOnBody(q, t.body!, i)) : out;
}

/** Drop the boxes that sit on the climber at their own sample frame. */
export function offBody(t: PeopleTrack): PeopleTrack {
  const b = t.body; if (!b) return t;
  return { ...t, boxes: t.boxes.map((bs, k) => bs.filter((q) => !boxOnBody(q, b, Math.min(b.X[0].length - 1, t.i0 + k * t.step)))) };
}

/** Drop one-off detections: a box stays only if a neighbouring sample has a box near it (real
 *  people stay in view; false hits on the wall or ceiling flicker). */
export function steady(t: PeopleTrack): PeopleTrack {
  const c = (b: Box): [number, number, number] => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, Math.max(b[2] - b[0], b[3] - b[1])];
  const near = (b: Box, list: Box[] | undefined) => !!list?.some((q) => { const [x, y, s] = c(b), [qx, qy, qs] = c(q); return Math.hypot(x - qx, y - qy) <= 1.5 * Math.max(s, qs); });
  return { ...t, boxes: t.boxes.map((bs, k) => bs.filter((b) => near(b, t.boxes[k - 1]) || near(b, t.boxes[k + 1]))) };
}

/** How many different people were blurred (largest count on one sampled frame). */
export const peopleCount = (t: PeopleTrack): number => t.boxes.reduce((m, b) => Math.max(m, b.length), 0);
