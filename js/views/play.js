// Séances, exercices (carte, QCM, QRC), examens blancs et jeux.
import * as E from '../engine.js';
import * as db from '../db.js';
import { preview } from '../fsrs.js';
import { C, playable } from '../content.js';
import { esc, toast, confetti, ring, fr, pct, partChip, modal } from '../ui.js';
import { headChips, sourceBox, correctionBlocks } from './item.js';
import { go, rerender } from '../app.js';

// ------------------------------------------------------------------ Séance : préparation
export async function sessionIntro(p) {
  const minutes = parseInt(p.min || E.S.settings.dailyMinutes, 10);
  const filter = {};
  if (p.chapter) filter.chapter = p.chapter;
  if (p.part) filter.part = p.part;
  if (p.notion) filter.notion = p.notion;
  let plan;
  if (p.mode === 'erreurs') plan = errorSession();
  else plan = E.buildSession(minutes, filter);
  const chapters = [...C.chapters.values()].filter(c => E.trainable({ chapter: c.id }).length);
  const labels = { revision: ['Révisions arrivées à échéance', 'blue'], erreur: ['Erreurs à rattraper', 'bad'], nouveau: ['Nouveautés', 'ec'] };
  const groups = Object.entries(plan.counts).filter(([, n]) => n);
  const html = `
  <div class="topbar"><button class="x" data-go="" aria-label="Fermer">✕</button><div class="h3">Votre séance</div><span class="pill">${p.mode === 'erreurs' ? 'Rattrapage' : minutes + ' min'}</span></div>
  <div class="h1 serif" style="margin-bottom:4px">${plan.steps.length} exercice${plan.steps.length > 1 ? 's' : ''}, environ ${Math.max(1, Math.round(plan.seconds / 60))} min</div>
  <div class="p" style="margin-bottom:14px">${p.mode === 'erreurs' ? 'Vos erreurs non résolues, les « dangereuses » d\'abord.' : 'Préparée selon vos échéances, vos erreurs et l\'équilibre EC / CAC.'}</div>
  <div class="card">${groups.length ? groups.map(([k, n], i) => `<div class="step"><div class="sq" style="background:var(--${labels[k][1]}2);color:var(--${labels[k][1]})">${i + 1}</div><div class="grow"><b>${labels[k][0]}</b><div class="s">${n} exercice${n > 1 ? 's' : ''}</div></div></div>`).join('') : '<div class="empty">Rien à réviser avec ces filtres.</div>'}</div>
  ${p.mode === 'erreurs' ? '' : `<div class="card"><div class="k" style="margin-bottom:8px">Durée</div><div class="seg">${[5, 10, 15, 20, 30, 45].map(m => `<button data-min="${m}" class="${m === minutes ? 'on' : ''}">${m}</button>`).join('')}</div>
  <label class="field" style="margin-top:12px"><span class="k">Travailler un chapitre précis (facultatif)</span><select class="input" id="chap"><option value="">Tout le programme (recommandé)</option>
  ${chapters.map(c => `<option value="${esc(c.id)}" ${c.id === p.chapter ? 'selected' : ''}>${c.partie} · ${esc(c.titre)}</option>`).join('')}</select></label>
  <div class="s">Les QRC deviennent des cartes de rappel dans les séances de moins de 15 minutes.</div></div>`}`;
  const dock = `<button class="btn" id="go" style="min-height:58px;font-size:17px" ${plan.steps.length ? '' : 'disabled'}>▶ Démarrer</button>`;
  return {
    html, dock,
    mount: root => {
      root.querySelectorAll('[data-min]').forEach(b => b.onclick = () => go('seance', { ...p, min: b.dataset.min }));
      root.querySelector('#chap')?.addEventListener('change', e => go('seance', { ...p, chapter: e.target.value }));
    },
    mountDock: d => d.querySelector('#go').onclick = () => { startPlayer(plan, p.mode === 'erreurs' ? 'Rattrapage' : `Séance de ${minutes} min`); },
  };
}

function errorSession() {
  const errs = [...E.S.errors.values()].filter(e => !e.resolved && C.items.get(e.id) && playable(C.items.get(e.id)))
    .sort((a, b) => (b.dangerous ? 1 : 0) - (a.dangerous ? 1 : 0) || b.count - a.count).slice(0, 15);
  const steps = errs.map(e => { const it = C.items.get(e.id); return { item: it.id, mode: (it.options || []).some(o => o.correct) ? 'qcm' : 'carte', why: 'erreur' }; });
  return { steps, seconds: steps.reduce((a, s) => a + E.COST[s.mode], 0), counts: { erreur: steps.length } };
}

// ------------------------------------------------------------------ Lecteur
let P = null;
export function startPlayer(plan, label) {
  P = { label, steps: plan.steps, i: 0, phase: 'ask', results: [], combo: 0, bestCombo: 0, t0: Date.now(), tq: Date.now(), xp0: E.xp(), chosen: [], text: '', grid: {}, flipped: false };
  go('jouer');
}

export async function player(p) {
  if (!P) { const plan = E.buildSession(parseInt(p.min || E.S.settings.dailyMinutes, 10)); P = null; startPlayer(plan, 'Séance'); }
  if (!P || !P.steps.length) return { html: '<div class="empty">Aucun exercice. <a href="#/">Retour</a></div>' };
  if (P.i >= P.steps.length) { go('bilan'); return { html: '' }; }
  const step = P.steps[P.i]; const it = C.items.get(step.item);
  const seg = `<div class="seg5">${P.steps.map((_, k) => `<i class="${k < P.i ? 'd' : k === P.i ? 'c' : ''}"></i>`).join('')}</div>`;
  const top = `<div class="row" style="gap:10px;margin-top:2px"><button class="x" id="quit" aria-label="Quitter">✕</button><div class="grow">${seg}</div>${P.combo >= 2 ? `<span class="combo" id="combo">🔥 ×${P.combo}</span>` : ''}</div>`;
  const quit = root => root.querySelector('#quit').onclick = () => { if (P.results.length && confirm('Terminer la séance maintenant ? Vos réponses sont enregistrées.')) go('bilan'); else if (!P.results.length) { P = null; go(''); } };
  if (!it) { P.i++; return player(p); }
  if (step.mode === 'qcm') return qcmView(it, top, quit);
  if (step.mode === 'qrc') return qrcView(it, top, quit);
  return cardView(it, top, quit);
}

function next() { P.i++; P.phase = 'ask'; P.chosen = []; P.text = ''; P.grid = {}; P.flipped = false; P.tq = Date.now(); rerender(); }

async function commit(it, r) {
  const res = await E.record(it, { ...r, ms: Date.now() - P.tq, session: P.label });
  const good = r.correct ?? (r.grade >= 3);
  P.combo = good ? P.combo + 1 : 0; P.bestCombo = Math.max(P.bestCombo, P.combo);
  P.results.push({ item: it.id, mode: r.mode, correct: good, grade: r.grade, certainty: r.certainty, dangerous: res.entry.dangerous, before: res.levelBefore, after: res.levelAfter });
  return res;
}

const causeChips = it => `<div class="card" id="causes"><div class="k" style="margin-bottom:8px">Pourquoi cette erreur ? (pour cibler vos révisions)</div><div class="row wrap" style="gap:6px">${Object.entries(E.CAUSES).map(([k, v]) => `<button class="chip" data-cause="${k}">${v}</button>`).join('')}</div></div>`;
const mountCauses = (root, it) => root.querySelectorAll('[data-cause]').forEach(b => b.onclick = async () => {
  await E.setErrorCause(it.id, b.dataset.cause);
  root.querySelectorAll('[data-cause]').forEach(x => x.classList.toggle('ink', x === b)); toast('Cause enregistrée');
});

// ---- Carte de rappel (flashcard) ----
function cardView(it, top, quit) {
  const card = E.S.cards.get(it.id);
  const pv = preview(card && card.fsrs, Date.now(), { requestRetention: E.S.settings.requestRetention });
  const back = (it.options || []).some(o => o.correct) ? (it.options.filter(o => o.correct).map(o => `${o.lettre}) ${o.texte}`).join(' ; ')) : it.reponse;
  const html = `${top}
  <div class="row between" style="margin-bottom:4px">${headChips(it)}</div>
  <div class="flipwrap"><div class="flip ${P.flipped ? 'on' : ''}" id="flip" role="button" tabindex="0" aria-label="Retourner la carte">
    <div class="face"><div class="k">Question</div><div class="serif q" style="margin-top:14px">${esc(it.enonce)}</div><div style="flex:1"></div><div class="s center">Répondez de tête, puis touchez la carte (ou Espace)</div></div>
    <div class="face back"><div class="k">Réponse</div><div style="font-size:17px;line-height:1.5;margin-top:10px;font-weight:600">${esc(back || '')}</div>
      ${it.explication ? `<div class="p" style="margin-top:10px">${esc(it.explication.slice(0, 420))}${it.explication.length > 420 ? '…' : ''}</div>` : ''}<div style="flex:1"></div>
      <div class="s" style="margin-top:10px">${esc((it.refs || []).map(r => r.texte || r).join(' ; ').slice(0, 160))}</div></div>
  </div></div>
  <div class="row between" style="margin-top:12px;padding:0 4px">
    <button class="s" id="fav">${card?.fav ? '★ Favori' : '☆ Favori'}</button><button class="s" id="note">✎ Note perso</button><button class="s" id="flag">⚑ Signaler</button><button class="s" data-go="question/${encodeURIComponent(it.id)}">§ Source</button></div>
  ${card?.note ? `<div class="src" style="margin-top:10px">Ma note : ${esc(card.note)}</div>` : ''}`;
  const dock = P.flipped ? `<div class="rate">
    <button data-g="1" style="background:var(--bad2);color:var(--bad)">Je ne savais pas<small>${pv[1]}</small></button>
    <button data-g="2" style="background:var(--warn2);color:var(--warn)">Difficile<small>${pv[2]}</small></button>
    <button data-g="3" style="background:var(--ok2);color:var(--ok)">Correct<small>${pv[3]}</small></button>
    <button data-g="4" style="background:var(--blue2);color:var(--blue)">Facile<small>${pv[4]}</small></button></div>`
    : `<button class="btn" id="show" style="min-height:58px">Voir la réponse</button>`;
  const flip = () => { P.flipped = true; rerender(); };
  const key = e => { if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return; if (e.code === 'Space') { e.preventDefault(); if (!P.flipped) flip(); } else if (P.flipped && '1234'.includes(e.key)) grade(+e.key); };
  const grade = async g => {
    document.removeEventListener('keydown', key);
    await commit(it, { mode: 'carte', grade: g, correct: g >= 3 ? true : g === 1 ? false : null });
    if (g === 1) { // proposer la cause, puis continuer
      modal(`<div class="h2" style="margin-bottom:8px">Noté pour la suite</div><p class="p" style="margin-bottom:10px">Cette carte revient dans 10 minutes et entre dans le carnet d'erreurs.</p>${causeChips(it)}<button class="btn" data-close>Continuer</button>`,
        (m, close) => { mountCauses(m, it); m.querySelector('.btn').onclick = () => { close(); next(); }; });
    } else next();
  };
  return {
    html, dock,
    mount: root => {
      quit(root);
      root.querySelector('#flip').onclick = () => { if (!P.flipped) flip(); };
      root.querySelector('#fav').onclick = async () => { await E.updateCard(it.id, { fav: !(card && card.fav) }); rerender(); };
      root.querySelector('#note').onclick = async () => { const n = prompt('Note personnelle :', card?.note || ''); if (n !== null) { await E.updateCard(it.id, { note: n }); rerender(); } };
      root.querySelector('#flag').onclick = () => flagItem(it);
      document.addEventListener('keydown', key);
      return () => document.removeEventListener('keydown', key);
    },
    mountDock: d => { d.querySelector('#show')?.addEventListener('click', flip); d.querySelectorAll('[data-g]').forEach(b => b.onclick = () => grade(+b.dataset.g)); },
  };
}

export async function flagItem(it) {
  const why = prompt('Signaler une erreur sur cette question (ce qui vous semble faux) :');
  if (!why) return;
  const card = E.S.cards.get(it.id) || {};
  await E.updateCard(it.id, { flags: [...(card.flags || []), { t: Date.now(), why }] });
  toast('Signalement enregistré (Base > Signalements)');
}

// ---- QCM ----
function qcmView(it, top, quit) {
  const multi = it.type === 'qcm_multi';
  const goodSet = new Set(it.options.filter(o => o.correct).map(o => o.lettre));
  if (P.phase === 'ask') {
    const html = `${top}${headChips(it)}<div class="serif q">${esc(it.enonce)}</div>
      ${multi ? '<div class="s" style="margin:-6px 0 10px">Plusieurs réponses possibles.</div>' : ''}
      ${it.options.map(o => `<button class="opt ${P.chosen.includes(o.lettre) ? 'sel' : ''}" data-l="${esc(o.lettre)}"><b>${esc(o.lettre)}</b><span>${esc(o.texte)}</span></button>`).join('')}`;
    const dock = `<div class="k center" style="margin-bottom:8px">Validez en indiquant votre certitude</div><div class="cert">
      <button data-c="hasard" style="background:var(--soft);color:var(--ink2)" ${P.chosen.length ? '' : 'disabled'}>Au hasard<small>H</small></button>
      <button data-c="hesitant" style="background:var(--warn2);color:var(--warn)" ${P.chosen.length ? '' : 'disabled'}>Hésitant<small>J</small></button>
      <button data-c="sur" style="background:var(--ink);color:var(--bg)" ${P.chosen.length ? '' : 'disabled'}>Sûr<small>K</small></button></div>`;
    const choose = l => { P.chosen = multi ? (P.chosen.includes(l) ? P.chosen.filter(x => x !== l) : [...P.chosen, l]) : [l]; rerender(); };
    const validate = async c => {
      if (!P.chosen.length) return;
      const ok = E.checkQCM(it, P.chosen);
      P.cert = c; P.ok = ok; P.phase = 'show';
      P.lastRes = await commit(it, { mode: 'qcm', grade: E.gradeQCM(ok, c), correct: ok, certainty: c, answer: P.chosen });
      if (ok && c === 'sur' && P.combo > 0 && P.combo % 5 === 0) confetti();
      rerender();
    };
    const key = e => { const l = e.key.toUpperCase(); if (it.options.some(o => o.lettre === l)) choose(l); else if (e.key === 'h') validate('hasard'); else if (e.key === 'j') validate('hesitant'); else if (e.key === 'k' || e.key === 'Enter') validate('sur'); };
    return {
      html, dock,
      mount: root => { quit(root); root.querySelectorAll('[data-l]').forEach(b => b.onclick = () => choose(b.dataset.l)); document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); },
      mountDock: d => d.querySelectorAll('[data-c]').forEach(b => b.onclick = () => validate(b.dataset.c)),
    };
  }
  // correction
  const ok = P.ok, c = P.cert;
  const msg = ok ? (c === 'sur' ? ['Juste !', 'Bien joué : réponse sûre et exacte.'] : c === 'hesitant' ? ['Juste, mais hésitant', 'Elle reviendra vite pour consolider.'] : ['Juste… au hasard', 'Ne compte pas comme une notion maîtrisée.'])
    : (c === 'sur' ? ['Erreur dangereuse', 'Faux alors que vous étiez sûr : priorité de révision.'] : ['Pas cette fois', 'Ajoutée au carnet d\'erreurs.']);
  const gain = ok ? (c === 'sur' ? 4 : c === 'hesitant' ? 2 : 1) : 0;
  const html = `${top}
    <div class="toastres" style="background:var(--${ok ? 'ok' : 'bad'}2)"><div class="ic" style="background:var(--${ok ? 'ok' : 'bad'})">${ok ? '✓' : '✕'}</div><div class="grow"><div style="font-weight:800;font-size:17px;color:var(--${ok ? 'ok' : 'bad'})">${msg[0]}</div><div class="s" style="color:var(--ink2)">${msg[1]}</div></div>${gain ? `<span class="chip brass">+${gain} XP</span>` : ''}</div>
    ${P.lastRes && P.lastRes.levelAfter === 'maitrisee' && P.lastRes.levelBefore !== 'maitrisee' ? '<div class="notice">🏅 Question maîtrisée : +25 XP</div>' : ''}
    <div class="serif" style="font-size:16px;font-weight:600;margin-bottom:10px">${esc(it.enonce)}</div>
    ${it.options.map(o => `<div class="opt ${goodSet.has(o.lettre) ? 'good' : P.chosen.includes(o.lettre) ? 'wrong' : 'dim'}"><b>${esc(o.lettre)}</b><span>${esc(o.texte)}</span></div>`).join('')}
    ${correctionBlocks(it)}${sourceBox(it)}
    ${!ok ? causeChips(it) : ''}`;
  const dock = `<div class="row" style="gap:10px"><button class="btn sec" id="flag" style="width:64px" aria-label="Signaler">⚑</button><button class="btn" id="next" style="min-height:58px">Continuer</button></div>`;
  const key = e => { if (e.key === 'Enter' || e.code === 'Space' || e.key === 'ArrowRight') { e.preventDefault(); next(); } };
  return {
    html, dock,
    mount: root => { quit(root); if (!ok) mountCauses(root, it); document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); },
    mountDock: d => { d.querySelector('#next').onclick = next; d.querySelector('#flag').onclick = () => flagItem(it); },
  };
}

// ---- QRC ----
function qrcView(it, top, quit) {
  const grille = it.grille && it.grille.length ? it.grille : [it.reponse];
  if (P.phase === 'ask') {
    const html = `${top}${headChips(it)}<div class="s">${it.session && it.session.format === 'QRC' ? 'Question rédigée · conseillé : 3 min' : 'Répondez en quelques lignes'}</div>
      <div class="serif q">${esc(it.enonce)}</div>
      <label class="field"><span class="k">Votre réponse (ou réfléchissez de tête)</span><textarea class="input" id="ans" placeholder="Règle, conditions, organe compétent, délai…">${esc(P.text)}</textarea></label>
      <div class="s">Astuce : règle → application → nuance. Les références ne sont pas exigées en QRC, mais elles aident à être précis.</div>`;
    const dock = `<button class="btn" id="reveal" style="min-height:58px">Voir la correction</button>`;
    return {
      html, dock,
      mount: root => { quit(root); const ta = root.querySelector('#ans'); ta.oninput = () => { P.text = ta.value; }; },
      mountDock: d => d.querySelector('#reveal').onclick = () => { P.phase = 'grade'; P.grid = {}; rerender(); },
    };
  }
  const vals = grille.map((_, k) => P.grid[k] ?? 0);
  const ratio = vals.reduce((a, b) => a + b, 0) / grille.length;
  const html = `${top}${headChips(it)}<div class="serif" style="font-size:16px;font-weight:600;margin-bottom:10px">${esc(it.enonce)}</div>
    ${P.text ? `<div class="card" style="background:var(--soft);border:none"><div class="k">Votre réponse</div><div class="p" style="margin-top:4px;white-space:pre-wrap">${esc(P.text)}</div></div>` : ''}
    <div class="row between" style="margin:12px 0 8px"><div class="h3">Avez-vous écrit… ?</div><span class="combo">${fr(ratio * (ex.format === 'QCM' ? 1 : 2), 2)} / ${ex.format === 'QCM' ? 1 : 2}</span></div>
    ${grille.map((g, k) => `<button class="tg" data-k="${k}" data-v="${vals[k]}"><span class="sw"></span><span class="grow">${esc(g)}</span></button>`).join('')}
    <div class="s" style="margin:2px 0 12px">Touchez une fois = oui, deux fois = à moitié, trois fois = non. C'est votre auto-évaluation : l'application ne corrige pas automatiquement un texte juridique.</div>
    ${correctionBlocks(it)}${sourceBox(it)}`;
  const dock = `<button class="btn" id="val" style="min-height:58px">Valider ma note (${fr(ratio * 2, 2)} / 2)</button>`;
  return {
    html, dock,
    mount: root => { quit(root); root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = +b.dataset.k; const v = P.grid[k] ?? 0; P.grid[k] = v === 0 ? 1 : v === 1 ? 0.5 : 0; rerender(); }); },
    mountDock: d => d.querySelector('#val').onclick = async () => {
      const g = E.gradeQRC(ratio);
      await commit(it, { mode: 'qrc', grade: g, correct: ratio >= 0.6, score: ratio, answer: P.text });
      if (g === 1) modal(`<div class="h2" style="margin-bottom:8px">Ajoutée au carnet d'erreurs</div>${causeChips(it)}<button class="btn" data-close>Continuer</button>`, (m, close) => { mountCauses(m, it); m.querySelector('.btn').onclick = () => { close(); next(); }; });
      else next();
    },
  };
}

// ------------------------------------------------------------------ Bilan
export async function bilan() {
  if (!P) { go(''); return { html: '' }; }
  const R = P.results; const ok = R.filter(r => r.correct).length;
  const gained = E.xp() - P.xp0; const st = E.streak();
  const up = R.filter(r => r.after !== r.before && ['acquise', 'maitrisee'].includes(r.after));
  const bad = R.filter(r => !r.correct); const dangerous = R.filter(r => r.dangerous).length;
  const due = E.dueCounts();
  const mins = Math.round((Date.now() - P.t0) / 60000);
  const html = `<div class="center" style="margin-top:14px"><div style="width:86px;height:86px;border-radius:50%;background:var(--brass2);margin:0 auto;display:grid;place-items:center;font-size:42px">🏁</div>
    <div class="h1 serif" style="margin-top:12px">Séance terminée</div><div class="p">${mins} min · ${R.length} exercice${R.length > 1 ? 's' : ''}${E.todayMinutes() >= E.S.settings.dailyMinutes ? ' · objectif du jour atteint' : ''}</div></div>
    <div class="grid3" style="margin:18px 0 12px">
      <div class="mini center"><div class="big">${ok}</div><div class="s">justes / ${R.length}</div></div>
      <div class="mini center"><div class="big" style="color:var(--brass)">+${gained}</div><div class="s">XP</div></div>
      <div class="mini center"><div class="big">🔥 ${st.n}</div><div class="s">jour${st.n > 1 ? 's' : ''} de série</div></div></div>
    <div class="card"><div class="h3" style="margin-bottom:6px">Ce qui a bougé</div>
      ${up.length ? up.slice(0, 6).map(r => `<div class="li"><span class="chip ok">↑ ${E.LEVEL_LABEL[r.after]}</span><span class="grow s" style="color:var(--ink)">${esc(C.items.get(r.item)?.enonce.slice(0, 80))}…</span></div>`).join('') : '<div class="s">Les progrès de maîtrise apparaissent au fil des révisions espacées.</div>'}
      ${bad.slice(0, 4).map(r => `<div class="li"><span class="chip bad">✕ à revoir</span><span class="grow s" style="color:var(--ink)">${esc(C.items.get(r.item)?.enonce.slice(0, 80))}…</span></div>`).join('')}</div>
    ${dangerous ? `<div class="card" style="background:var(--bad2);border:none"><b style="color:var(--bad)">Erreur${dangerous > 1 ? 's' : ''} dangereuse${dangerous > 1 ? 's' : ''} : ${dangerous}</b><div class="p">Vous étiez « sûr » mais c'était faux. Elle${dangerous > 1 ? 's reviennent' : ' revient'} en tête demain.</div></div>` : ''}
    <div class="s center">Demain : ${due.tomorrow} révision(s) prévue(s). Meilleure série de bonnes réponses : ${P.bestCombo}.</div>`;
  const dock = `<div class="row" style="gap:10px"><button class="btn sec" data-go="erreurs">Mes erreurs</button><button class="btn" id="end">Terminer</button></div>`;
  if (ok / Math.max(1, R.length) >= 0.8 && R.length >= 5) setTimeout(confetti, 300);
  return { html, dock, mountDock: d => d.querySelector('#end').onclick = () => { P = null; go(''); } };
}

// ------------------------------------------------------------------ Examens blancs
export async function examHome() {
  const sealed = E.sealedSet();
  const sess = [...C.sessions.values()].sort((a, b) => b.annee - a.annee || (a.mois < b.mois ? 1 : -1));
  const scorable = s => s.items.every(id => playable(C.items.get(id)));
  const html = `<div class="h1 serif" style="margin:6px 0 4px">Examen blanc</div>
  <div class="p" style="margin-bottom:14px">Conditions réelles : 1 heure, 20 questions, aucune correction avant la fin. QCM : 1 point par bonne réponse, faux = 0 (note <b>calculée</b>). QRC : 2 points par question, notés avec la grille (note <b>auto-évaluée</b>).</div>
  <div class="h3" style="margin-bottom:8px">Sujets scellés (jamais vus en révision)</div>
  ${sess.filter(s => sealed.has(s.id)).map(s => examCard(s, scorable(s))).join('') || '<div class="card s">Aucun sujet scellé. Choisissez-en dans Réglages.</div>'}
  <div class="card"><div class="h3">Examen personnalisé</div><div class="p" style="margin:4px 0 10px">10 questions EC + 10 CAC tirées hors sujets scellés.</div>
    <div class="row" style="gap:8px"><button class="btn small sec" data-custom="QCM">Format QCM</button><button class="btn small sec" data-custom="QRC">Format QRC</button></div></div>
  <details class="card"><summary>Autres annales complètes (déjà utilisées en révision)</summary><div style="margin-top:10px">${sess.filter(s => !sealed.has(s.id)).map(s => examCard(s, scorable(s))).join('')}</div></details>
  ${E.S.exams.length ? `<div class="h3" style="margin:6px 0 8px">Résultats</div>${E.S.exams.map(x => `<button class="card tap row" style="width:100%;text-align:left" data-go="examen-res/${x.id}"><div class="grow"><b>${esc(x.label)}</b><div class="s">${new Date(x.t).toLocaleDateString('fr-FR')} · ${x.minutes_used} min</div></div><span class="big">${fr(x.note, 2)}</span><span class="chip ${x.kind === 'calculee' ? 'blue' : 'warn'}">${x.kind === 'calculee' ? 'calculée' : 'auto-évaluée'}</span></button>`).join('')}` : ''}`;
  return {
    html,
    mount: root => {
      root.querySelectorAll('[data-exam]').forEach(b => b.onclick = () => startExam(E.examFromSession(b.dataset.exam)));
      root.querySelectorAll('[data-custom]').forEach(b => b.onclick = () => { const ex = E.customExam(b.dataset.custom); if (ex.items.length < 10) return toast('Pas assez de questions de ce format.'); startExam(ex); });
    },
  };
}
const examCard = (s, ok) => `<div class="card row"><div class="grow"><b>${esc(s.label)}</b><div class="s">${s.format} · ${s.items.length} questions${ok ? '' : ' · correction incomplète : non notable'}</div></div>
  <span class="chip ${s.format === 'QCM' ? 'blue' : 'brass'}">${s.format}</span><button class="btn small" style="width:auto" data-exam="${esc(s.id)}" ${ok ? '' : 'disabled'}>Lancer</button></div>`;

let X = null;
export function startExamFromSession(id) { startExam(E.examFromSession(id)); }
function startExam(ex) {
  if (!ex) return;
  X = { ex, i: 0, answers: {}, marked: new Set(), t0: Date.now(), phase: 'run' };
  go('examen-run');
}

export async function examRun() {
  if (!X) { go('examen'); return { html: '' }; }
  const { ex } = X; const left = Math.max(0, ex.minutes * 60000 - (Date.now() - X.t0));
  if (X.phase === 'grade') return examGrade();
  const id = ex.items[X.i]; const it = C.items.get(id); const a = X.answers[id] || {};
  const mm = String(Math.floor(left / 60000)).padStart(2, '0'), ss = String(Math.floor(left / 1000) % 60).padStart(2, '0');
  const nAns = ex.items.filter(k => X.answers[k] && (X.answers[k].chosen?.length || X.answers[k].text)).length;
  const html = `<div class="row between" style="margin:2px 0 12px"><button class="x" id="pause" aria-label="Abandonner">✕</button>
    <div class="row" style="gap:10px"><svg viewBox="0 0 120 120" style="width:48px;height:48px">${ring(48, 13, left / (ex.minutes * 60000), 'var(--brass)', 'var(--soft)')}</svg><div><div id="clock" style="font-size:26px;font-weight:800;color:var(--brass);line-height:1">${mm}:${ss}</div><div class="s">restantes</div></div></div>
    <button class="x" id="mark" aria-label="Marquer">${X.marked.has(id) ? '★' : '⚑'}</button></div>
  <div class="row between" style="margin-bottom:8px"><span class="chip">${esc(ex.label)}</span><span class="s">${nAns} / ${ex.items.length} répondues</span></div>
  <div class="nv" style="margin-bottom:14px">${ex.items.map((k, n) => `<button data-n="${n}" class="${X.answers[k] && (X.answers[k].chosen?.length || X.answers[k].text) ? 'a' : ''} ${X.marked.has(k) ? 'm' : ''} ${n === X.i ? 'cur' : ''}">${n + 1}</button>`).join('')}</div>
  <div class="s">Question ${X.i + 1} · ${it.partie === 'CAC' ? '<span style="color:var(--cac)">Commissariat aux comptes</span>' : '<span style="color:var(--ec)">Expertise comptable</span>'}</div>
  <div class="serif q">${esc(it.enonce)}</div>
  ${E.examAuto(ex, it) ? it.options.map(o => `<button class="opt ${(a.chosen || []).includes(o.lettre) ? 'sel' : ''}" data-l="${esc(o.lettre)}"><b>${esc(o.lettre)}</b><span>${esc(o.texte)}</span></button>`).join('')
    : `<textarea class="input" id="txt" style="min-height:170px" placeholder="Votre réponse rédigée">${esc(a.text || '')}</textarea>`}`;
  const dock = `<div class="row" style="gap:10px"><button class="btn sec" id="prev" style="width:76px" ${X.i ? '' : 'disabled'}>‹</button>${X.i < ex.items.length - 1 ? '<button class="btn" id="nxt">Question suivante</button>' : '<button class="btn brass" id="fin">Rendre la copie</button>'}</div>
    <div class="s center" style="margin-top:8px">Pas de correction avant la fin, comme le jour J.${X.i < ex.items.length - 1 ? ' <button class="s" id="fin2" style="text-decoration:underline">Rendre maintenant</button>' : ''}</div>`;
  const finish = () => { X.gl = ex.items.filter(k => !E.examAuto(ex, C.items.get(k))); if (!X.gl.length) saveAndShow(); else { X.phase = 'grade'; X.gi = 0; rerender(); } };
  let timer;
  return {
    html, dock,
    mount: root => {
      timer = setInterval(() => {
        const l = Math.max(0, ex.minutes * 60000 - (Date.now() - X.t0)); const el = root.querySelector('#clock');
        if (el) el.textContent = `${String(Math.floor(l / 60000)).padStart(2, '0')}:${String(Math.floor(l / 1000) % 60).padStart(2, '0')}`;
        if (l <= 0) { clearInterval(timer); toast('Temps écoulé : copie rendue.'); finish(); }
      }, 1000);
      root.querySelector('#pause').onclick = () => { if (confirm('Abandonner cet examen ? Il ne sera pas enregistré.')) { X = null; go('examen'); } };
      root.querySelector('#mark').onclick = () => { X.marked.has(id) ? X.marked.delete(id) : X.marked.add(id); rerender(); };
      root.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { X.i = +b.dataset.n; rerender(); });
      root.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { X.answers[id] = { ...a, chosen: [b.dataset.l], certainty: 'sur' }; rerender(); });
      const t = root.querySelector('#txt'); if (t) t.oninput = () => { X.answers[id] = { ...a, text: t.value }; };
      return () => clearInterval(timer);
    },
    mountDock: d => {
      d.querySelector('#prev').onclick = () => { X.i--; rerender(); };
      d.querySelector('#nxt')?.addEventListener('click', () => { X.i++; rerender(); });
      const f = () => { const missing = ex.items.length - nAns; if (!missing || confirm(`${missing} question(s) sans réponse. Rendre quand même ?`)) { clearInterval(timer); finish(); } };
      d.querySelector('#fin')?.addEventListener('click', f); d.querySelector('#fin2')?.addEventListener('click', f);
    },
  };
}

function examGrade() {
  // QRC : auto-évaluation question par question avec la grille, une fois la copie rendue.
  const { ex } = X; const id = X.gl[X.gi]; const it = C.items.get(id); const a = X.answers[id] || {};
  const grille = it.grille && it.grille.length ? it.grille : [it.reponse];
  a.grid = a.grid || {}; X.answers[id] = a;
  const vals = grille.map((_, k) => a.grid[k] ?? 0); const ratio = vals.reduce((s, v) => s + v, 0) / grille.length; a.ratio = ratio;
  const html = `<div class="k">Correction de votre copie · question rédigée ${X.gi + 1} / ${X.gl.length} (n° ${ex.items.indexOf(id) + 1})</div>
    <div class="serif" style="font-size:17px;font-weight:600;margin:6px 0 10px">${esc(it.enonce)}</div>
    <div class="card" style="background:var(--soft);border:none"><div class="k">Votre réponse</div><div class="p" style="white-space:pre-wrap;margin-top:4px">${esc(a.text || '(sans réponse)')}</div></div>
    <div class="row between" style="margin:10px 0 8px"><div class="h3">Éléments attendus</div><span class="combo">${fr(ratio * (ex.format === 'QCM' ? 1 : 2), 2)} / ${ex.format === 'QCM' ? 1 : 2}</span></div>
    ${grille.map((g, k) => `<button class="tg" data-k="${k}" data-v="${vals[k]}"><span class="sw"></span><span class="grow">${esc(g)}</span></button>`).join('')}
    ${correctionBlocks(it)}${sourceBox(it)}`;
  const last = X.gi >= X.gl.length - 1;
  const dock = `<div class="row" style="gap:10px"><button class="btn sec" id="gp" style="width:76px" ${X.gi ? '' : 'disabled'}>‹</button><button class="btn ${last ? 'brass' : ''}" id="gn">${last ? 'Voir ma note' : 'Question suivante'}</button></div>`;
  return {
    html, dock,
    mount: root => root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = +b.dataset.k; const v = a.grid[k] ?? 0; a.grid[k] = v === 0 ? 1 : v === 1 ? 0.5 : 0; rerender(); }),
    mountDock: d => { d.querySelector('#gp').onclick = () => { X.gi--; rerender(); }; d.querySelector('#gn').onclick = () => { if (last) saveAndShow(); else { X.gi++; rerender(); } }; },
  };
}

async function saveAndShow() {
  for (const id of X.gl || []) { const a = X.answers[id]; if (a && a.ratio == null) a.ratio = 0; }
  const row = await E.saveExam(X.ex, X.answers, X.t0);
  X = null; go('examen-res/' + row.id);
}

export async function examResult(p) {
  const r = E.S.exams.find(x => x.id === p.id);
  if (!r) return { html: '<div class="empty">Résultat introuvable.</div>' };
  const byCh = new Map();
  for (const d of r.detail) { const it = C.items.get(d.id); if (!it) continue; const k = it.chapitre_id; const v = byCh.get(k) || [0, 0]; v[0] += d.points; v[1] += d.max; byCh.set(k, v); }
  const weak = [...byCh.entries()].map(([k, v]) => ({ ch: C.chapters.get(k), rate: v[0] / v[1] })).filter(x => x.ch).sort((a, b) => a.rate - b.rate).slice(0, 4);
  const goal = E.S.settings.goal;
  const html = `<div class="topbar"><button class="x" data-go="examen">‹</button><div class="h3">${esc(r.label)}</div><span></span></div>
  <div class="hero center"><div class="k">${r.kind === 'calculee' ? 'Note calculée (barème du sujet : 1 point par bonne réponse, faux = 0)' : `Note en partie auto-évaluée (${r.self || ''} question(s) notée(s) par vous avec la grille)`}</div>
    <div class="serif" style="font-size:54px;font-weight:600">${fr(r.note, 2)}<span style="font-size:24px"> / 20</span></div>
    <div class="s">${fr(r.pts, 2)} / ${r.max} points · ${r.answered} réponses sur ${r.detail.length} · ${r.minutes_used} min · objectif ${goal} / 20</div></div>
  <div class="notice">Une note d'examen blanc mesure votre niveau sur ce sujet. Ce n'est pas une prévision de votre note à l'examen.</div>
  <div class="card"><div class="h3" style="margin-bottom:6px">Thèmes à renforcer</div>${weak.map(w => `<button class="li" style="width:100%;text-align:left" data-go="seance" data-params='${JSON.stringify({ chapter: w.ch.id, min: 15 })}'>${partChip(w.ch.partie)}<span class="grow">${esc(w.ch.titre)}</span><span class="s">${pct(w.rate)} · réviser ›</span></button>`).join('')}</div>
  <div class="card"><div class="h3" style="margin-bottom:6px">Correction détaillée</div>
  ${r.detail.map((d, n) => { const it = C.items.get(d.id); if (!it) return ''; const a = r.answers[d.id] || {};
    const good = !d.self && it.options?.some(o => o.correct) ? it.options.filter(o => o.correct).map(o => o.lettre).join(', ') : '';
    return `<button class="li" style="width:100%;text-align:left" data-go="question/${encodeURIComponent(d.id)}"><span class="sq" style="background:var(--${d.points >= d.max ? 'ok' : d.points > 0 ? 'warn' : 'bad'}2);color:var(--${d.points >= d.max ? 'ok' : d.points > 0 ? 'warn' : 'bad'})">${n + 1}</span>
      <span class="grow"><span style="font-size:13.5px">${esc(it.enonce.slice(0, 110))}${it.enonce.length > 110 ? '…' : ''}</span><br><span class="s">${good ? `Votre réponse : ${esc((a.chosen || []).join(', ') || '—')} · attendue : ${esc(good)}` : `${fr(d.points, 2)} / ${d.max}`}</span></span></button>`; }).join('')}</div>`;
  return { html };
}

// ------------------------------------------------------------------ Jeux
let G = null;
const MASK = /\b(expert[s]?-comptables?|commissaires? aux comptes|CAC|EC|Ordre des experts-comptables|OEC|CNOEC|CROEC|CNCC|CRCC|H2A|H3C|Haute autorité de l'audit|conseil régional de l'Ordre|Conseil supérieur de l'Ordre|compagnie (nationale|régionale) des commissaires aux comptes|NEP\s?[\d-]+|NP\s?\d+|NPMQ|NPLAB|certification|audit légal|entité (contrôlée|auditée)|mandat|cabinet d'expertise comptable|société d'expertise comptable|mission légale)\b/gi;
export async function game(p) {
  const type = p.type || 'eccac';
  if (!G || G.type !== type) {
    if (type === 'eccac') {
      const pool = [...C.items.values()].filter(it => playable(it) && (it.partie === 'EC' || it.partie === 'CAC') && it.reponse && it.reponse.length > 25 && it.reponse.length < 240 && !E.isSealed(it));
      const pick = []; const ec = pool.filter(i => i.partie === 'EC'), cac = pool.filter(i => i.partie === 'CAC');
      for (let k = 0; k < 10; k++) { if (ec.length) pick.push(ec.splice(Math.floor(Math.random() * ec.length), 1)[0]); if (cac.length) pick.push(cac.splice(Math.floor(Math.random() * cac.length), 1)[0]); }
      pick.sort(() => Math.random() - .5);
      G = { type, items: pick.map(i => i.id), i: 0, score: 0, combo: 0, t0: Date.now(), last: null };
    } else {
      const pool = E.trainable({ type: 'qcm' }).sort(() => Math.random() - .5).slice(0, 10);
      G = { type, items: pool.map(i => i.id), i: 0, score: 0, combo: 0, t0: Date.now(), last: null, limit: 180000 };
    }
  }
  if (!G.items.length) { G = null; return { html: '<div class="topbar"><button class="x" data-go="">✕</button></div><div class="empty">Pas assez de questions pour ce jeu. Importez du contenu.</div>' }; }
  const best = Number(localStorage.getItem('deca.best.' + type) || 0);
  if (G.i >= G.items.length || (G.limit && Date.now() - G.t0 > G.limit)) {
    if (G.score > best) localStorage.setItem('deca.best.' + type, G.score);
    const html = `<div class="center" style="margin-top:30px"><div style="font-size:52px">${G.score >= G.items.length * 0.8 ? '🏆' : '⚖'}</div><div class="h1 serif" style="margin-top:8px">${G.score} / ${G.items.length}</div>
      <div class="p">${G.score > best ? 'Nouveau record !' : `Record : ${best}`} · ${Math.round((Date.now() - G.t0) / 1000)} s</div></div>
      ${G.misses?.length ? `<div class="card" style="margin-top:16px"><div class="h3" style="margin-bottom:6px">À revoir</div>${G.misses.map(id => { const it = C.items.get(id); return `<button class="li" style="width:100%;text-align:left" data-go="question/${encodeURIComponent(id)}">${partChip(it.partie)}<span class="grow s" style="color:var(--ink)">${esc(it.enonce.slice(0, 90))}…</span></button>`; }).join('')}</div>` : ''}`;
    if (G.score >= G.items.length * 0.8) setTimeout(confetti, 200);
    const dock = `<div class="row" style="gap:10px"><button class="btn sec" id="again">Rejouer</button><button class="btn" id="out">Terminer</button></div>`;
    return { html, dock, mountDock: d => { d.querySelector('#again').onclick = () => { G = null; rerender(); }; d.querySelector('#out').onclick = () => { G = null; go(''); }; } };
  }
  const it = C.items.get(G.items[G.i]);
  const seg = `<div class="seg5">${G.items.map((_, k) => `<i class="${k < G.i ? 'd' : k === G.i ? 'c' : ''}"></i>`).join('')}</div>`;
  const top = `<div class="row" style="gap:10px;margin-top:2px"><button class="x" id="q" aria-label="Quitter">✕</button><div class="grow">${seg}</div>${G.combo >= 2 ? `<span class="combo pop">🔥 ×${G.combo}</span>` : ''}</div>`;
  if (type === 'eccac') {
    const text = it.reponse.replace(MASK, '[…]');
    const html = `${top}<div class="center" style="margin:6px 0 10px"><div class="h2 serif">EC ou CAC ?</div><div class="s">À quelle profession s'applique cette règle ?</div></div>
      ${G.last ? `<div class="toastres" style="background:var(--${G.last.ok ? 'ok' : 'bad'}2);padding:10px 14px"><b style="color:var(--${G.last.ok ? 'ok' : 'bad'})">${G.last.ok ? '✓ Exact' : '✕ C\'était ' + G.last.part}</b></div>` : ''}
      <div class="card" style="min-height:260px;display:flex;flex-direction:column;border-radius:26px;box-shadow:var(--shadow)"><div class="k">Règle ${G.i + 1}</div>
        <div class="serif" style="font-size:20px;line-height:1.35;font-weight:600;margin-top:14px">${esc(text)}</div><div style="flex:1"></div>
        <div class="s">Les mots qui trahissent la profession sont masqués […]</div></div>
      <div class="row between s" style="padding:0 4px"><span>Score ${G.score}</span><span>Record ${best}</span></div>`;
    const dock = `<div class="row" style="gap:10px"><button class="btn ec" data-p="EC">← EC</button><button class="btn cac" data-p="CAC">CAC →</button></div>`;
    const answer = async part => {
      const ok = part === it.partie; G.score += ok ? 1 : 0; G.combo = ok ? G.combo + 1 : 0; G.last = { ok, part: it.partie };
      if (!ok) G.misses = [...(G.misses || []), it.id];
      const e = { id: db.uid(), t: Date.now(), item: it.id, mode: 'jeu', grade: null, correct: ok, certainty: null, ms: 6000 };
      E.S.log.push(e); await db.put('log', e);
      G.i++; rerender();
    };
    const key = e => { if (e.key === 'ArrowLeft') answer('EC'); if (e.key === 'ArrowRight') answer('CAC'); };
    return {
      html, dock,
      mount: root => {
        root.querySelector('#q').onclick = () => { G = null; go(''); };
        document.addEventListener('keydown', key);
        const card = root.querySelector('.card'); let x0 = null;
        card.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
        card.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 70) answer(dx < 0 ? 'EC' : 'CAC'); x0 = null; });
        return () => document.removeEventListener('keydown', key);
      },
      mountDock: d => d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => answer(b.dataset.p)),
    };
  }
  // Chrono 10
  const left = Math.max(0, G.limit - (Date.now() - G.t0));
  const html = `${top}<div class="row between" style="margin-bottom:8px"><span class="chip blue">Chrono 10</span><b id="ck" style="color:var(--brass)">${Math.ceil(left / 1000)} s</b></div>
    ${headChips(it)}<div class="serif q">${esc(it.enonce)}</div>
    ${it.options.map(o => `<button class="opt" data-l="${esc(o.lettre)}"><b>${esc(o.lettre)}</b><span>${esc(o.texte)}</span></button>`).join('')}`;
  let tm;
  return {
    html,
    mount: root => {
      root.querySelector('#q').onclick = () => { G = null; go(''); };
      tm = setInterval(() => { const l = Math.max(0, G.limit - (Date.now() - G.t0)); const el = root.querySelector('#ck'); if (el) el.textContent = Math.ceil(l / 1000) + ' s'; if (!l) { clearInterval(tm); rerender(); } }, 500);
      root.querySelectorAll('[data-l]').forEach(b => b.onclick = async () => {
        const ok = E.checkQCM(it, [b.dataset.l]);
        b.classList.add(ok ? 'good' : 'wrong');
        root.querySelectorAll('[data-l]').forEach(x => { if (it.options.find(o => o.lettre === x.dataset.l)?.correct) x.classList.add('good'); });
        G.score += ok ? 1 : 0; G.combo = ok ? G.combo + 1 : 0; if (!ok) G.misses = [...(G.misses || []), it.id];
        await E.record(it, { mode: 'qcm', grade: E.gradeQCM(ok, 'hesitant'), correct: ok, certainty: 'hesitant', ms: 15000, answer: [b.dataset.l] });
        setTimeout(() => { G.i++; rerender(); }, 650);
      });
      return () => clearInterval(tm);
    },
  };
}
