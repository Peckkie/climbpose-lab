// M17 ui — sidebar report: Flow score, metric cards, attempts (with result override), crux breakdown.
import { clamp01, fmt } from '../util';
import { S } from '../app/store';
import { gotoCrux, process } from '../app/actions';
import { $, setStatus, video } from './dom';
import { listRatings, ratingKey, ratingStats, ratingsFile, vote, type RatingKind } from '../history/feedback';
import { download } from '../export/files';
import { APP_VERSION } from '../app/version';
import { envMode } from './environment-panel';
import { envText } from '../environment';
import { renderHistory, saveCurrentSession } from './history-panel';
import { t, getLang, type Key } from './i18n';
import { sayCue, sayTip } from '../coaching';
import { openGuide, TIP_FOR } from './guide';
import { exportCruxSequence, refreshExport } from './export-panel';
import { openCompare } from './compare-panel';
import { applyBlur } from './privacy-panel';

export function renderStats(): void {
  const el = $<HTMLElement>('#stats'), D = S.D;
  refreshExport(); applyBlur();
  if (!D) { el.innerHTML = `<div class="note">${t('report.empty')}</div>`; return; }
  const M = D.M, sc = D.sc, E = envText(envMode()), f = (v: number, d = 1) => isFinite(v) ? v.toFixed(d) : '–';
  const card = (k: string, v: string, score: number | null, desc: string) =>
    `<div class="m"><div class="k"><span>${k}</span>${score != null ? `<span>${Math.round(score * 100)}</span>` : ''}</div><div class="v">${v}</div>${score != null ? `<div class="meter"><i style="width:${Math.round(score * 100)}%"></i></div>` : ''}<p>${desc}</p></div>`;
  const attempts = D.attempts.length ? D.attempts.map((a) => `#${a.n} · ${fmt(D.t0 + a.i0 / D.fps)} · ${a.dur.toFixed(1)} s · <b style="color:${a.sent ? '#FFD23F' : 'var(--bad)'}">${a.sent ? E.sent : t('att.notSent')}</b>${a.lastHold ? ` · ${a.sent ? t('att.top') : t('att.last')} ${t('att.hold')} #${a.lastHold.n}${isFinite(a.lastHoldM as number) ? ' (' + (a.lastHoldM as number).toFixed(1) + ' m)' : ''}` : ''} · ${a.end}
    <select data-att="${a.n}" style="margin-left:6px;background:var(--panel2);border:1px solid var(--line);border-radius:6px;font-size:11px"><option value="auto"${a.override === 'auto' ? ' selected' : ''}>${t('att.auto')}${a.sentAuto ? t('att.autoSent') : t('att.autoNot')}</option><option value="sent"${a.override === 'sent' ? ' selected' : ''}>${t('att.sent')}</option><option value="fail"${a.override === 'fail' ? ' selected' : ''}>${t('att.fail')}</option></select>`).join('<br>')
    : t('m.attempts.none');
  const clip = `${S.srcFile || S.srcName}|${isFinite(video.duration) ? video.duration.toFixed(1) : '0'}`;
  const votes = new Map(listRatings().map((r) => [r.key, r.vote]));
  const rate = (att: number, kind: RatingKind, id: string) => {
    const v = votes.get(ratingKey(clip, att, kind, id)), b = (n: 1 | -1, ico: string, tip: Key) =>
      `<button data-rate="${att}|${kind}|${id}" data-v="${n}" aria-pressed="${v === n}" title="${t(tip)}" aria-label="${t(tip)}">${ico}</button>`;
    return `<span class="rate">${b(1, '👍', 'rate.up')}${b(-1, '👎', 'rate.down')}</span>`;
  };
  const wall = M.wallDeg > 0 ? t('m.load.overhang', { d: M.wallDeg }) : M.wallDeg < 0 ? t('m.load.slab') : t('m.load.vertical');
  const issues = D.quality, warns = issues.filter((q) => q.level === 'warn');
  const quality = `<div class="m" style="border-color:${warns.length ? '#FFB020' : 'var(--line)'}"><div class="k"><span>${t('q.title')}</span><span>${warns.length ? '⚠ ' + warns.length : '✓'}</span></div>
    <p>${warns.length ? '' : `<span style="color:#3DDC97">●</span> ${t('q.good')}${issues.length ? '<br>' : ''}`}${issues.map((q) => `<span style="color:${q.level === 'warn' ? '#FFB020' : 'var(--mute)'}">●</span> ${t(`q.${q.id}` as Key, { v: q.value, v2: q.value2 ?? '' })}${TIP_FOR[q.id] ? ` <a href="#" data-guide="${TIP_FOR[q.id]}" style="color:var(--accent)">${t('q.fix')}</a>` : ''}`).join('<br>')}</p></div>`;
  el.innerHTML = quality + `<div class="score"><div class="big">${M.flow}</div><div><b>${t('report.flow')}</b><br><small>${t('report.tracked', { p: Math.round(M.coverage * 100) })}</small></div></div>
  <div class="metrics">
  ${card(t('m.fluency'), f(M.ldlj, 2), sc.fluency, t('m.fluency.d'))}
  ${card(t('m.path'), f(M.gie, 2), sc.path, t('m.path.d'))}
  ${card(t('m.arms'), isFinite(M.straightArm) ? Math.round(M.straightArm * 100) + '%' : '–', sc.arms, t('m.arms.d'))}
  ${card(t('m.feet'), t('m.feet.v', { f: M.footMoves, h: M.handMoves, r: f(M.footHand, 2) }), sc.feet, t('m.feet.d', { hh: M.handHolds, fh: M.footHolds }))}
  ${card(t('m.attempts'), t('m.attempts.v', { n: M.attempts, s: M.sends }), null, attempts)}
  ${card(t('m.high'), t('m.high.v', { f: f(M.highFootM, 2), c: f(M.ascentM, 2), s: f(M.vSpeed, 1) }), null, t('m.high.d'))}
  ${card(t('m.load'), isFinite(M.handShare) ? t('m.load.v', { h: Math.round(M.handShare * 100), k: Math.round(M.peakHandKg), nm: Math.round(M.peakShoulderNm) }) : '–', isFinite(M.handShare) ? clamp01(1 - (M.handShare - 0.25) / 0.5) : null,
    t('m.load.d', { kg: M.bodyKg, assumed: M.bodyKgAssumed ? t('m.load.assumed') : '', wall, pct: isFinite(M.highLoadPct) ? t('m.load.pctOf', { p: Math.round(M.highLoadPct * 100) }) : '–' }))}
  ${card(t('m.move'), t('m.move.v', { m: Math.round((1 - M.immobility) * 100), r: Math.round(M.immobility * 100), n: M.moves }), null, t('m.move.d'))}
  ${card(t('m.straight'), f(M.straightness, 2), null, t('m.straight.d'))}
  </div>
  ${D.attempts.length ? `<button class="btn small" id="cmpOpen" style="margin-top:10px;width:100%">${t('cmp.open')}</button>` : ''}
  <h3 style="margin-top:18px"><span>✕</span> ${t('crux.title')}</h3>
  ${D.cruxes.length ? D.cruxes.map((c, k) => `<div class="m"><div class="k"><span>${t('crux.att', { n: c.att, t: fmt(D.t0 + c.i / D.fps) })}</span><span style="display:flex;gap:6px"><button class="btn small" data-seq="${k}">${t('crux.seq')}</button><button class="btn small" data-crux="${k}">${t('crux.go')}</button></span></div>
    <div class="cues">${c.cues.map((q) => `<div class="cue"><span><span style="color:${q.bad ? 'var(--bad)' : '#3DDC97'}">●</span> ${sayCue(q.id, q.p, getLang())}</span>${rate(c.att, 'cue', q.id)}</div>`).join('')}</div>${c.tipKeys.length ? `<div class="cues" style="color:var(--text)">${c.tipKeys.map((k) => `<div class="cue"><span><b style="color:var(--accent)">${t('crux.try')}</b> ${sayTip(k.id, k.p, getLang())}</span>${rate(c.att, 'tip', k.id)}</div>`).join('')}</div>` : ''}</div>`).join('') + `<div class="note" id="rateSum"></div>` : `<div class="note">${t('crux.none')}</div>`}
  <div class="note">${t('crux.note')}</div>`;
  el.insertAdjacentHTML('beforeend', `<h3 style="margin-top:18px"><span>⟲</span> ${t('hist.title')}</h3><button class="btn small" id="saveSess">${t('hist.save')}</button><div id="hist"></div>`);
  $<HTMLButtonElement>('#saveSess').onclick = saveCurrentSession; renderHistory();
  el.querySelectorAll<HTMLAnchorElement>('[data-guide]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); openGuide(a.dataset.guide); }));
  el.querySelector<HTMLButtonElement>('#cmpOpen')?.addEventListener('click', () => { void openCompare(); });
  el.querySelectorAll<HTMLButtonElement>('[data-seq]').forEach((b) => (b.onclick = () => exportCruxSequence(+b.dataset.seq!)));
  el.querySelectorAll<HTMLButtonElement>('[data-crux]').forEach((b) => (b.onclick = () => gotoCrux(+b.dataset.crux!)));
  const sum = el.querySelector<HTMLElement>('#rateSum');
  const showSum = () => {
    if (!sum) return;
    const all = listRatings(), st = ratingStats(all);
    sum.innerHTML = st.agree == null ? t('rate.none') : `${t('rate.summary', { up: st.up, down: st.down, a: st.agree })} · <a href="#" id="rateDl" style="color:var(--accent)">${t('rate.dl')}</a>`;
    const dl = sum.querySelector<HTMLAnchorElement>('#rateDl');
    if (dl) dl.onclick = (e) => { e.preventDefault(); download(new Blob([ratingsFile(all)], { type: 'application/json' }), 'climbpose-ratings.json', $<HTMLElement>('#dlArea')); setStatus(t('rate.saved', { n: all.length }), 'ok'); };
  };
  showSum();
  el.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach((b) => (b.onclick = () => {
    const [att, kind, id] = b.dataset.rate!.split('|'), c = D.cruxes.find((x) => x.att === +att);
    const src = kind === 'cue' ? c?.cues.find((q) => q.id === id) : c?.tipKeys.find((k) => k.id === id);
    if (!src) return;
    const next = vote({ key: ratingKey(clip, +att, kind as RatingKind, id), clip, att: +att, kind: kind as RatingKind, id, p: src.p, bad: 'bad' in src ? src.bad : undefined,
      vote: +b.dataset.v! as 1 | -1, date: new Date().toISOString(), app: APP_VERSION });
    const v = next.find((r) => r.key === ratingKey(clip, +att, kind as RatingKind, id))?.vote;
    b.parentElement!.querySelectorAll<HTMLButtonElement>('button').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.v! === v)));
    showSum();
  }));
  el.querySelectorAll<HTMLSelectElement>('[data-att]').forEach((sel) => (sel.onchange = () => {
    const n = sel.dataset.att!;
    if (sel.value === 'auto') delete S.attemptResult[n]; else S.attemptResult[n] = sel.value as 'sent' | 'fail';
    process();
  }));
}
