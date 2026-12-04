// M02 pose — find other people in the clip (multi-person pose on the frame and on tiles of it, about
// 4 frames a second, in a worker)
// and keep their head boxes, so exports can pixelate them. The climber's body is painted over before
// detecting, so the climber is not found again.
import type { Analysis } from '../types';
import { seekTo, frameTime, clampTime } from '../media';
import { headBox, othersAt, climberHead, offBody, steady, type Box, type PeopleTrack } from '../core/privacy';
import type { FromPeople, ToPeople } from './people-worker';
import PeopleWorker from './people-worker?worker&inline';

let worker: Worker | null = null, ready: Promise<void> | null = null;

function start(): Promise<void> {
  if (ready) return ready;
  worker = new PeopleWorker();
  ready = new Promise<void>((res, rej) => {
    const w = worker!;
    const on = (e: MessageEvent<FromPeople>) => { if (e.data.type === 'ready') { w.removeEventListener('message', on); res(); } else if (e.data.type === 'error') { w.removeEventListener('message', on); rej(new Error(e.data.message)); } };
    w.addEventListener('message', on);
    w.postMessage({ type: 'init' } satisfies ToPeople);
  });
  ready.catch(() => { worker?.terminate(); worker = null; ready = null; });
  return ready;
}

function detect(i: number, bitmap: ImageBitmap, climber: Float32Array | null, thick: number): Promise<{ lm: Float32Array; n: number }> {
  const w = worker!;
  return new Promise((res, rej) => {
    const on = (e: MessageEvent<FromPeople>) => {
      const m = e.data;
      if (m.type === 'people' && m.i === i) { w.removeEventListener('message', on); res(m); }
      else if (m.type === 'error') { w.removeEventListener('message', on); rej(new Error(m.message)); }
    };
    w.addEventListener('message', on);
    w.postMessage({ type: 'frame', i, bitmap, climber, thick } satisfies ToPeople, climber ? [bitmap, climber.buffer] : [bitmap]);
  });
}

/** Head boxes of everyone but the climber, sampled over the analysed range. Leaves the video at t0. */
export async function scanPeople(video: HTMLVideoElement, D: Analysis, onProgress?: (k: number, n: number) => void, perSecond = 4): Promise<PeopleTrack> {
  if (typeof Worker === 'undefined') throw new Error('this browser has no Web Workers');
  await start();
  const step = Math.max(1, Math.round(D.fps / perSecond)), n = Math.ceil(D.N / step), boxes: Box[][] = [];
  const vw = video.videoWidth, vh = video.videoHeight, near = Math.max(40, 0.9 * D.torsoPx);
  for (let k = 0; k < n; k++) {
    const i = Math.min(D.N - 1, k * step);
    await seekTo(video, clampTime(video, frameTime(D.t0, i, D.fps)));
    const P = new Float32Array(66); let any = false;
    for (let k = 0; k < 33; k++) { P[2 * k] = D.X[k][i]; P[2 * k + 1] = D.Y[k][i]; any ||= isFinite(P[2 * k]); }
    const { lm, n: people } = await detect(i, await createImageBitmap(video), any ? P : null, 0.35 * D.torsoPx);
    const heads = Array.from({ length: people }, (_, p) => headBox(lm.subarray(p * 39, p * 39 + 39), vw, vh));
    boxes.push(othersAt(heads, climberHead(D, i), near));
    onProgress?.(k + 1, n);
  }
  await seekTo(video, clampTime(video, D.t0));
  // r: a bit wider than the grey stroke painted over the climber (0.35 × torso wide)
  return steady(offBody({ i0: 0, step, boxes, body: { X: D.X, Y: D.Y, r: 0.3 * D.torsoPx, rEnd: 0.75 * D.torsoPx, win: Math.round(1.5 * D.fps) } }));
}
