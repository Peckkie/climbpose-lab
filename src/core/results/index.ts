// M08 · core/results — per-attempt result: last (highest) hand hold and sent / not sent.
// Gym: both hands matched at the route's top level for >= 1 s (or top-out). Rock: top-out only.
// The route's top level is only the highest hold the climber held, so a match there is not a send
// when the climber then came off reaching for another hold (the matched hold was not the top).
// User overrides always win. Ported 1:1 from v0.2 process().

import { CONFIG } from '../../config';
import type { Attempt, Edits, Env, F32, Hold, LimbKey, Send } from '../../types';

export function resolveResults(
  attempts: Attempt[], holds: Hold[], endPos: Record<LimbKey, { x: F32; y: F32 }>,
  floorY: number, mpp: number, N: number, fps: number, env: Env, edits: Edits, cfg = CONFIG.send, comY?: F32,
): Send[] {
  const handH = holds.filter((h) => h.kind === 'hand');
  const routeTopY = handH.length ? Math.min(...handH.map((h) => h.y)) : NaN;
  const sends: Send[] = [];
  for (const a of attempts) {
    const hh = handH.filter((h) => h.i0 >= a.i0 - fps * cfg.lastHoldLeadS && h.i0 <= a.i1);
    const last = hh.length ? hh.reduce((b, h) => (h.y < b.y ? h : b)) : null;
    a.lastHold = last; a.lastHoldM = last ? (floorY - last.y) * mpp : NaN;
    // matched on top: both hands at the route's top level and together, sustained.
    // Not tied to one hold entry — a big top hold gets split into several by re-grips.
    let match = -1, run = 0, best = 0;
    if (last && isFinite(routeTopY)) {
      for (let i = a.i0; i <= Math.min(N - 1, a.i1); i++) {
        const L = [endPos.LH.x[i], endPos.LH.y[i]], R = [endPos.RH.x[i], endPos.RH.y[i]];
        const ok = Math.abs(L[1] - routeTopY) * mpp < cfg.topLevelM && Math.abs(R[1] - routeTopY) * mpp < cfg.topLevelM && Math.hypot(L[0] - R[0], L[1] - R[1]) * mpp < cfg.handsApartM;
        if (ok) { run++; if (run > best) { best = run; match = i - run + 1; } } else run = 0;
      }
    }
    const matchedTop = best >= fps * cfg.matchS && !(comY && reachedOn(a, match, best, routeTopY, endPos, comY, mpp, N, fps, cfg));
    // the top hold of a send is the one both hands matched on (camera drift can make a later,
    // lower hold look higher)
    if (matchedTop) {
      let mx = 0, my = 0, c = 0;
      for (let i = match; i < Math.min(N, match + best); i++) { mx += endPos.LH.x[i] + endPos.RH.x[i]; my += endPos.LH.y[i] + endPos.RH.y[i]; c += 2; }
      mx /= c; my /= c;
      const cand = hh.length ? hh : handH;
      let bestH: Hold | null = null, bd = Infinity;
      for (const h of cand) { const d = Math.hypot(h.x - mx, h.y - my); if (d < bd) { bd = d; bestH = h; } }
      if (bestH && bd * mpp < cfg.topHoldSearchM) { a.lastHold = bestH; a.lastHoldM = (floorY - bestH.y) * mpp; }
    }
    const auto = env === 'rock' ? a.end === 'top-out' : (matchedTop || a.end === 'top-out');
    const ov = edits.attemptResult[a.n];
    a.sentAuto = auto; a.sent = ov === 'sent' ? true : ov === 'fail' ? false : auto; a.override = ov || 'auto';
    const useMatch = matchedTop && env !== 'rock';
    a.sendI = a.sent ? (useMatch ? match : (last ? last.i0 : a.i1 - 1)) : null;
    if (a.sent) sends.push({ att: a.n, i: Math.max(a.i0, Math.min(a.i1 - 1, a.sendI!)), hold: a.lastHold, how: useMatch ? 'matched top hold' : a.end === 'top-out' ? 'topped out' : 'marked sent' });
  }
  return sends;
}

const atTop = (L: { x: F32; y: F32 }, R: { x: F32; y: F32 }, i: number, topY: number, mpp: number, cfg: typeof CONFIG.send) =>
  Math.abs(L.y[i] - topY) * mpp < cfg.topLevelM && Math.abs(R.y[i] - topY) * mpp < cfg.topLevelM && Math.hypot(L.x[i] - R.x[i], L.y[i] - R.y[i]) * mpp < cfg.handsApartM;

/** After matching at the top level (from `match`, `len` frames), did the climber come off while a
 *  hand was out to the side at that height, reaching for another hold? Then it was not the top. */
export function reachedOn(
  a: Attempt, match: number, len: number, topY: number, endPos: Record<LimbKey, { x: F32; y: F32 }>, comY: F32,
  mpp: number, N: number, fps: number, cfg: typeof CONFIG.send,
): boolean {
  const L = endPos.LH, R = endPos.RH, last = Math.min(N - 1, a.i1);
  if (a.end === 'top-out') return false;
  let lastM = match;
  for (let i = match; i <= last; i++) if (atTop(L, R, i, topY, mpp, cfg)) lastM = i;
  let mx = 0, c = 0;
  for (let i = match; i < Math.min(N, match + len); i++) { mx += L.x[i] + R.x[i]; c += 2; }
  mx /= c;
  const comLast = comY[lastM];
  // a hand out to the side at the top level while the climber is still up there (not yet dropping)
  const reaching = (i: number) => (comY[i] - comLast) * mpp <= cfg.dropM // y grows downwards
    && [L, R].some((P) => isFinite(P.x[i]) && (P.y[i] - topY) * mpp < cfg.reachBelowM && Math.abs(P.x[i] - mx) * mpp > cfg.reachAwayM);
  for (let i = lastM; i <= last; i++) {
    if (!reaching(i)) continue;
    let j = i; while (j < last && reaching(j + 1)) j++;
    // a long enough reach that leads straight into coming off
    if ((j - i + 1) >= fps * cfg.reachMinS && (last - j) / fps <= cfg.reachEndS) return true;
    i = j;
  }
  return false;
}
