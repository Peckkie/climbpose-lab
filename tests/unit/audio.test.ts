// The clip's sound under the export: which part plays where, and the mixed track.
import { describe, it, expect } from 'vitest';
import { audioPlan, mixTrack } from '../../src/export/audio';
import type { Segment } from '../../src/export/video';

const FPS = 30;
const timeline = [
  { kind: 'clip', k0: 0, k1: 60 },
  { kind: 'end', frames: 30 },
  { kind: 'clip', k0: 60, k1: 90 },
  { kind: 'end', frames: 15 },
] as Segment[];

describe('export sound', () => {
  it('plays the clip under clip segments and silence under still frames', () => {
    const p = audioPlan(timeline, 1.5, FPS);
    expect(p[0]).toEqual({ kind: 'src', from: 1.5, to: 3.5 });
    expect(p[1]).toEqual({ kind: 'silence', dur: 1 });
    expect(p[2]).toEqual({ kind: 'src', from: 3.5, to: 4.5 });
    expect(p[3]).toEqual({ kind: 'silence', dur: 0.5 });
  });

  it('mixes a track of exactly the video length, in sync, with fades at the cuts', () => {
    const sr = 1000, n = 6000, ramp = Float32Array.from({ length: n }, (_, i) => i / n);
    const src = { sampleRate: sr, channels: [ramp, ramp.map((v) => -v)] };
    const out = mixTrack(src, audioPlan(timeline, 1.5, FPS), 4.5);
    expect(out.channels).toHaveLength(2);
    expect(out.channels[0].length).toBe(4500);
    const L = out.channels[0];
    expect(L[1000]).toBeCloseTo(ramp[2500], 6);            // 1 s into the output = clip 2.5 s
    expect(L[2500]).toBe(0);                               // the still frame is silent
    expect(L[3500]).toBeCloseTo(ramp[4000], 6);            // after the freeze the clip carries on from 3.5 s
    expect(out.channels[1][3500]).toBeCloseTo(-ramp[4000], 6);
    expect(Math.abs(L[1999])).toBeLessThan(Math.abs(ramp[3499]) * 0.2); // faded out before the cut
    expect(L[4400]).toBe(0);                               // report card
  });

  it('reads past the end of the clip as silence', () => {
    const src = { sampleRate: 100, channels: [new Float32Array(100).fill(0.5)] };
    const out = mixTrack(src, [{ kind: 'src', from: 0.5, to: 1.5 }], 1);
    expect(out.channels[0][20]).toBeCloseTo(0.5);
    expect(out.channels[0][70]).toBe(0);
  });
});

describe('export sound: AAC priming', () => {
  it('drops the encoder delay from the start so the sound lines up', async () => {
    const { dropStart, AAC_PRIMING } = await import('../../src/export/audio');
    const t = { sampleRate: 48000, channels: [Float32Array.from({ length: 5000 }, (_, i) => i)] };
    const d = dropStart(t, AAC_PRIMING);
    expect(d.channels[0].length).toBe(5000 - 2112);
    expect(d.channels[0][0]).toBe(2112);
    expect(dropStart({ sampleRate: 48000, channels: [new Float32Array(10)] }, AAC_PRIMING).channels[0].length).toBe(0);
  });
});
