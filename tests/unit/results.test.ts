// Send detection: a match at the highest hold held is not a send when the climber then came off
// reaching for another hold (IMG_1089: matched hold 4 for 16 s, reached left for the next, fell).
import { describe, it, expect } from 'vitest';
import { reachedOn } from '../../src/core/results';
import { CONFIG } from '../../src/config';
import type { Attempt } from '../../src/types';

const FPS = 30, MPP = 0.01, TOP = 100; // 1 px = 1 cm; top hold at y = 100 px

/** Hands matched on the top hold at x = 500 for 2 s, then `reach` frames with the right hand 60 cm
 *  to the side at the same height, then `hang` frames back on the hold, then the attempt ends. */
function clip(reach: number, hang: number, end: Attempt['end'] = 'fall / jump-off', drop = 0) {
  const n = 2 * FPS + reach + hang, f = () => new Float32Array(n);
  const LH = { x: f().fill(495), y: f().fill(TOP) }, RH = { x: f().fill(505), y: f().fill(TOP) };
  const comY = f().fill(TOP + 60);
  for (let i = 2 * FPS; i < 2 * FPS + reach; i++) { RH.x[i] = 560; comY[i] = TOP + 60 + drop; }
  const endPos = { LH, RH, LF: { x: f(), y: f() }, RF: { x: f(), y: f() } };
  const a = { n: 1, i0: 0, i1: n - 1, dur: n / FPS, highFootM: 1, highComM: 1, end } as Attempt;
  return reachedOn(a, 0, 2 * FPS, TOP, endPos, comY, MPP, n, FPS, CONFIG.send);
}

describe('send: came off reaching for the next hold', () => {
  it('a reach that leads straight into coming off means the matched hold was not the top', () => {
    expect(clip(24, 0)).toBe(true);           // 0.8 s reach, then off
  });
  it('a short reach (arms flung out in a jump) does not count', () => {
    expect(clip(12, 0)).toBe(false);          // 0.4 s
  });
  it('a reach followed by more time on the top hold does not count', () => {
    expect(clip(24, 2 * FPS)).toBe(false);    // back on the hold for 2 s, then let go
  });
  it('already dropping: not a reach', () => {
    expect(clip(24, 0, 'fall / jump-off', 30)).toBe(false);
  });
  it('a top-out is always a send', () => {
    expect(clip(24, 0, 'top-out')).toBe(false);
  });
});
