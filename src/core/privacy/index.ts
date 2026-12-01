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
 *  (covers people moving between samples). */
export interface PeopleTrack { i0: number; step: number; boxes: Box[][]; }

export function boxesAt(t: PeopleTrack, i: number): Box[] {
  const k = Math.floor((i - t.i0) / t.step);
  if (k < 0) return t.boxes[0] ?? [];
  if (k >= t.boxes.length - 1) return t.boxes[t.boxes.length - 1] ?? [];
  return t.boxes[k].concat(t.boxes[k + 1]);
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
