// M17 ui — "Blur other people" (EXPORT card): before an export, find other people in the clip
// (pose/people.ts) and pixelate their heads in the export and in the player. On by default.
import type { Analysis } from '../types';
import { scanPeople } from '../pose/people';
import { boxesAt, peopleCount, type PeopleTrack } from '../core/privacy';
import { store } from '../history/storage';
import { S } from '../app/store';
import { lockUI } from '../app/actions';
import { $, setStatus, video } from './dom';
import { t } from './i18n';

const tracks = new WeakMap<object, PeopleTrack>(); // keyed by the pose track (S.raw) or a saved analysis
const box = () => $<HTMLInputElement>('#blurOthers');
export const blurOn = (): boolean => box().checked;

/** Already-found people for a clip (no scanning). */
export const knownTrack = (key: object | null | undefined): PeopleTrack | undefined => (key ? tracks.get(key) : undefined);

export const blurFn = (tr: PeopleTrack | undefined) => (tr ? (i: number) => boxesAt(tr, i) : null);

/** Set the player's blur from what is already known (no scanning). */
export function applyBlur(): void {
  const tr = S.raw ? tracks.get(S.raw) : undefined;
  S.blur = blurOn() ? blurFn(tr) : null;
  const note = $<HTMLElement>('#blurNote');
  note.textContent = !blurOn() ? '' : !S.D ? t('blur.when') : tr ? (peopleCount(tr) ? t('blur.found', { n: peopleCount(tr) }) : t('blur.none')) : t('blur.when');
}

/** The people track for a clip (scans once; key = the object that identifies that analysis). */
export async function peopleTrack(key: object, v: HTMLVideoElement, D: Analysis): Promise<PeopleTrack> {
  let tr = tracks.get(key);
  if (!tr) {
    tr = await scanPeople(v, D, (k, n) => setStatus(t('blur.scanning', { k, n }), 'busy'));
    tracks.set(key, tr);
  }
  return tr;
}

/** Before an export: make sure the current clip's people are found. false = stop (error shown). */
export async function ensureBlur(): Promise<boolean> {
  if (!blurOn() || !S.D || !S.raw) { applyBlur(); return true; }
  if (tracks.has(S.raw)) { applyBlur(); return true; }
  const wasBusy = S.busy; S.busy = true; lockUI(true); video.pause();
  try { await peopleTrack(S.raw, video, S.D); applyBlur(); return true; }
  catch (e) { console.error(e); setStatus(t('blur.err', { msg: (e as Error).message }), 'err'); return false; }
  finally { S.busy = wasBusy; lockUI(wasBusy); }
}

export function initPrivacyPanel(): void {
  box().checked = store.get('climbpose.blurOthers', true);
  box().onchange = () => { store.set('climbpose.blurOthers', box().checked); applyBlur(); };
  $<HTMLAnchorElement>('#blurPreview').onclick = async (e) => { e.preventDefault(); if (await ensureBlur()) setStatus($<HTMLElement>('#blurNote').textContent || '', 'ok'); };
}
