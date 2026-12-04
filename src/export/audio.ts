// M13 export — the clip's own sound under the exported video.
// The output timeline repeats nothing and skips nothing of the clip, but adds still frames (crux /
// send freezes, route map, report card). Clip segments get the original sound; still frames get
// silence, with short fades so the cuts don't click.
import type { Segment } from './video';

export type AudioPiece = { kind: 'src'; from: number; to: number } | { kind: 'silence'; dur: number };

/** Which part of the clip's sound (in clip seconds) plays under each segment of the timeline. */
export function audioPlan(timeline: Segment[], t0: number, fps: number): AudioPiece[] {
  return timeline.map((s) => s.kind === 'clip'
    ? { kind: 'src', from: t0 + s.k0 / fps, to: t0 + s.k1 / fps }
    : { kind: 'silence', dur: s.frames / fps });
}

export interface PcmTrack { sampleRate: number; channels: Float32Array[]; }

const FADE_S = 0.01;

/** Build the output sound from the clip's decoded sound and the plan; length is exactly `totalS`. */
export function mixTrack(src: PcmTrack, plan: AudioPiece[], totalS: number): PcmTrack {
  const sr = src.sampleRate, n = Math.round(totalS * sr), fade = Math.max(1, Math.round(FADE_S * sr));
  const out = src.channels.map(() => new Float32Array(n));
  let at = 0;
  for (const p of plan) {
    if (p.kind === 'silence') { at += Math.round(p.dur * sr); continue; }
    const a = Math.round(p.from * sr), len = Math.round(p.to * sr) - a;
    for (let c = 0; c < out.length; c++) {
      const s = src.channels[c], o = out[c];
      for (let j = 0; j < len && at + j < n; j++) {
        const v = a + j >= 0 && a + j < s.length ? s[a + j] : 0;
        const g = Math.min(1, (j + 1) / fade, (len - j) / fade);
        o[at + j] = v * g;
      }
    }
    at += len;
  }
  return { sampleRate: sr, channels: out };
}

/** AAC encoders put 2112 samples of priming before the sound, and the MP4 we write has no edit list
 *  to skip them, so players start the sound 44 ms late (measured on Chrome / macOS). Dropping as many
 *  samples from the start of the track lines it up with the picture again. */
export const AAC_PRIMING = 2112;
export const dropStart = (t: PcmTrack, n: number): PcmTrack => ({ sampleRate: t.sampleRate, channels: t.channels.map((c) => c.subarray(Math.min(n, c.length))) });

/** Decode the sound of a video (blob: or CORS URL). null when it has none or the browser can't read it. */
export async function decodeClipAudio(url: string, sampleRate = 48000): Promise<PcmTrack | null> {
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    const ctx = new OfflineAudioContext(2, 1, sampleRate);
    const ab = await ctx.decodeAudioData(buf);
    const nc = Math.min(2, ab.numberOfChannels);
    const channels = Array.from({ length: nc }, (_, c) => ab.getChannelData(c));
    // silent tracks (some phones record one) are not worth adding
    if (!channels.some((ch) => ch.some((v) => Math.abs(v) > 1e-4))) return null;
    return { sampleRate: ab.sampleRate, channels };
  } catch (e) {
    console.warn('clip sound could not be decoded', e);
    return null;
  }
}

/** First audio codec this browser can encode into MP4: AAC (plays everywhere), else Opus. */
export async function pickAudioCodec(t: PcmTrack): Promise<{ cfg: AudioEncoderConfig; mux: 'aac' | 'opus' } | null> {
  if (!('AudioEncoder' in window)) return null;
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']] as const) {
    const cfg = { codec, sampleRate: t.sampleRate, numberOfChannels: t.channels.length, bitrate: 192000 };
    try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, mux }; } catch { /* try next */ }
  }
  return null;
}

/** Encode the whole track and hand each chunk to the muxer. */
export async function encodeAudio(t: PcmTrack, cfg: AudioEncoderConfig, add: (c: EncodedAudioChunk, m?: EncodedAudioChunkMetadata) => void): Promise<void> {
  let err: unknown = null;
  const enc = new AudioEncoder({ output: add, error: (e) => { err = e; } });
  enc.configure(cfg);
  const sr = t.sampleRate, nc = t.channels.length, n = t.channels[0].length, STEP = 4096;
  try {
    for (let a = 0; a < n; a += STEP) {
      if (err) throw err;
      const len = Math.min(STEP, n - a), data = new Float32Array(len * nc);
      for (let c = 0; c < nc; c++) data.set(t.channels[c].subarray(a, a + len), c * len);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: len, numberOfChannels: nc, timestamp: Math.round(a * 1e6 / sr), data });
      enc.encode(ad); ad.close();
      while (enc.encodeQueueSize > 8) await new Promise((res) => setTimeout(res, 2));
    }
    await enc.flush();
    if (err) throw err;
  } finally {
    try { enc.close(); } catch { /* already closed */ }
  }
}
