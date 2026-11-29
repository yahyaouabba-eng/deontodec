// Suivre : progrès, carte de maîtrise, carrière et défis, statistiques détaillées, explication des indicateurs.
import * as E from '../engine.js';
import { C, playable, isValidated } from '../content.js';
import { esc, pct, fr, partChip, modal, fmtDate } from '../ui.js';
import { DAY } from '../fsrs.js';

const LV_COLOR = { non_vue: 'var(--soft)', fragile: 'var(--bad)', en_cours: 'var(--warn)', acquise: 'var(--blue)', maitrisee: 'var(--ok)' };

/** Comment chaque indicateur est calculé : affiché dans l'appli, sans pourcentage arbitraire. */
export const EXPLAIN = {
  maitrise: ['Maîtrise', `Une question est <b>maîtrisée</b> quand vous y avez répondu juste en étant « sûr » au moins ${E.MASTERY.sureCount} fois, sur au moins ${E.MASTERY.sureDays} jours différents, et que l'algorithme de révision estime votre mémoire stable au moins ${E.MASTERY.stability} jours.<br><br>
    <b>Acquise</b> : mémoire stable au moins 7 jours. <b>En cours</b> : travaillée, encore instable. <b>Fragile</b> : dernière réponse fausse ou oubliée récemment.<br><br>
    <b>Parcourue ≠ maîtrisée</b> : avoir vu une question une fois ne compte pas comme une connaissance. « Contenu validé maîtrisé » ne compte que les questions dont la réponse est vérifiée sur le texte officiel en vigueur.`],
  revision: ['Révisions dues', `L'appli utilise l'algorithme de répétition espacée FSRS (version 4.5, paramètres publiés par défaut). Après chaque réponse, il estime la stabilité de votre mémoire et programme la prochaine révision au moment où la probabilité de vous en souvenir tombe à ${Math.round(E.S.settings.requestRetention * 100)} % (réglable). Une erreur ramène la question 10 minutes plus tard, puis le lendemain.`],
  note: ['Notes d\'examen blanc', `<b>Note calculée</b> : sujet au format QCM, 1 point par bonne réponse, 0 sinon, ramené sur 20. Aucune part d'appréciation.<br><br><b>Note auto-évaluée</b> : questions rédigées. Vous cochez, après avoir rendu la copie, les éléments attendus que vous avez donnés (présent = 1, partiel = ½). La note dépend de votre honnêteté.<br><br>Une note d'examen blanc mesure votre niveau sur un sujet passé. <b>Ce n'est pas une prévision</b> de votre note à l'examen.`],
  regularite: ['Régularité', `La série compte les jours consécutifs avec au moins une réponse. Elle tient jusqu'à minuit : si vous n'avez pas encore révisé aujourd'hui, la série d'hier reste affichée. L'objectif du jour est atteint quand le temps de réponse cumulé dépasse votre durée quotidienne (chaque réponse compte au plus 10 minutes).`],
  xp: ['XP et niveaux', `L'XP récompense la justesse et la maîtrise, pas les clics :<br>• bonne réponse « sûr » : +4 ; « hésitant » : +2 ; « au hasard » : +1 ; mauvaise réponse : 0<br>• carte notée « bien » ou « facile » : +2<br>• question qui devient maîtrisée : +25<br>• objectif du jour atteint : +15 ; examen blanc terminé : +30<br><br>Niveaux : ${E.LEVELS.map(([x, n]) => `${n} (${x} XP)`).join(', ')}.`],
  frequence: ['Fréquence aux annales', `Nombre de questions posées sur une rubrique dans les sujets 2018-2026 disponibles. C'est une <b>fréquence passée</b>, pas une probabilité de tomber en mai 2027 : le jury peut interroger n'importe quelle partie du programme. Le classement des questions par rubrique est automatique (mots-clés) et peut contenir des erreurs.`],
  equilibre: ['Équilibre EC / CAC', `Part du temps de réponse des 7 derniers jours passée sur des questions EC et CAC. Les sujets récents comptent 10 questions de chaque partie : le moteur de séance propose d'abord des nouveautés dans la partie en retard.`],
  certitude: ['Certitude', `Avant de voir la correction d'un QCM, vous indiquez si vous êtes sûr, hésitant, ou si vous répondez au hasard. Une réponse juste « au hasard » est traitée comme un oubli (révision rapprochée). Une réponse fausse alors que vous étiez sûr est une <b>erreur dangereuse</b> : elle passe en tête du carnet d'erreurs. Le taux « sûr et juste » mesure si votre confiance est fiable.`],
};
export function explain(key) {
  const e = EXPLAIN[key]; if (!e) return;
  modal(`<div class="h2 serif" style="margin-bottom:8px">${e[0]}</div><div class="p">${e[1]}</div><button class="btn" data-close style="margin-top:14px">Compris</button>`);
}
const help = k => `<button class="help" data-help="${k}">comment ?</button>`;
const mountHelp = root => root.querySelectorAll('[data-help]').forEach(b => b.onclick = () => explain(b.dataset.help));

function dailySeries(days = 28, now = Date.now()) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = E.dayKey(now - i * DAY);
    const L = E.S.log.filter(l => E.dayKey(l.t) === k);
    out.push({ k, min: L.reduce((a, l) => a + (l.ms || 0), 0) / 60000, n: L.length, ok: L.filter(l => l.correct).length });
  }
  return out;
}

// ------------------------------------------------------------------ Progrès
export async function progres() {
  const all = E.trainable(); const cov = E.coverage(all);
  const lv = {}; for (const it of all) { const l = E.level(it); lv[l] = (lv[l] || 0) + 1; }
  const sr = E.successRate(30); const st = E.streak(); const bal = E.weekBalance();
  const series = dailySeries(28); const maxMin = Math.max(E.S.settings.dailyMinutes, ...series.map(d => d.min));
  const parts = ['EC', 'CAC'].map(p => ({ p, cov: E.coverage(all.filter(i => i.partie === p)) }));
  const exams = E.S.exams.slice(0, 8).reverse();
  const html = `<div class="h1 serif" style="margin:6px 0 12px">Progrès</div>
  <div class="grid-desk">
  <div class="card"><div class="row between"><div class="h3">Maîtrise du contenu</div>${help('maitrise')}</div>
    <div class="bar" style="height:16px;margin:12px 0 8px;display:flex">${['maitrisee', 'acquise', 'en_cours', 'fragile'].map(k => `<i style="position:static;border-radius:0;width:${all.length ? (lv[k] || 0) / all.length * 100 : 0}%;background:${LV_COLOR[k]}"></i>`).join('')}</div>
    <div class="row wrap" style="gap:10px">${['maitrisee', 'acquise', 'en_cours', 'fragile', 'non_vue'].map(k => `<span class="s"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${LV_COLOR[k]};border:1px solid var(--line)"></span> ${E.LEVEL_LABEL[k]} ${lv[k] || 0}</span>`).join('')}</div>
    <div class="s" style="margin-top:8px">${all.length} questions disponibles à l'entraînement. Contenu validé maîtrisé : ${cov.masteredValid} / ${cov.valid}.</div>
    ${parts.map(x => `<div class="row" style="gap:10px;margin-top:10px">${partChip(x.p)}<div class="bar grow"><i style="width:${x.cov.pSeen * 100}%;background:var(--soft);border:1px solid var(--line)"></i><i style="width:${x.cov.pMastered * 100}%;background:var(--ok)"></i></div><span class="s">${x.cov.mastered} / ${x.cov.n}</span></div>`).join('')}</div>
  <div class="card"><div class="row between"><div class="h3">28 derniers jours</div>${help('regularite')}</div>
    <div class="row" style="gap:3px;align-items:flex-end;height:90px;margin-top:10px">${series.map(d => `<div title="${d.k} : ${Math.round(d.min)} min, ${d.n} réponses" style="flex:1;height:${Math.max(3, d.min / maxMin * 100)}%;border-radius:4px 4px 0 0;background:${d.min >= E.S.settings.dailyMinutes ? 'var(--brass)' : d.n ? 'var(--ink2)' : 'var(--soft)'}"></div>`).join('')}</div>
    <div class="row between s" style="margin-top:4px"><span>il y a 4 semaines</span><span>aujourd'hui</span></div>
    <div class="grid3" style="margin-top:10px"><div class="mini center"><div class="big">${st.n} j</div><div class="s">série</div></div><div class="mini center"><div class="big">${fr(E.totalHours())} h</div><div class="s">au total</div></div><div class="mini center"><div class="big">${series.filter(d => d.min >= E.S.settings.dailyMinutes).length}</div><div class="s">objectifs atteints</div></div></div></div>
  </div>
  <div class="grid-desk3">
  <div class="card"><div class="row between"><div class="h3">Justesse (30 j)</div>${help('certitude')}</div>
    <div class="row" style="gap:18px;margin-top:8px"><div><div class="big">${sr.rate == null ? '—' : pct(sr.rate)}</div><div class="s">réponses justes (${sr.n})</div></div><div><div class="big">${sr.sureRight == null ? '—' : pct(sr.sureRight)}</div><div class="s">« sûr » et juste (${sr.nSure})</div></div></div></div>
  <div class="card"><div class="row between"><div class="h3">Équilibre (7 j)</div>${help('equilibre')}</div>
    <div class="bar" style="height:14px;margin:12px 0 6px;display:flex"><i style="position:static;border-radius:0;width:${bal.EC * 100}%;background:var(--ec)"></i><i style="position:static;border-radius:0;width:${bal.CAC * 100}%;background:var(--cac)"></i></div>
    <div class="row between s"><span>EC ${bal.total ? pct(bal.EC) : '—'}</span><span>CAC ${bal.total ? pct(bal.CAC) : '—'}</span></div></div>
  <div class="card"><div class="row between"><div class="h3">Examens blancs</div>${help('note')}</div>
    ${exams.length ? `<div class="row" style="gap:6px;align-items:flex-end;height:80px;margin-top:10px">${exams.map(x => `<button data-go="examen-res/${x.id}" title="${esc(x.label)}" style="flex:1;height:${Math.max(4, x.note / 20 * 100)}%;border-radius:6px 6px 0 0;background:${x.kind === 'calculee' ? 'var(--blue)' : 'var(--warn)'}"></button>`).join('')}</div>
      <div class="s" style="margin-top:6px">Dernier : ${fr(exams[exams.length - 1].note, 2)} / 20 · objectif ${E.S.settings.goal} / 20. Bleu = calculée, orange = auto-évaluée.</div>` : '<div class="s" style="margin-top:6px">Aucun examen blanc pour l\'instant.</div>'}</div>
  </div>
  <div class="row wrap" style="gap:8px"><button class="btn small sec" style="width:auto" data-go="carte">Carte de maîtrise</button><button class="btn small sec" style="width:auto" data-go="stats">Statistiques détaillées</button><button class="btn small sec" style="width:auto" data-go="carriere">Carrière et défis</button></div>`;
  return { html, mount: mountHelp };
}

// ------------------------------------------------------------------ Carte de maîtrise
export async function carte(p) {
  const part = p.part || 'tout';
  const chs = [...C.chapters.values()].sort((a, b) => (a.theme_id || '').localeCompare(b.theme_id || '') || (a.ordre ?? 99) - (b.ordre ?? 99));
  const tiles = chs.map(ch => {
    const its = E.trainable({ chapter: ch.id }).filter(i => part === 'tout' || i.partie === part);
    if (!its.length) return '';
    const cov = E.coverage(its);
    const r = cov.n ? cov.mastered / cov.n : 0; const seen = cov.n ? cov.seen / cov.n : 0;
    const bg = !cov.seen ? 'var(--soft)' : r >= 0.8 ? 'var(--ok)' : r >= 0.4 ? 'var(--blue)' : seen >= 0.5 ? 'var(--warn)' : 'var(--bad)';
    return `<button class="tile" data-go="chapitre/${encodeURIComponent(ch.id)}" style="background:${bg};color:${cov.seen ? '#fff' : 'var(--ink2)'};min-height:74px"><div>${esc(ch.titre)}</div><div style="margin-top:4px;font-size:12px">${cov.mastered}/${cov.n}</div></button>`;
  }).join('');
  const html = `<div class="topbar"><button class="x" data-go="progres" aria-label="Retour">‹</button><div class="h3">Carte de maîtrise</div>${help('maitrise')}</div>
  <div class="seg" style="margin-bottom:12px">${[['tout', 'Tout'], ['EC', 'EC'], ['CAC', 'CAC']].map(([k, l]) => `<button data-part="${k}" class="${k === part ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px">${tiles || '<div class="empty">Aucun contenu.</div>'}</div>
  <div class="row wrap s" style="gap:12px;margin-top:12px"><span>■ <span style="color:var(--ok)">80 % maîtrisé ou plus</span></span><span style="color:var(--blue)">■ 40 à 80 %</span><span style="color:var(--warn)">■ parcouru, peu maîtrisé</span><span style="color:var(--bad)">■ peu parcouru</span><span>□ jamais ouvert</span></div>
  <div class="s" style="margin-top:6px">Chiffre : questions maîtrisées / questions disponibles dans la rubrique.</div>`;
  return { html, mount: root => { mountHelp(root); root.querySelectorAll('[data-part]').forEach(b => b.onclick = () => import('../app.js').then(m => m.go('carte', { part: b.dataset.part }))); } };
}

// ------------------------------------------------------------------ Carrière
export async function carriere() {
  const x = E.xp(); const lv = E.levelFor(x); const bs = E.badges(); const ch = E.weeklyChallenge();
  const prog = lv.to ? (x - lv.from) / (lv.to - lv.from) : 1;
  const html = `<div class="h1 serif" style="margin:6px 0 12px">Carrière et défis</div>
  <div class="hero"><div class="row between"><div><div class="k">Niveau ${lv.index}</div><div class="h1 serif">${esc(lv.name)}</div></div><div style="text-align:right"><div style="font-size:24px;font-weight:800;color:var(--brass)">${fr(x, 0)} XP</div>${help('xp')}</div></div>
    <div class="bar" style="margin-top:12px;height:10px;background:rgba(255,255,255,.15)"><i style="width:${prog * 100}%;background:var(--brass)"></i></div>
    <div class="s" style="margin-top:6px">${lv.to ? `${fr(lv.to - x, 0)} XP avant ${esc(lv.nextName)}` : 'Niveau maximal atteint.'}</div></div>
  <div class="card"><div class="h3" style="margin-bottom:8px">Le parcours</div>${E.LEVELS.map(([t, n], i) => `<div class="step"><div class="sq" style="background:${x >= t ? 'var(--brass)' : 'var(--soft)'};color:${x >= t ? '#fff' : 'var(--mute)'}">${i + 1}</div><div class="grow"><b>${n}</b><div class="s">${t} XP</div></div>${x >= t ? '✓' : ''}</div>`).join('')}</div>
  <div class="card"><div class="row between"><div class="h3">Défi de la semaine</div><span class="chip brass">${ch.done ? 'réussi ✓' : `reste ${ch.daysLeft} j`}</span></div><div class="p" style="margin-top:4px">« ${ch.title} » : ${esc(ch.desc)}</div>
    <div class="bar" style="margin-top:8px;height:10px"><i style="width:${ch.n / ch.target * 100}%;background:var(--brass)"></i></div><div class="s" style="margin-top:4px">${ch.n} / ${ch.target}</div></div>
  <div class="card"><div class="h3" style="margin-bottom:8px">Distinctions</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px">
    ${bs.map(b => `<div class="mini badge ${b.ok ? 'ok' : ''}"><div style="font-size:24px">${b.icon}</div><b>${esc(b.name)}</b><div class="s">${esc(b.desc)}</div>${b.ok ? '<div class="s" style="color:var(--ok);font-weight:700">obtenue</div>' : ''}</div>`).join('')}</div></div>`;
  return { html, mount: mountHelp };
}

// ------------------------------------------------------------------ Statistiques détaillées
export async function stats() {
  const rows = [...C.chapters.values()].map(ch => {
    const its = [...C.items.values()].filter(i => i.chapitre_id === ch.id);
    const train = its.filter(i => playable(i) && !E.isSealed(i)); const cov = E.coverage(train);
    const L = E.S.log.filter(l => C.items.get(l.item)?.chapitre_id === ch.id && l.correct !== null);
    const errs = [...E.S.errors.values()].filter(e => !e.resolved && C.items.get(e.id)?.chapitre_id === ch.id).length;
    return { ch, n: its.length, valid: its.filter(isValidated).length, train: train.length, cov, rate: L.length ? L.filter(l => l.correct).length / L.length : null, nL: L.length, errs, ann: ch.annales?.total ?? its.filter(i => i.session).length };
  }).filter(r => r.n || r.ann).sort((a, b) => (a.ch.theme_id || '').localeCompare(b.ch.theme_id || '') || (a.ch.ordre ?? 99) - (b.ch.ordre ?? 99));
  const byType = {}; for (const l of E.S.log) { const it = C.items.get(l.item); if (!it) continue; const k = l.mode === 'exam' ? 'examen' : l.mode; byType[k] = byType[k] || [0, 0]; byType[k][0]++; if (l.correct) byType[k][1]++; }
  const html = `<div class="topbar"><button class="x" data-go="progres" aria-label="Retour">‹</button><div class="h3">Statistiques détaillées</div>${help('frequence')}</div>
  <div class="card" style="overflow-x:auto"><table class="tbl"><thead><tr><th>Rubrique</th><th>Annales</th><th>Questions</th><th>Validées</th><th>Maîtrisées</th><th>Justesse</th><th>Erreurs</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td><a href="#/chapitre/${encodeURIComponent(r.ch.id)}">${esc(r.ch.titre)}</a> ${partChip(r.ch.partie)}</td><td>${r.ann}</td><td>${r.n}</td><td>${r.valid}</td><td>${r.cov.mastered} / ${r.train}</td><td>${r.rate == null ? '—' : pct(r.rate) + ` <span class="s">(${r.nL})</span>`}</td><td>${r.errs || ''}</td></tr>`).join('')}</tbody></table>
  <div class="s" style="margin-top:8px">Annales : questions posées 2018-2026 (fréquence passée). Validées : réponse vérifiée sur le texte officiel en vigueur. Justesse : toutes vos réponses dans la rubrique.</div></div>
  <div class="card"><div class="h3" style="margin-bottom:6px">Par type d'exercice</div>${Object.entries(byType).map(([k, v]) => `<div class="li"><span class="grow">${esc(k)}</span><span class="s">${v[0]} réponses · ${pct(v[1] / v[0])} justes</span></div>`).join('') || '<div class="s">Pas encore de réponses.</div>'}</div>
  <div class="card"><div class="h3" style="margin-bottom:6px">Historique des examens blancs</div>${E.S.exams.map(x => `<button class="li" style="width:100%;text-align:left" data-go="examen-res/${x.id}"><span class="grow">${esc(x.label)}<br><span class="s">${fmtDate(x.t)} · ${x.minutes_used} min</span></span><b>${fr(x.note, 2)} / 20</b><span class="chip ${x.kind === 'calculee' ? 'blue' : 'warn'}">${x.kind === 'calculee' ? 'calculée' : 'auto-évaluée'}</span></button>`).join('') || '<div class="s">Aucun.</div>'}</div>`;
  return { html, mount: mountHelp };
}
