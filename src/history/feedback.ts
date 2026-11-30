// M16 history — 👍/👎 on crux cues and tips. Kept in this browser; the summary and the downloadable
// file are what we use to check and tune the coaching rules. One vote per clip + attempt + cue/tip.
import { store } from './storage';

export type RatingKind = 'cue' | 'tip';
export interface Rating {
  key: string; clip: string; att: number; kind: RatingKind; id: string;
  p: Record<string, number | string | undefined>; bad?: 0 | 1;   // the measured values; cues: flagged or OK
  vote: 1 | -1; date: string; app: string;
}
export interface RatingStats { up: number; down: number; agree: number | null; byId: { kind: RatingKind; id: string; up: number; down: number }[]; }

const KEY = 'climbpose.ratings';
export const ratingKey = (clip: string, att: number, kind: RatingKind, id: string) => `${clip}|${att}|${kind}:${id}`;

export function ratingStats(list: Rating[]): RatingStats {
  const by = new Map<string, { kind: RatingKind; id: string; up: number; down: number }>();
  let up = 0, down = 0;
  for (const r of list) {
    const b = by.get(`${r.kind}:${r.id}`) ?? { kind: r.kind, id: r.id, up: 0, down: 0 };
    if (r.vote > 0) { b.up++; up++; } else { b.down++; down++; }
    by.set(`${r.kind}:${r.id}`, b);
  }
  const byId = [...by.values()].sort((a, b) => (b.up + b.down) - (a.up + a.down) || a.id.localeCompare(b.id));
  return { up, down, agree: up + down ? Math.round((100 * up) / (up + down)) : null, byId };
}

/** Pure: set a vote, or clear it when the same vote is given again. */
export function applyVote(list: Rating[], r: Rating): Rating[] {
  const old = list.find((x) => x.key === r.key), rest = list.filter((x) => x.key !== r.key);
  return old && old.vote === r.vote ? rest : [...rest, r];
}

export const listRatings = (): Rating[] => store.get<Rating[]>(KEY, []);
export function vote(r: Rating): Rating[] { const next = applyVote(listRatings(), r); store.set(KEY, next); return next; }
export const ratingsFile = (list: Rating[]) => JSON.stringify({ format: 'climbpose.ratings/1', exported: new Date().toISOString(), ratings: list }, null, 1);
