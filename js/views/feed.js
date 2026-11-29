// Défilement express (format vertical façon réseaux sociaux) : glisser vers le haut = suivante, vers le bas = retour.
// Formats courts seulement : vrai/faux, QCM, cartes à réponse courte, pièges, chiffres et délais.
// Règle de comptage : une question compte dans la progression seulement si l'on a répondu, ou affiché la correction.
// Avancer sans répondre est permis : rien n'est alors enregistré.
import * as E from '../engine.js';
import { C, isValidated, playable } from '../content.js';
import { esc, partChip, toast } from '../ui.js';
import { go } from '../app.js';

export const GOAL = 20; // objectif d'une session de défilement
const PALIER = 10;
const MAX_ENONCE = 300, MAX_OPTS = 700, MAX_REPONSE = 200, BATCH = 25;
// Chiffre isolé (pas « H2A » ni « L. 821-71 ») ou délai / durée en toutes lettres.
const NUM = /(^|[^\p{L}\d.-])\d+(?![\d-])|\b(jours?|mois|ans|années?|délai|heures?)\b|\b(deux|trois|quatre|cinq|six|sept|huit|dix|quinze|trente)\s+(exercices|jours|mois|ans|années)/iu;
const choice = it => (it.options || []).some(o => o.correct);
export const isShort = it => {
  if (!playable(it) || (it.enonce || '').length > MAX_ENONCE) return false;
  if (choice(it)) return it.type !== 'qrc' && it.options.reduce((a, o) => a + o.texte.length, 0) <= MAX_OPTS && it.options.length <= 5;
  return (it.type === 'carte' || it.type === 'qrc') && !!it.reponse && it.reponse.length <= MAX_REPONSE;
};
const isNumeric = it => NUM.test((it.reponse || '') + ' ' + (it.options || []).filter(o => o.correct).map(o => o.texte).join(' '));

let F = null; // état conservé si l'on quitte et revient

function pool(filter) {
  const now = Date.now(); const eod = new Date(now); eod.setHours(23, 59, 59, 999);
  const items = E.trainable(filter.part ? { part: filter.part } : {}).filter(isShort).filter(it => filter.kind !== 'chiffres' || isNumeric(it));
  const due = [], errs = [], fresh = [], rest = [];
  for (const it of items) {
    const c = E.S.cards.get(it.id); const e = E.S.errors.get(it.id);
    if (e && !e.resolved) errs.push(it);
    else if (!c || !c.fsrs) fresh.push(it);
    else if (c.fsrs.due <= eod.getTime()) due.push(it);
    else rest.push(it);
  }
  const sh = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // Révisions dues et erreurs d'abord, puis nouveautés, puis le reste : chacun mélangé, EC et CAC entrelacés par le hasard.
  return [...sh(due), ...sh(errs), ...sh(fresh), ...sh(rest)].map(it => ({ kind: 'q', id: it.id }));
}
function pieges(filter) {
  const out = [];
  for (const n of C.notions.values()) {
    if (!isValidated(n) || (filter.part && n.partie !== filter.part && n.partie !== 'commun')) continue;
    for (const p of n.pieges || []) if (p.length <= 320) out.push({ kind: 'piege', notion: n.id, text: p });
  }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

function build(filter) {
  const qs = pool(filter); const ps = filter.kind === 'chiffres' ? [] : pieges(filter);
  const slides = [];
  let p = 0;
  qs.forEach((q, i) => { slides.push(q); if (i % 6 === 5 && p < ps.length) slides.push(ps[p++]); });
  return { filter, all: slides, shown: Math.min(BATCH, slides.length), i: 0, st: {}, sure: false, t: Date.now(), counted: 0, ok: 0, streak: 0, bestRun: 0, xp: 0 };
}

// ------------------------------------------------------------------ Rendu d'une diapositive
function slideHTML(s, k) {
  const st = F.st[k] || {};
  if (s.kind === 'piege') {
    const n = C.notions.get(s.notion);
    return `<section class="slide piege" data-k="${k}"><div class="slide-in">
      <div class="row wrap" style="gap:6px">${n ? partChip(n.partie) : ''}<span class="chip bad">⚠ Piège à éviter</span></div>
      <div class="serif" style="font-size:21px;line-height:1.4;margin:18px 0">${esc(s.text)}</div>
      ${n ? `<button class="chip" data-go="notion/${encodeURIComponent(n.id)}">Fiche : ${esc(n.titre)} ›</button>` : ''}
      <div class="s" style="margin-top:14px">À lire seulement : ne compte pas dans la progression.</div></div></section>`;
  }
  const it = C.items.get(s.id); if (!it) return `<section class="slide" data-k="${k}"></section>`;
  const tags = `<div class="row wrap" style="gap:6px">${partChip(it.partie)}<span class="chip">${it.type === 'vf' ? 'Vrai ou faux' : choice(it) ? 'QCM' : 'Rappel'}</span>${isNumeric(it) ? '<span class="chip brass">Chiffre / délai</span>' : ''}${it.session ? `<span class="chip">${esc(it.session.label)}</span>` : ''}${isValidated(it) ? '' : '<span class="chip warn">À vérifier</span>'}</div>`;
  let body = '';
  if (choice(it)) {
    const good = new Set(it.options.filter(o => o.correct).map(o => o.lettre)); const done = st.done;
    body = it.options.map(o => {
      const cls = !done ? '' : good.has(o.lettre) ? 'good' : (st.chosen || []).includes(o.lettre) ? 'wrong' : 'dim';
      return `<button class="opt ${cls}" data-l="${esc(o.lettre)}" ${done ? 'disabled' : ''}><b>${esc(o.lettre)}</b><span>${esc(o.texte)}</span></button>`;
    }).join('') + (done ? '' : `<button class="s" data-reveal style="margin-top:6px;text-decoration:underline">Je ne sais pas : voir la correction</button>`);
  } else {
    body = st.revealed ? `<div class="card" style="background:var(--ok2);border:none"><div class="k" style="color:var(--ok)">Réponse</div><div style="font-size:16px;font-weight:600;line-height:1.45;margin-top:6px">${esc(it.reponse)}</div></div>
        ${st.done ? '' : `<div class="row" style="gap:8px"><button class="btn sec" data-g="1" style="color:var(--bad)">Je ne savais pas</button><button class="btn" data-g="3">Je savais</button></div>`}`
      : `<button class="btn" data-reveal>Voir la réponse</button>`;
  }
  const verdict = st.done ? `<div class="toastres" style="display:block;background:var(--${st.ok ? 'ok' : 'bad'}2);margin-top:10px"><b style="color:var(--${st.ok ? 'ok' : 'bad'})">${st.ok ? '✓ Juste' : st.revealOnly ? 'Correction affichée' : '✕ Pas tout à fait'}</b>${st.xp ? ` <span class="chip brass" style="float:right">+${st.xp} XP</span>` : ''}
      ${it.explication ? `<span class="s" style="color:var(--ink)"><br>${esc(it.explication.slice(0, 230))}${it.explication.length > 230 ? '…' : ''}</span>` : ''}${it.verification?.correction_actualisee ? `<div class="s" style="color:var(--blue);margin-top:6px"><b>Mise à jour :</b> ${esc(it.verification.correction_actualisee.slice(0, 200))}${it.verification.correction_actualisee.length > 200 ? '…' : ''}</div>` : ''}</div>
      <button class="s" data-go="question/${encodeURIComponent(it.id)}" style="text-decoration:underline">Détail et sources ›</button>` : '';
  return `<section class="slide part-${(it.partie || 'commun').toLowerCase()} ${st.done ? (st.ok ? 'is-ok' : 'is-ko') : ''}" data-k="${k}"><div class="slide-in">${tags}
    <div class="serif" style="font-size:19px;font-weight:600;line-height:1.38;margin:14px 0 12px">${esc(it.enonce)}</div>${body}${verdict}</div>
    </section>`;
}

function endSlide() {
  return `<section class="slide end" data-k="${F.all.length}"><div class="slide-in center"><div style="font-size:44px">🏁</div><div class="h1 serif" style="margin:8px 0">Fil terminé</div>
    <div class="p">${F.counted} question(s) comptée(s), ${F.ok} juste(s), meilleure série ${F.bestRun}, +${F.xp} XP.</div>
    <div class="row" style="gap:8px;margin-top:16px;justify-content:center"><button class="btn sec" style="width:auto" data-go="">Accueil</button><button class="btn" style="width:auto" id="again">↻ Nouveau fil</button></div></div></section>`;
}

// ------------------------------------------------------------------ Écran
export async function flux(p) {
  const filter = { part: p.part || '', kind: p.kind || '' };
  if (!F || F.filter.part !== filter.part || F.filter.kind !== filter.kind || p.nouveau) F = build(filter);
  const empty = !F.all.length;
  const html = `<div class="feed" id="feed" tabindex="-1">${empty ? `<section class="slide"><div class="slide-in center"><div class="h2 serif">Rien à faire défiler</div><div class="p" style="margin-top:8px">Aucune question courte avec ce filtre. Importez le paquet des annales ou changez de filtre.</div></div></section>`
    : F.all.slice(0, F.shown).map(slideHTML).join('') + (F.shown >= F.all.length ? endSlide() : '')}</div>
  <div class="feedbar"><button class="x" data-go="" aria-label="Fermer">✕</button>
    <div class="seg" style="flex:1;max-width:330px">${[['', '', 'Tout'], ['EC', '', 'EC'], ['CAC', '', 'CAC'], ['', 'chiffres', 'Chiffres']].map(([pa, ki, l]) => `<button data-f="${pa}|${ki}" class="${filter.part === pa && filter.kind === ki ? 'on' : ''}">${l}</button>`).join('')}</div>
    <button class="chip ${F.sure ? 'ink' : ''}" id="sure" title="Répondre en étant sûr : compte pour la maîtrise, mais une erreur devient « dangereuse »">${F.sure ? '✓ Sûr' : 'Sûr ?'}</button></div>
  <div class="feedhud"><div class="goalbar" title="Objectif de la session : ${GOAL} questions comptées"><i id="goal" style="width:${Math.min(100, F.counted / GOAL * 100)}%"></i></div>
    <span class="streak ${F.streak >= 3 ? 'hot' : ''}" id="streak" title="Bonnes réponses d'affilée">🔥 ${F.streak}</span></div>
  <div class="feedcount" id="fc">${F.i ? '' : '↑ Glissez pour passer · '}${F.counted} comptée${F.counted > 1 ? 's' : ''} · ${F.ok} juste${F.ok > 1 ? 's' : ''}</div>`;

  const mount = root => {
    const feed = root.querySelector('#feed');
    root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const [part, kind] = b.dataset.f.split('|'); go('flux', { part, kind }); });
    root.querySelector('#sure').onclick = e => { F.sure = !F.sure; e.target.classList.toggle('ink', F.sure); e.target.textContent = F.sure ? '✓ Sûr' : 'Sûr ?'; toast(F.sure ? 'Vos réponses comptent comme « sûr » : elles font avancer la maîtrise.' : 'Réponses comptées comme « hésitant ».', 3200); };
    if (empty) return;
    feed.addEventListener('click', e => { if (e.target.closest('#again')) { F = null; go('flux', { part: filter.part, kind: filter.kind, nouveau: Date.now() }); } });
    const refresh = k => { const old = feed.querySelector(`.slide[data-k="${k}"]`); const tmp = document.createElement('div'); tmp.innerHTML = slideHTML(F.all[k], k); old.replaceWith(tmp.firstElementChild); };
    const counter = () => {
      root.querySelector('#fc').textContent = `${F.counted} comptée${F.counted > 1 ? 's' : ''} · ${F.ok} juste${F.ok > 1 ? 's' : ''} · +${F.xp} XP`;
      root.querySelector('#goal').style.width = Math.min(100, F.counted / GOAL * 100) + '%';
      const sk = root.querySelector('#streak'); sk.textContent = '🔥 ' + F.streak; sk.classList.toggle('hot', F.streak >= 3);
      sk.classList.remove('pop', 'drop'); void sk.offsetWidth; sk.classList.add(F.lastOk ? 'pop' : 'drop');
    };
    const best = () => E.S.settings.feedBest || 0;
    const banner = (big, small, cls = '') => {
      const d = document.createElement('div'); d.className = 'feedbanner ' + cls; d.innerHTML = `<div class="big">${big}</div><div class="s">${small}</div>`;
      root.appendChild(d); setTimeout(() => d.classList.add('out'), 1900); setTimeout(() => d.remove(), 2400);
    };
    const save = async (k, it, r) => {
      const ms = Math.min(Date.now() - (F.seenAt || Date.now()), 5 * 60000);
      await E.record(it, { ...r, ms, session: 'flux' });
      // Même barème que l'XP de l'appli : juste « sûr » +4, « hésitant » +2, carte sue +2.
      const gain = r.mode === 'qcm' ? (r.correct ? (r.certainty === 'sur' ? 4 : 2) : 0) : (r.grade >= 3 ? 2 : 0);
      F.st[k].xp = gain; F.xp += gain; refresh(k); feed.querySelector(`.slide[data-k="${k}"]`)?.classList.add('anim');
      F.counted++; F.lastOk = !!r.correct; if (r.correct) { F.ok++; F.streak++; } else F.streak = 0;
      F.bestRun = Math.max(F.bestRun, F.streak);
      counter();
      const el = feed.querySelector(`.slide[data-k="${k}"]`); if (el && gain) { const x = document.createElement('div'); x.className = 'xpfloat'; x.textContent = `+${gain} XP`; el.appendChild(x); setTimeout(() => x.remove(), 1300); }
      if (F.streak >= 3 && F.streak > best()) { await E.saveSettings({ feedBest: F.streak }); if (F.streak === best() && !F.recordShown) { F.recordShown = true; banner('🏆 Record', `Nouvelle meilleure série : ${F.streak} d'affilée`, 'gold'); } }
      else if ([5, 10, 15, 20, 30].includes(F.streak)) banner(`🔥 ${F.streak} d'affilée`, F.streak >= 10 ? 'Niveau associé.' : 'Belle série, continuez.');
      if (F.counted % PALIER === 0) setTimeout(() => banner(`Palier ${F.counted}`, `${F.ok} justes sur ${F.counted} · meilleure série ${F.bestRun}${F.counted === GOAL ? ' · objectif atteint ✓' : ''}`, F.counted === GOAL ? 'gold' : ''), 700);
    };
    feed.addEventListener('click', async e => {
      const sl = e.target.closest('.slide'); if (!sl) return; const k = +sl.dataset.k; const s = F.all[k]; if (!s || s.kind !== 'q') return;
      const it = C.items.get(s.id); const st = F.st[k] = F.st[k] || {}; F.st[k] = st;
      const opt = e.target.closest('[data-l]');
      if (opt && !st.done) {
        const multi = it.type === 'qcm_multi';
        st.chosen = multi ? [...new Set([...(st.chosen || []), opt.dataset.l])] : [opt.dataset.l];
        if (multi && st.chosen.length < it.options.filter(o => o.correct).length) { opt.classList.add('sel'); return; }
        st.done = true; st.ok = E.checkQCM(it, st.chosen);
        const cert = F.sure ? 'sur' : 'hesitant';
        refresh(k); await save(k, it, { mode: 'qcm', grade: E.gradeQCM(st.ok, cert), correct: st.ok, certainty: cert, answer: st.chosen });
        return;
      }
      if (e.target.closest('[data-reveal]') && !st.done) {
        if (choice(it)) { // correction affichée sans réponse : compte comme « à revoir »
          st.done = true; st.ok = false; st.revealOnly = true; refresh(k);
          await save(k, it, { mode: 'qcm', grade: 1, correct: false, certainty: null, answer: null });
        } else { st.revealed = true; refresh(k); }
        return;
      }
      const g = e.target.closest('[data-g]');
      if (g && st.revealed && !st.done) { const v = +g.dataset.g; st.done = true; st.ok = v >= 3; refresh(k); await save(k, it, { mode: 'carte', grade: v, correct: v >= 3 }); }
    });
    // Carte retournée mais non notée au moment de passer : comptée comme « difficile » (correction vue).
    const leave = async k => { const s = F.all[k]; const st = F.st[k]; if (s?.kind === 'q' && st?.revealed && !st.done) { st.done = true; st.ok = false; st.revealOnly = true; await save(k, C.items.get(s.id), { mode: 'carte', grade: 2, correct: null }); refresh(k); } };
    const io = new IntersectionObserver(entries => {
      for (const en of entries) if (en.isIntersecting && en.intersectionRatio > 0.6) {
        const k = +en.target.dataset.k; if (k === F.i) continue;
        leave(F.i); F.i = k; F.seenAt = Date.now(); if (k === target) target = null;
        if (k >= F.shown - 5 && F.shown < F.all.length) { // charger la suite
          const from = F.shown; F.shown = Math.min(F.all.length, F.shown + BATCH);
          feed.insertAdjacentHTML('beforeend', F.all.slice(from, F.shown).map((s, j) => slideHTML(s, from + j)).join('') + (F.shown >= F.all.length ? endSlide() : ''));
          feed.querySelectorAll('.slide').forEach(x => io.observe(x));
        }
      }
    }, { root: feed, threshold: [0.6] });
    feed.querySelectorAll('.slide').forEach(x => io.observe(x));
    let target = null; // touches enchaînées rapidement : on vise l'écran suivant de la cible, pas de l'écran affiché
    const to = k => { target = k; feed.querySelector(`.slide[data-k="${k}"]`)?.scrollIntoView({ behavior: document.documentElement.classList.contains('reduce-motion') ? 'auto' : 'smooth' }); };
    requestAnimationFrame(() => { feed.querySelector(`.slide[data-k="${F.i}"]`)?.scrollIntoView(); F.seenAt = Date.now(); feed.focus({ preventScroll: true }); });
    const key = e => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'j') { e.preventDefault(); to(Math.min(F.shown - 1, (target ?? F.i) + 1)); }
      else if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'k') { e.preventDefault(); to(Math.max(0, (target ?? F.i) - 1)); }
      else if (/^[a-eA-E]$/.test(e.key) || e.key === 'v' || e.key === 'f') { const b = feed.querySelector(`.slide[data-k="${F.i}"] [data-l="${e.key.toUpperCase()}"]`); b?.click(); }
      else if (e.key === ' ' || e.key === 'Enter') { const b = feed.querySelector(`.slide[data-k="${F.i}"] [data-reveal]`); if (b) { e.preventDefault(); b.click(); } }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); io.disconnect(); leave(F.i); };
  };
  return { html, mount, bare: true };
}
