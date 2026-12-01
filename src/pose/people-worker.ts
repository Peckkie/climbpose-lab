// Multi-person pose on single frames (for blurring other people): init → ready | error;
// frame → people (13 landmarks × x, y, vis per detection, normalised to the frame; the same person
// can appear more than once, from overlapping tiles); close.
/// <reference lib="webworker" />
import './worker-shim';
import { MODEL_URL, MP_URL, WASM_URL } from './config';

declare const self: DedicatedWorkerGlobalScope;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mp: any = null, fileset: unknown = null, lmk: any = null;

export const MAX_PEOPLE = 5;
/** climber: 33 × (x, y) in frame px (NaN = not tracked), painted over before detecting so only
 *  other people are found; thick: stroke width in px. */
export type ToPeople = { type: 'init' } | { type: 'frame'; i: number; bitmap: ImageBitmap; climber: Float32Array | null; thick: number } | { type: 'close' };

const BONES: [number, number][] = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [15, 19], [16, 20], [0, 11], [0, 12]];

/** The frame with the climber's body painted grey. */
function masked(bmp: ImageBitmap, P: Float32Array, thick: number): OffscreenCanvas {
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0); g.strokeStyle = g.fillStyle = '#808080'; g.lineCap = 'round'; g.lineWidth = thick;
  const ok = (k: number) => isFinite(P[2 * k]) && isFinite(P[2 * k + 1]);
  for (const [a, b] of BONES) if (ok(a) && ok(b)) { g.beginPath(); g.moveTo(P[2 * a], P[2 * a + 1]); g.lineTo(P[2 * b], P[2 * b + 1]); g.stroke(); }
  if (ok(0)) { g.beginPath(); g.arc(P[0], P[1], thick * 0.9, 0, 7); g.fill(); }
  return c;
}
export type FromPeople =
  | { type: 'ready' } | { type: 'error'; message: string }
  | { type: 'people'; i: number; lm: Float32Array; n: number };  // n people × 13 landmarks × 3

self.onmessage = async (e: MessageEvent<ToPeople>) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      if (!mp) mp = await import(/* @vite-ignore */ MP_URL);
      if (!fileset) fileset = await mp.FilesetResolver.forVisionTasks(WASM_URL);
      if (!lmk) {
        const make = (delegate: 'GPU' | 'CPU') => mp.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL.full, delegate }, runningMode: 'IMAGE', numPoses: MAX_PEOPLE,
          minPoseDetectionConfidence: 0.35, minPosePresenceConfidence: 0.35,
        });
        try { lmk = await make('GPU'); } catch { lmk = await make('CPU'); }
      }
      self.postMessage({ type: 'ready' } satisfies FromPeople);
    } else if (m.type === 'frame') {
      // the detector sees a 256-px version of its input, so people far from the camera are too small
      // in the full frame: also run it on overlapping tiles (2×3 portrait, 3×2 landscape)
      const img: ImageBitmap | OffscreenCanvas = m.climber ? masked(m.bitmap, m.climber, m.thick) : m.bitmap;
      const W = m.bitmap.width, H = m.bitmap.height, cols = W > H ? 3 : 2, rows = W > H ? 2 : 3;
      const tiles: [number, number, number, number][] = [[0, 0, W, H]];
      const tw = Math.min(W, (W / cols) * 1.3), th = Math.min(H, (H / rows) * 1.3);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
        tiles.push([Math.max(0, Math.min(W - tw, (c + 0.5) * (W / cols) - tw / 2)), Math.max(0, Math.min(H - th, (r + 0.5) * (H / rows) - th / 2)), tw, th]);
      const found: number[] = [];
      for (const [x0, y0, cw, ch] of tiles) {
        let src: ImageBitmap | OffscreenCanvas = img;
        if (cw < W || ch < H) { src = new OffscreenCanvas(Math.round(cw), Math.round(ch)); src.getContext('2d')!.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch); }
        let poses: { x: number; y: number; visibility?: number }[][] = [];
        try { poses = lmk.detect(src)?.landmarks ?? []; } catch (err) { console.warn(err); }
        for (const p of poses) for (let k = 0; k < 13; k++) found.push((x0 + p[k].x * cw) / W, (y0 + p[k].y * ch) / H, p[k].visibility ?? 1);
      }
      m.bitmap.close();
      const lm = new Float32Array(found);
      self.postMessage({ type: 'people', i: m.i, lm, n: found.length / 39 } satisfies FromPeople, [lm.buffer]);
    } else if (m.type === 'close') {
      if (lmk) { try { lmk.close(); } catch { /* closed */ } lmk = null; }
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: (err as Error).message || String(err) } satisfies FromPeople);
  }
};
