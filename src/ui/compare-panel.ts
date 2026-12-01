// M17 ui — SIDE BY SIDE dialog: pick two attempts (this clip, or a saved session of another clip with
// its video), sync them by height or time, scrub / play, and export the pair as a 9:16 MP4.
import type { Analysis, Attempt } from '../types';
import { listSessions, analyseSaved, type SavedSession } from '../history';
import { pickGhost, type SyncMode } from '../core/compare';
import { makeSide, makePair, drawPair, renderPairVideo, type Pair } from '../export/compare';
import { envText } from '../environment';
import { routeLabel } from '../route';
import { download } from '../export/files';
import { S } from '../app/store';
import { $, setStatus, video } from './dom';
import { envMode } from './environment-panel';
import { routeInfo } from './route-panel';
import { t } from './i18n';
import { blurOn, blurFn, knownTrack, peopleTrack } from './privacy-panel';

const dlg = () => $<HTMLDialogElement>('#compare');
const cmpCv = () => $<HTMLCanvasElement>('#cmpCv');
let saved: SavedSession[] = [];
const savedD = new Map<string, Analysis>();     // session id → analysis (run once per page)
const savedVideo = new Map<string, string>();   // session id → object URL of the video the user picked
let pair: Pair | null = null, n = 0, playing = false, drawing = false, want = -1, exporting = false;

function newVideo(src: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  if (video.crossOrigin) v.crossOrigin = video.crossOrigin; // keep the canvas exportable for URL clips
  v.src = src;
  return new Promise((res, rej) => { v.onloadeddata = () => res(v); v.onerror = () => rej(new Error('video')); });
}

const attName = (a: Attempt) => t('cmp.att', { n: a.n }) + (a.sent ? ' ✓' : '');
const sessName = (s: SavedSession) => `${new Date(s.date).toLocaleDateString()} · ${[s.route.grade, s.route.tag, s.route.name].filter(Boolean).join(' · ') || s.src}`;
const sameClip = (s: SavedSession) => !!s.clip && s.clip.file === (S.srcFile || S.srcName) && Math.abs(s.clip.duration - video.duration) < 0.1;

async function fillChoices(): Promise<void> {
  const D = S.D!, selA = $<HTMLSelectElement>('#cmpA'), selB = $<HTMLSelectElement>('#cmpB');
  saved = (await listSessions()).filter((s) => s.raw && s.settings && s.clip && !sameClip(s));
  const opts = (list: Attempt[], pre: string) => list.map((a) => `<option value="${pre}${a.n}">${attName(a)}</option>`).join('');
  selA.innerHTML = opts(D.attempts, 'a:');
  selB.innerHTML = (D.attempts.length > 1 ? `<optgroup label="${t('cmp.thisClip')}">${opts(D.attempts, 'a:')}</optgroup>` : '')
    + (saved.length ? `<optgroup label="${t('cmp.saved')}">${saved.map((s) => `<option value="s:${s.id.replace(/"/g, '&quot;')}">${sessName(s).replace(/</g, '&lt;')}</option>`).join('')}</optgroup>` : '');
  // default: the last attempt that did not go on the left, the sent (or highest) other one on the right
  const a = [...D.attempts].reverse().find((x) => !x.sent) ?? D.attempts[D.attempts.length - 1];
  selA.value = `a:${a.n}`;
  const g = pickGhost(D.attempts, a);
  if (g) selB.value = `a:${g.n}`; else if (saved.length) selB.value = `s:${saved[0].id}`;
}

/** The right-hand side: an attempt of this clip or of a saved session (null + a note if it needs its video). */
async function sideB(): Promise<{ D: Analysis; att: Attempt; src: string; env: SavedSession['env']; name: string } | null> {
  const v = $<HTMLSelectElement>('#cmpB').value, need = $<HTMLElement>('#cmpNeed'), selAtt = $<HTMLSelectElement>('#cmpBAtt');
  need.style.display = 'none'; selAtt.style.display = 'none';
  if (!v) return null;
  if (v.startsWith('a:')) {
    const att = S.D!.attempts.find((x) => x.n === +v.slice(2))!;
    return { D: S.D!, att, src: video.currentSrc, env: envMode(), name: `ATTEMPT ${att.n}` };
  }
  const s = saved.find((x) => x.id === v.slice(2)); if (!s) return null;
  let D = savedD.get(s.id);
  if (!D) { D = analyseSaved(s) ?? undefined; if (!D) return null; savedD.set(s.id, D); }
  if (!D.attempts.length) { $<HTMLElement>('#cmpNote').textContent = t('cmp.noAtt'); return null; }
  const prev = selAtt.dataset.sess === s.id ? +selAtt.value : NaN;
  selAtt.innerHTML = D.attempts.map((a) => `<option value="${a.n}">${attName(a)}</option>`).join('');
  selAtt.dataset.sess = s.id; selAtt.style.display = '';
  const best = D.attempts.find((a) => a.sent) ?? D.attempts.reduce((b, a) => (a.highComM > b.highComM ? a : b));
  selAtt.value = String(D.attempts.some((a) => a.n === prev) ? prev : best.n);
  const att = D.attempts.find((a) => a.n === +selAtt.value)!;
  const src = savedVideo.get(s.id);
  if (!src) { need.style.display = ''; $<HTMLElement>('#cmpNeedName').textContent = s.clip!.file; return null; }
  const day = new Date(s.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }).toUpperCase();
  return { D, att, src, env: s.env ?? 'gym', name: `ATTEMPT ${att.n} · ${day}` };
}

async function build(): Promise<void> {
  pair = null; playing = false; $<HTMLButtonElement>('#cmpPlay').textContent = '▶';
  const D = S.D!, note = $<HTMLElement>('#cmpNote'); note.textContent = '';
  const a = D.attempts.find((x) => `a:${x.n}` === $<HTMLSelectElement>('#cmpA').value);
  const b = await sideB();
  const ok = !!(a && b && !(b.D === D && b.att.n === a.n));
  $<HTMLButtonElement>('#cmpExport').disabled = !ok || !window.VideoEncoder; $<HTMLInputElement>('#cmpSeek').disabled = !ok; $<HTMLButtonElement>('#cmpPlay').disabled = !ok;
  if (!a || !b) { clear(); return; }
  if (b.D === D && b.att.n === a.n) { note.textContent = t('cmp.same'); clear(); return; }
  note.textContent = t('cmp.loading');
  const [va, vb] = await Promise.all([newVideo(video.currentSrc), newVideo(b.src)]);
  const L = makeSide({ D, att: a, video: va, style: S.style, env: envText(envMode()), name: `ATTEMPT ${a.n}` });
  const Rt = makeSide({ D: b.D, att: b.att, video: vb, style: S.style, env: envText(b.env ?? 'gym'), name: b.name });
  if (blurOn()) { L.r.s.blur = blurFn(knownTrack(S.raw)); Rt.r.s.blur = blurFn(knownTrack(b.D === D ? S.raw : b.D)); }
  pair = makePair(L, Rt, $<HTMLSelectElement>('#cmpMode').value as SyncMode, routeLabel(routeInfo()).toUpperCase());
  const seek = $<HTMLInputElement>('#cmpSeek'); seek.max = String(pair.total - 1); seek.value = '0'; n = 0;
  note.textContent = !window.VideoEncoder ? t('cmp.noExport') : '';
  await show(0);
}

function clear(): void { const c = cmpCv(), x = c.getContext('2d')!; x.fillStyle = '#0A0B0D'; x.fillRect(0, 0, c.width, c.height); }

/** Draw frame k (drops requests that arrive while a frame is still being drawn, keeps the last one). */
async function show(k: number): Promise<void> {
  want = k; if (drawing || !pair) return;
  drawing = true;
  try { while (want >= 0 && pair) { const q = want; want = -1; n = q; await drawPair(cmpCv(), pair, q); } } finally { drawing = false; }
}

async function play(): Promise<void> {
  if (!pair) return;
  playing = !playing; $<HTMLButtonElement>('#cmpPlay').textContent = playing ? '❚❚' : '▶';
  if (n >= pair.total - 1) n = 0;
  const seek = $<HTMLInputElement>('#cmpSeek');
  while (playing && pair && n < pair.total - 1) { await show(n + 1); seek.value = String(n); }
  playing = false; $<HTMLButtonElement>('#cmpPlay').textContent = '▶';
}

async function exportPair(): Promise<void> {
  if (!pair || exporting) return;
  exporting = true; playing = false;
  const btn = $<HTMLButtonElement>('#cmpExport'); btn.disabled = true;
  try {
    if (blurOn()) for (const sd of [pair.a, pair.b]) {
      const key = sd.D === S.D && S.raw ? S.raw : sd.D;
      $<HTMLElement>('#cmpNote').textContent = t('blur.scanning', { k: 0, n: '…' });
      sd.r.s.blur = blurFn(await peopleTrack(key, sd.r.video, sd.D));
    } else { pair.a.r.s.blur = null; pair.b.r.s.blur = null; }
    const blob = await renderPairVideo(cmpCv(), pair, (k, total, eta) => { $<HTMLElement>('#cmpNote').textContent = t('st.rendering', { n: k, total, eta: Math.ceil(eta) }); });
    const name = `${S.srcName}_A${pair.a.att.n}_vs_${pair.b.D === S.D ? 'A' + pair.b.att.n : 'saved'}_side-by-side.mp4`;
    download(blob, name, $<HTMLElement>('#cmpDl'));
    $<HTMLElement>('#cmpNote').textContent = t('cmp.done', { name }); setStatus(t('cmp.done', { name }), 'ok');
  } catch (e) { console.error(e); $<HTMLElement>('#cmpNote').textContent = t('st.exportFail', { msg: (e as Error).message }); }
  exporting = false; btn.disabled = false; void show(n);
}

export async function openCompare(): Promise<void> {
  if (!S.D || !S.D.attempts.length || S.busy) return;
  dlg().showModal(); clear();
  await fillChoices(); await build();
}

export function initCompare(): void {
  const d = dlg();
  $<HTMLButtonElement>('#cmpClose').onclick = () => { playing = false; d.close(); };
  d.addEventListener('close', () => { playing = false; });
  for (const id of ['#cmpA', '#cmpB', '#cmpBAtt', '#cmpMode']) $<HTMLSelectElement>(id).onchange = () => { void build(); };
  $<HTMLInputElement>('#cmpSeek').oninput = (e) => { playing = false; void show(+(e.target as HTMLInputElement).value); };
  $<HTMLButtonElement>('#cmpPlay').onclick = () => { void play(); };
  $<HTMLButtonElement>('#cmpExport').onclick = () => { void exportPair(); };
  $<HTMLButtonElement>('#cmpPick').onclick = () => $('#cmpFile').click();
  $<HTMLInputElement>('#cmpFile').onchange = (e) => {
    const inp = e.target as HTMLInputElement, f = inp.files?.[0]; inp.value = ''; if (!f) return;
    const id = $<HTMLSelectElement>('#cmpB').value.slice(2), s = saved.find((x) => x.id === id); if (!s) return;
    const url = URL.createObjectURL(f), probe = document.createElement('video');
    probe.preload = 'metadata'; probe.src = url;
    probe.onloadedmetadata = () => {
      if (Math.abs(probe.duration - s.clip!.duration) > 0.5) { URL.revokeObjectURL(url); $<HTMLElement>('#cmpNote').textContent = t('cmp.wrongVideo', { name: s.clip!.file }); return; }
      savedVideo.set(s.id, url); void build();
    };
  };
}
