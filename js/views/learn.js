// Apprendre : parcours du programme officiel, chapitres, fiches notions, questions, annales, carnet d'erreurs.
import * as E from '../engine.js';
import { C, playable, isValidated, STATUS_LABEL, sessionsSorted } from '../content.js';
import { esc, pct, partChip, fmtDate } from '../ui.js';
import { headChips, sourceBox, correctionBlocks, statusChip } from './item.js';
import { startPlayer, flagItem } from './play.js';
import { go, rerender } from '../app.js';

const LV_COLOR = { non_vue: 'var(--line)', fragile: 'var(--bad)', en_cours: 'var(--warn)', acquise: 'var(--blue)', maitrisee: 'var(--ok)' };
const TYPE_LABEL = { qcm: 'QCM', qcm_multi: 'QCM multiple', vf: 'Vrai / faux', qrc: 'QRC', carte: 'Carte' };
const short = (t, n = 110) => { t = String(t || ''); return t.length > n ? t.slice(0, n) + '…' : t; };

function chapterStats(ch) {
  const all = [...C.items.values()].filter(i => i.chapitre_id === ch.id);
  const train = all.filter(i => playable(i) && !E.isSealed(i));
  const cov = E.coverage(train);
  const notions = [...C.notions.values()].filter(n => n.chapitre_id === ch.id);
  return { all, train, cov, notions };
}

function themesList() {
  const themes = new Map();
  for (const ch of C.chapters.values()) {
    const k = ch.theme_id || (ch.partie === 'CAC' ? 'CAC' : ch.partie === 'EC' ? 'EC' : 'Autres');
    if (!themes.has(k)) themes.set(k, { id: k, titre: ch.theme || k, chapters: [] });
    themes.get(k).chapters.push(ch);
  }
  for (const t of themes.values()) t.chapters.sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99) || a.titre.localeCompare(b.titre, 'fr'));
  return [...themes.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// ------------------------------------------------------------------ Parcours
export async function parcours(p) {
  const part = p.part || 'tout';
  const themes = themesList();
  const keep = ch => part === 'tout' || ch.partie === part || ch.partie === 'commun' || ch.partie === 'Commun';
  let firstOpen = null;
  const html = `<div class="h1 serif" style="margin:6px 0 4px">Parcours</div>
  <div class="p" style="margin-bottom:12px">Le programme officiel de l'épreuve 1 (arrêté du 13 février 2019), rubrique par rubrique. La couleur indique votre maîtrise ; le nombre entre parenthèses, les questions posées aux annales 2018-2026 (fréquence passée, pas une probabilité).</div>
  <div class="seg" style="margin-bottom:14px">${[['tout', 'Tout'], ['EC', 'Expertise comptable'], ['CAC', 'Commissariat']].map(([k, l]) => `<button data-part="${k}" class="${k === part ? 'on' : ''}">${l}</button>`).join('')}</div>
  ${themes.map(t => {
    const chs = t.chapters.filter(keep); if (!chs.length) return '';
    return `<div class="card"><div class="k">${esc(t.id.replace(/^P-/, 'Thème '))}</div><div class="h2 serif" style="margin:2px 0 6px">${esc(t.titre)}</div>
    <div class="trail">${chs.map(ch => {
      const s = chapterStats(ch); const n = s.train.length;
      const ratio = n ? s.cov.mastered / n : 0; const seenR = n ? s.cov.seen / n : 0;
      const cur = !firstOpen && n && ratio < 1 ? (firstOpen = ch.id) : null;
      const color = !n ? 'var(--soft)' : ratio >= 0.8 ? 'var(--ok)' : seenR > 0 ? 'var(--brass)' : ch.partie === 'CAC' ? 'var(--cac)' : ch.partie === 'EC' ? 'var(--ec)' : 'var(--ink2)';
      return `<button class="station" style="width:100%" data-go="chapitre/${encodeURIComponent(ch.id)}">
        <div class="node ${cur ? 'cur' : ''}" style="background:${color};color:${n ? '#fff' : 'var(--mute)'}">${n ? pct(ratio).replace(' ', '') : '—'}</div>
        <div class="grow"><div style="font-weight:700;font-size:14px;line-height:1.3">${esc(ch.titre)}</div>
          <div class="s">${partChip(ch.partie)} ${n} question${n > 1 ? 's' : ''}${s.notions.length ? ` · ${s.notions.length} fiche${s.notions.length > 1 ? 's' : ''}` : ''}${ch.annales ? ` · (${ch.annales.total} aux annales)` : ''}</div></div></button>`;
    }).join('')}</div></div>`;
  }).join('') || '<div class="empty">Aucun chapitre : importez un paquet de contenu dans Base pédagogique.</div>'}`;
  return { html, mount: root => root.querySelectorAll('[data-part]').forEach(b => b.onclick = () => go('parcours', { part: b.dataset.part })) };
}

// ------------------------------------------------------------------ Chapitre
export async function chapitre(p) {
  const ch = C.chapters.get(p.id);
  if (!ch) return { html: '<div class="empty">Chapitre introuvable. <a href="#/parcours">Parcours</a></div>' };
  const s = chapterStats(ch);
  const filt = p.f || 'tout';
  const list = s.all.filter(it => filt === 'tout' || (filt === 'valide' ? isValidated(it) : filt === 'fragile' ? ['fragile', 'non_vue'].includes(E.level(it)) : it.origine === filt))
    .sort((a, b) => (a.notion_id || 'zz').localeCompare(b.notion_id || 'zz') || (a.session?.id || '').localeCompare(b.session?.id || ''));
  const html = `<div class="topbar"><button class="x" data-go="parcours" aria-label="Retour">‹</button><div class="h3">${esc(ch.theme || 'Chapitre')}</div><span></span></div>
  <div class="row wrap" style="gap:6px;margin-bottom:6px">${partChip(ch.partie)}<span class="chip">${esc(ch.id)}</span>${ch.annales ? `<span class="chip">${ch.annales.total} question(s) aux annales 2018-2026</span>` : ''}</div>
  <div class="h1 serif" style="margin-bottom:10px">${esc(ch.titre)}</div>
  <div class="card"><div class="row" style="gap:18px"><div><div class="big" style="color:var(--ok)">${s.cov.mastered}</div><div class="s">maîtrisées</div></div><div><div class="big">${s.cov.seen}</div><div class="s">parcourues</div></div><div><div class="big" style="color:var(--mute)">${s.train.length}</div><div class="s">à travailler</div></div></div>
    <div class="bar" style="margin-top:10px"><i style="width:${s.train.length ? s.cov.seen / s.train.length * 100 : 0}%;background:var(--soft);border:1px solid var(--line)"></i><i style="width:${s.train.length ? s.cov.mastered / s.train.length * 100 : 0}%;background:var(--ok)"></i></div>
    <div class="row" style="gap:8px;margin-top:12px"><button class="btn small" data-go="seance" data-params='${JSON.stringify({ chapter: ch.id, min: 10 })}' ${s.train.length ? '' : 'disabled'}>▶ Réviser ce chapitre</button></div>
    ${!s.train.length ? '<div class="s" style="margin-top:8px">Aucune question jouable pour l\'instant dans cette rubrique (pas de texte vérifié, ou questions réservées aux examens blancs).</div>' : ''}</div>
  ${s.notions.length ? `<div class="card"><div class="h3" style="margin-bottom:4px">Fiches de cours</div>${s.notions.map(n => `<button class="li" style="width:100%;text-align:left" data-go="notion/${encodeURIComponent(n.id)}">${partChip(n.partie)}<span class="grow" style="font-weight:600;font-size:14px">${esc(n.titre)}</span>${statusChip(n)}</button>`).join('')}</div>` : ''}
  <div class="card"><div class="row between" style="margin-bottom:6px"><div class="h3">Questions (${s.all.length})</div></div>
    <div class="row wrap" style="gap:6px;margin-bottom:6px">${[['tout', 'Toutes'], ['annale', 'Annales'], ['nouvelle', 'Nouvelles'], ['valide', 'Validées'], ['fragile', 'Fragiles ou non vues']].map(([k, l]) => `<button class="chip ${k === filt ? 'ink' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    ${list.map(qRow).join('') || '<div class="s">Aucune question avec ce filtre.</div>'}</div>`;
  return { html, mount: root => root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('chapitre/' + encodeURIComponent(ch.id), { f: b.dataset.f })) };
}

function qRow(it) {
  const l = E.level(it); const sealed = E.isSealed(it);
  return `<button class="li" style="width:100%;text-align:left" data-go="question/${encodeURIComponent(it.id)}">
    <span style="width:10px;height:10px;border-radius:50%;flex:none;background:${LV_COLOR[l]}" title="${E.LEVEL_LABEL[l]}"></span>
    <span class="grow"><span style="font-size:13.5px">${esc(short(it.enonce))}</span><br>
    <span class="s">${it.session ? esc(it.session.label) + ' Q' + it.session.n : 'Nouvelle'} · ${TYPE_LABEL[it.type] || it.type} · ${E.LEVEL_LABEL[l]}${sealed ? ' · scellée (examen blanc)' : ''}</span></span>${statusChip(it)}</button>`;
}

// ------------------------------------------------------------------ Fiche notion
export async function notion(p) {
  const n = C.notions.get(p.id);
  if (!n) return { html: '<div class="empty">Fiche introuvable.</div>' };
  const ch = C.chapters.get(n.chapitre_id);
  const qs = [...C.items.values()].filter(i => i.notion_id === n.id);
  const regles = (n.regles || []).map(id => C.regles.get(id)).filter(Boolean);
  const html = `<div class="topbar"><button class="x" data-go="${ch ? 'chapitre/' + encodeURIComponent(ch.id) : 'parcours'}" aria-label="Retour">‹</button><div class="h3">Fiche</div><span></span></div>
  <div class="row wrap" style="gap:6px;margin-bottom:6px">${partChip(n.partie)}${ch ? `<span class="chip">${esc(ch.titre)}</span>` : ''}${statusChip(n)}</div>
  <div class="h1 serif" style="margin-bottom:12px">${esc(n.titre)}</div>
  ${n.statut && !isValidated(n) ? '<div class="notice">Cette fiche n\'est pas encore validée sur le texte officiel : elle n\'entre pas dans le parcours validé.</div>' : ''}
  <div class="card" style="border-left:5px solid var(--brass)"><div class="k">L'essentiel</div><div style="font-size:15.5px;line-height:1.55;margin-top:6px">${esc(n.essentiel)}</div></div>
  ${n.regle ? `<div class="card"><div class="k">Règle et références</div><div class="p" style="margin-top:6px">${esc(n.regle)}</div></div>` : ''}
  ${n.exceptions?.length ? `<div class="card"><div class="k">Exceptions</div><ul class="p" style="margin:6px 0 0 18px">${n.exceptions.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
  ${n.pieges?.length ? `<div class="card" style="background:var(--bad2);border:none"><div class="k" style="color:var(--bad)">Pièges fréquents</div><ul class="p" style="margin:6px 0 0 18px">${n.pieges.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
  ${n.exemple ? `<div class="card" style="background:var(--blue2);border:none"><div class="k" style="color:var(--blue)">Exemple</div><div class="p" style="margin-top:6px">${esc(n.exemple)}</div></div>` : ''}
  ${n.approfondissement ? `<details class="card"><summary>Pour aller plus loin</summary><div class="p" style="margin-top:8px">${esc(n.approfondissement)}</div></details>` : ''}
  ${regles.length ? `<div class="src"><b>Textes lus :</b>${regles.map(r => `<br>§ ${esc(r.ref_actuelle || r.id)}${r.ref_ancienne ? ` <span class="s">(anc. ${esc(r.ref_ancienne)})</span>` : ''}${r.source_url ? ` · <a href="${esc(r.source_url)}" target="_blank" rel="noopener">source</a>` : ''}${r.date_lecture ? ` · lu le ${esc(r.date_lecture)}` : ''} · ${esc(STATUS_LABEL[r.statut] || r.statut || '')}`).join('')}</div>` : ''}
  <div class="card"><div class="h3" style="margin-bottom:4px">Questions liées (${qs.length})</div>${qs.map(qRow).join('') || '<div class="s">Aucune.</div>'}</div>`;
  const dock = qs.some(playable) ? `<button class="btn" data-go="seance" data-params='${JSON.stringify({ notion: n.id, min: 5 })}'>▶ S'entraîner sur cette fiche</button>` : '';
  return { html, dock };
}

// ------------------------------------------------------------------ Question (détail)
export async function question(p) {
  const it = C.items.get(p.id);
  if (!it) return { html: '<div class="empty">Question introuvable.</div>' };
  const sealed = E.isSealed(it);
  const reveal = !sealed || p.reveal === '1';
  const card = E.S.cards.get(it.id); const lv = E.level(it);
  const hist = E.S.log.filter(l => l.item === it.id).slice(-8).reverse();
  const err = E.S.errors.get(it.id);
  const back = it.session ? `session/${encodeURIComponent(it.session.id)}` : it.notion_id ? `notion/${encodeURIComponent(it.notion_id)}` : 'parcours';
  const html = `<div class="topbar"><button class="x" data-go="${back}" aria-label="Retour">‹</button><div class="h3">${it.session ? esc(it.session.label) : 'Question'}</div><button class="x" id="flag" aria-label="Signaler une erreur" title="Signaler une erreur">⚑</button></div>
  ${headChips(it)}
  <div class="serif q">${esc(it.enonce)}</div>
  ${!reveal ? `<div class="notice"><b>Sujet scellé.</b> Cette question est réservée à l'examen blanc « ${esc(it.session.label)} ». La voir maintenant gâcherait l'examen. <button class="btn small sec" id="reveal" style="margin-top:8px">Afficher quand même</button></div>`
    : `${(it.options || []).map(o => `<div class="opt ${o.correct === true ? 'good' : o.correct === false ? 'dim' : ''}"><b>${esc(o.lettre)}</b><span>${esc(o.texte)}</span></div>`).join('')}
  ${it.statut === 'sans_corrige' ? '<div class="notice">Aucun corrigé disponible pour ce sujet : la question est consultable mais n\'est pas proposée à l\'entraînement.</div>' : ''}
  ${correctionBlocks(it)}${sourceBox(it)}`}
  <div class="card"><div class="row between"><div class="h3">Votre suivi</div><span class="chip" style="background:${LV_COLOR[lv]};color:${lv === 'non_vue' ? 'var(--ink2)' : '#fff'}">${E.LEVEL_LABEL[lv]}</span></div>
    <div class="p" style="margin-top:4px">${card?.fsrs ? `Prochaine révision : ${fmtDate(card.fsrs.due)} · stabilité ${Math.round(card.fsrs.stability)} j · ${card.sure_count || 0} réponse(s) « sûr » exacte(s)` : 'Jamais travaillée.'}
    ${err && !err.resolved ? `<br><b style="color:var(--bad)">Dans votre carnet d'erreurs</b> (${err.count} fois${err.dangerous ? ', dont « sûr » mais faux' : ''})` : ''}</div>
    ${hist.length ? `<div class="s" style="margin-top:6px">${hist.map(l => `${fmtDate(l.t)} : ${l.correct ? '✓' : '✕'}${l.certainty ? ' (' + l.certainty.replace('hesitant', 'hésitant').replace('sur', 'sûr') + ')' : ''}`).join(' · ')}</div>` : ''}
    ${card?.flags?.length ? `<div class="s" style="margin-top:6px">Signalé : ${card.flags.map(f => esc(f.why)).join(' ; ')}</div>` : ''}</div>`;
  const mode = (it.options || []).some(o => o.correct) ? 'qcm' : it.type === 'qrc' ? 'qrc' : 'carte';
  const dock = playable(it) ? `<button class="btn" id="train">▶ M'entraîner sur cette question</button>` : '';
  return {
    html, dock,
    mount: root => {
      root.querySelector('#flag').onclick = () => flagItem(it).then(rerender);
      root.querySelector('#reveal')?.addEventListener('click', () => go('question/' + encodeURIComponent(it.id), { reveal: 1 }));
    },
    mountDock: d => d.querySelector('#train')?.addEventListener('click', () => startPlayer({ steps: [{ item: it.id, mode, why: 'manuel' }] }, 'Question')),
  };
}

// ------------------------------------------------------------------ Annales
export async function annales(p) {
  const view = p.v || 'sessions';
  const sealed = E.sealedSet();
  const ss = sessionsSorted();
  let body = '';
  if (view === 'sessions') {
    body = ss.map(s => {
      const its = s.items.map(id => C.items.get(id)).filter(Boolean);
      const done = its.filter(i => E.S.cards.get(i.id)?.fsrs).length;
      const val = its.filter(isValidated).length;
      const exam = E.S.exams.find(x => x.session === s.id);
      return `<button class="card tap" style="width:100%;text-align:left" data-go="session/${encodeURIComponent(s.id)}"><div class="row between"><div class="h3">${esc(s.label)}</div>
        <div class="row" style="gap:6px">${sealed.has(s.id) ? '<span class="chip brass">scellé</span>' : ''}<span class="chip ${s.format === 'QCM' ? 'blue' : ''}">${s.format}</span></div></div>
        <div class="s" style="margin-top:4px">${its.length} questions · ${s.corrige === false ? 'sans corrigé' : `${val} validée(s) sur texte officiel`} · ${done} travaillée(s)${exam ? ` · examen blanc : ${String(exam.note).replace('.', ',')} / 20` : ''}</div>
        <div class="bar" style="margin-top:8px;height:6px"><i style="width:${its.length ? done / its.length * 100 : 0}%;background:var(--brass)"></i></div></button>`;
    }).join('');
  } else {
    const m = E.annalesMatrix();
    const rows = [...m.rows.entries()].map(([k, v]) => ({ ch: C.chapters.get(k), v, tot: [...v.values()].reduce((a, b) => a + b, 0) })).filter(r => r.ch).sort((a, b) => b.tot - a.tot);
    body = `<div class="card" style="overflow-x:auto"><div class="p" style="margin-bottom:8px">Nombre de questions posées par rubrique et par session. C'est une fréquence passée : elle ne prédit pas le sujet de mai 2027.</div>
      <table class="tbl"><thead><tr><th>Rubrique</th><th>Total</th>${m.sessions.map(s => `<th title="${esc(s.label)}">${s.mois}${String(s.annee).slice(2)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => `<tr><td><a href="#/chapitre/${encodeURIComponent(r.ch.id)}">${esc(r.ch.titre)}</a></td><td><b>${r.tot}</b></td>${m.sessions.map(s => { const n = r.v.get(s.id) || 0; return `<td style="text-align:center;${n ? `background:rgba(184,145,58,${Math.min(0.85, 0.15 + n * 0.17)})` : ''}">${n || ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
      <div class="s" style="margin-top:8px">Classement des questions par rubrique : automatique (mots-clés), à relire. M = mai, N = novembre.</div></div>`;
  }
  const html = `<div class="h1 serif" style="margin:6px 0 4px">Annales</div>
  <div class="p" style="margin-bottom:12px">Sujets officiels 2018-2026. Les corrigés viennent d'une source non officielle (reviser-dec), vérifiés au fur et à mesure sur les textes : la correction historique reste affichée, la correction actualisée est présentée à part.</div>
  <div class="seg" style="margin-bottom:12px">${[['sessions', 'Par session'], ['themes', 'Par thème']].map(([k, l]) => `<button data-v="${k}" class="${k === view ? 'on' : ''}">${l}</button>`).join('')}</div>
  ${ss.length ? body : '<div class="card"><div class="h3">Aucune annale chargée</div><div class="p" style="margin-top:4px">Les annales et leurs corrigés forment le paquet personnel (non diffusable). Importez-le dans <a href="#/base">Base pédagogique</a>.</div></div>'}`;
  return { html, mount: root => root.querySelectorAll('[data-v]').forEach(b => b.onclick = () => go('annales', { v: b.dataset.v })) };
}

export async function sessionView(p) {
  const s = C.sessions.get(p.id);
  if (!s) return { html: '<div class="empty">Session introuvable.</div>' };
  const sealed = E.sealedSet().has(s.id);
  const its = s.items.map(id => C.items.get(id)).filter(Boolean);
  const trainableIts = its.filter(i => playable(i));
  const html = `<div class="topbar"><button class="x" data-go="annales" aria-label="Retour">‹</button><div class="h3">${esc(s.label)}</div><span class="chip">${s.format}</span></div>
  ${sealed ? '<div class="notice"><b>Sujet scellé</b> : réservé à un examen blanc, il n\'apparaît jamais dans vos révisions. Les corrections sont masquées. Vous pouvez le libérer dans Réglages.</div>' : ''}
  ${s.corrige === false ? '<div class="notice">Pas de corrigé disponible pour cette session : questions consultables, non notées.</div>' : ''}
  <div class="row" style="gap:8px;margin-bottom:12px">
    <button class="btn small" id="exam" ${its.every(playable) ? '' : 'disabled'}>⏱ Examen blanc (1 h)</button>
    ${sealed ? '' : `<button class="btn small sec" id="redo" ${trainableIts.length ? '' : 'disabled'}>↻ Refaire en entraînement</button>`}</div>
  <div class="card">${its.map(qRow).join('')}</div>`;
  return {
    html,
    mount: root => {
      root.querySelector('#exam').onclick = () => import('./play.js').then(m => m.startExamFromSession(s.id));
      root.querySelector('#redo')?.addEventListener('click', () => startPlayer({ steps: trainableIts.map(it => ({ item: it.id, mode: (it.options || []).some(o => o.correct) ? 'qcm' : 'qrc', why: 'annale' })) }, s.label));
    },
  };
}

// ------------------------------------------------------------------ Carnet d'erreurs
export async function erreurs(p) {
  const cause = p.cause || '';
  const show = p.show || 'actives';
  const all = [...E.S.errors.values()].filter(e => C.items.get(e.id));
  const list = all.filter(e => (show === 'actives' ? !e.resolved : e.resolved) && (!cause || e.cause === cause || (cause === 'none' && !e.cause)))
    .sort((a, b) => (b.dangerous ? 1 : 0) - (a.dangerous ? 1 : 0) || b.count - a.count || (b.last_t || 0) - (a.last_t || 0));
  const active = all.filter(e => !e.resolved);
  const byCause = {}; for (const e of active) byCause[e.cause || 'none'] = (byCause[e.cause || 'none'] || 0) + 1;
  const html = `<div class="h1 serif" style="margin:6px 0 4px">Carnet d'erreurs</div>
  <div class="p" style="margin-bottom:12px">Chaque erreur revient jusqu'à être corrigée durablement : deux réponses « sûr » exactes de suite, avec une mémoire jugée stable au moins 4 jours par l'algorithme de révision. Les erreurs « dangereuses » (vous étiez sûr) passent en premier.</div>
  <div class="grid3" style="margin-bottom:12px"><div class="mini center"><div class="big">${active.length}</div><div class="s">actives</div></div>
    <div class="mini center"><div class="big" style="color:var(--bad)">${active.filter(e => e.dangerous).length}</div><div class="s">dangereuses</div></div>
    <div class="mini center"><div class="big" style="color:var(--ok)">${all.length - active.length}</div><div class="s">corrigées</div></div></div>
  <div class="seg" style="margin-bottom:10px">${[['actives', 'À rattraper'], ['resolues', 'Corrigées']].map(([k, l]) => `<button data-show="${k}" class="${k === show ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="row wrap" style="gap:6px;margin-bottom:12px"><button class="chip ${!cause ? 'ink' : ''}" data-cause="">Toutes</button>${Object.entries(E.CAUSES).map(([k, l]) => `<button class="chip ${k === cause ? 'ink' : ''}" data-cause="${k}">${l}${byCause[k] ? ' · ' + byCause[k] : ''}</button>`).join('')}<button class="chip ${cause === 'none' ? 'ink' : ''}" data-cause="none">Cause non renseignée${byCause.none ? ' · ' + byCause.none : ''}</button></div>
  <div class="card">${list.map(e => { const it = C.items.get(e.id); return `<div class="li"><span class="sq" style="background:var(--${e.dangerous ? 'bad' : 'warn'}2);color:var(--${e.dangerous ? 'bad' : 'warn'})">${e.count}</span>
    <button class="grow" style="text-align:left" data-go="question/${encodeURIComponent(it.id)}"><span style="font-size:13.5px">${esc(short(it.enonce, 120))}</span><br><span class="s">${partChip(it.partie)} ${e.dangerous ? '<b style="color:var(--bad)">sûr mais faux</b> · ' : ''}dernière fois ${fmtDate(e.last_t || e.first_t)}</span></button>
    <select class="input" data-ec="${esc(e.id)}" style="width:auto;min-height:36px;font-size:12px;padding:4px 8px" aria-label="Cause"><option value="">Cause ?</option>${Object.entries(E.CAUSES).map(([k, l]) => `<option value="${k}" ${e.cause === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`; }).join('') || `<div class="empty">${show === 'actives' ? 'Aucune erreur active. Bravo, ou il est temps de lancer une séance.' : 'Pas encore d\'erreur corrigée.'}</div>`}</div>`;
  const dock = show === 'actives' && active.length ? `<button class="btn" data-go="seance" data-params='{"mode":"erreurs"}'>🎯 Mission rattrapage (${Math.min(15, active.length)})</button>` : '';
  return {
    html, dock,
    mount: root => {
      root.querySelectorAll('[data-cause]').forEach(b => b.onclick = () => go('erreurs', { show, cause: b.dataset.cause }));
      root.querySelectorAll('[data-show]').forEach(b => b.onclick = () => go('erreurs', { show: b.dataset.show }));
      root.querySelectorAll('[data-ec]').forEach(s => s.onchange = async () => { await E.setErrorCause(s.dataset.ec, s.value || null); });
    },
  };
}
