// M14 export — social presets (Reels / TikTok / Shorts / original frame) and a ready-to-paste caption
// built from the analysis. Pure: the UI applies the video settings and shows the text.
import type { Analysis, Env } from '../types';
import type { FrameMode } from '../render/types';
import type { RouteInfo } from '../route';
import { routeLabel } from '../route';
import { sayTip, type CoachLang } from '../coaching';
import { buildTimeline, segmentFrames, OUT_FPS } from './video';

export type PresetId = 'reels' | 'tiktok' | 'shorts' | 'orig';
export interface Preset { frame: FrameMode; zoom: number; maxS: number | null; tags: string[]; }
/** maxS: Shorts are capped at 3 min; Reels over 3 min are mostly shown to followers only. */
export const PRESETS: Record<PresetId, Preset> = {
  reels: { frame: 'reel', zoom: 1.4, maxS: 180, tags: ['#climbersofinstagram'] },
  tiktok: { frame: 'reel', zoom: 1.4, maxS: null, tags: ['#climbtok'] },
  shorts: { frame: 'reel', zoom: 1.4, maxS: 180, tags: ['#shorts'] },
  orig: { frame: 'orig', zoom: 0, maxS: null, tags: [] },
};

export const APP_URL = 'peckkie.github.io/climbpose-lab';

/** Length of the exported video in seconds (clip + freezes + route map + end card). */
export const exportSeconds = (D: Analysis, freezes: boolean): number =>
  buildTimeline(D, { freezes }).reduce((n, s) => n + segmentFrames(s), 0) / OUT_FPS;

const WORDS = {
  en: {
    flash: 'Flash ✓', sentOn: (n: number) => `Sent on attempt ${n} ✓`, top: 'Topped out ✓', notYet: 'Not sent yet, still working on it',
    flow: (f: number) => `Flow ${f}/100`, hands: (p: number) => `${p}% weight on hands`, gap: (c: number) => `crux gap ${c} cm`,
    next: 'Next go:', made: 'Analysed with CLIMB/POSE',
  },
  th: {
    flash: 'Flash ✓', sentOn: (n: number) => `ส่งได้ใน attempt ที่ ${n} ✓`, top: 'ถึง top แล้ว ✓', notYet: 'ยังไม่ส่ง กำลังแกะอยู่',
    flow: (f: number) => `Flow ${f}/100`, hands: (p: number) => `น้ำหนักที่มือ ${p}%`, gap: (c: number) => `ขาด crux ${c} ซม.`,
    next: 'รอบหน้า:', made: 'วิเคราะห์ด้วย CLIMB/POSE',
  },
} as const;

export function caption(o: { D: Analysis; route: RouteInfo; env: Env; preset: PresetId; lang: CoachLang }): string {
  const { D, route, env } = o, W = WORDS[o.lang], M = D.M;
  const sent = D.attempts.find((a) => a.sent), top = D.attempts.find((a) => a.end === 'top-out');
  const result = sent ? (sent.n === 1 ? W.flash : W.sentOn(sent.n)) : top ? W.top : W.notYet;
  const gaps = sent ? [] : D.cruxes.filter((c) => c.target).map((c) => Math.round(c.target!.distM * 100));
  const stats = [W.flow(M.flow), isFinite(M.handShare) ? W.hands(Math.round(M.handShare * 100)) : '', gaps.length ? W.gap(Math.min(...gaps)) : ''].filter(Boolean).join(' · ');
  const last = sent ? null : D.cruxes[D.cruxes.length - 1], tip = last?.tipKeys[0];
  const grade = route.system !== 'Color' && route.grade ? '#' + route.grade.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const tags = ['#climbing', '#bouldering', env === 'rock' ? '#rockclimbing' : '#indoorclimbing', grade, ...PRESETS[o.preset].tags, '#climbpose'].filter(Boolean);
  return [
    [routeLabel(route), result].filter(Boolean).join(' · '),
    stats,
    tip ? `${W.next} ${sayTip(tip.id, tip.p, o.lang)}` : '',
    '',
    `${W.made} · ${APP_URL}`,
    tags.join(' '),
  ].filter((l, k, a) => l || (k > 0 && a[k - 1])).join('\n');
}
