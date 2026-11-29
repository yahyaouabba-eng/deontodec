import * as E from '../engine.js';
import { C } from '../content.js';
import { esc, ring, pct, fr, icon, partChip } from '../ui.js';
import { go, rerender } from '../app.js';

export async function home() {
  const st = E.S.settings;
  const dte = E.daysToExam();
  const today = E.todayMinutes();
  const streak = E.streak();
  const due = E.dueCounts();
  const x = E.xp(); const lv = E.levelFor(x);
  const errs = [...E.S.errors.values()].filter(e => !e.resolved);
  const dangerous = errs.filter(e => e.dangerous).length;
  const all = E.trainable(); const cov = E.coverage(all);
  const bal = E.weekBalance();
  const weak = E.weakChapters(3);
  const plan = E.buildSession(st.dailyMinutes);
  const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const now = new Date(); const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const wk = days.map((d, i) => { const t = new Date(monday.getTime() + i * 864e5); const k = E.dayKey(t.getTime()); const isToday = k === E.dayKey(Date.now()); return `<span class="${streak.days.has(k) ? 'y' : isToday ? 't' : ''}">${d}</span>`; }).join('');
  const nothing = C.items.size === 0;
  const lastExam = E.S.exams[0];
  const ch = E.weeklyChallenge();
  const date = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const durBtns = [5, 10, 15, 20, 30, 45].map(m => `<button data-dur="${m}" class="${m === st.dailyMinutes ? 'on' : ''}">${m}</button>`).join('') + '<button data-dur="custom" aria-label="Durée personnalisée">…</button>';

  const html = `
  <div class="topbar"><div><div class="k">${esc(date)}${dte >= 0 ? ` · J-${dte}` : ''}</div><div class="h1 serif">Bonjour${E.S.settings.name ? ' ' + esc(E.S.settings.name) : ''}</div></div>
    <button class="pill" data-go="carriere"><span style="color:var(--brass)">●</span> ${fr(x, 0)} XP · ${esc(lv.name)}</button></div>
  ${nothing ? `<div class="notice"><b>Aucun contenu chargé.</b> Importez votre paquet d'annales dans <a href="#/base">Base pédagogique</a>, ou attendez le paquet vérifié.</div>` : ''}
  <div class="grid-desk">
  <div class="hero">
    <div class="row" style="gap:16px;align-items:flex-start">
      <svg viewBox="0 0 120 120" style="width:108px;height:108px;flex:none" role="img" aria-label="Objectif du jour">
        ${ring(52, 11, today / st.dailyMinutes, 'var(--brass)')}${ring(38, 11, due.today ? Math.min(1, E.S.log.filter(l => E.dayKey(l.t) === E.dayKey(Date.now()) && l.mode !== 'exam').length / Math.max(1, due.today + 5)) : 1, '#4DC2AE')}${ring(24, 11, bal.CAC * 2 > 1 ? 1 : bal.CAC * 2, '#E27C9F')}
        <text x="60" y="58" text-anchor="middle" font-size="17" font-weight="800" fill="#fff">${Math.min(99, Math.round(today))}/${st.dailyMinutes}</text><text x="60" y="73" text-anchor="middle" font-size="9" fill="#AEB6C2">min</text></svg>
      <div class="grow"><div class="k">Objectif du jour</div>
        <div style="font-size:13px;line-height:1.75;margin-top:4px;color:#E6E1D6">
          <span style="color:var(--brass)">●</span> ${Math.round(today)} / ${st.dailyMinutes} min<br>
          <span style="color:#4DC2AE">●</span> ${due.today} révision${due.today > 1 ? 's' : ''} due${due.today > 1 ? 's' : ''}<br>
          <span style="color:#E27C9F">●</span> CAC ${pct(bal.CAC)} du temps (7 j)</div></div>
      <div style="text-align:right"><div style="font-size:22px;font-weight:800;color:var(--brass);line-height:1">${streak.n} j</div><div class="s">série</div></div>
    </div>
    <div class="row between" style="margin:12px 0 10px"><div class="wk">${wk}</div>${dte >= 0 ? `<div class="s">Épreuve : ${new Date(st.examDate).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long' })}</div>` : ''}</div>
    <div class="k" style="margin-bottom:7px">J'ai combien de temps ?</div>
    <div class="dur" style="margin-bottom:12px">${durBtns}</div>
    <button class="btn brass" id="start" style="font-size:17px" ${plan.steps.length ? '' : 'disabled'}>▶ C'est parti · ${st.dailyMinutes} min</button>
    <div class="s center" style="margin-top:8px">${plan.steps.length ? `${plan.counts.revision} révision(s) · ${plan.counts.erreur} erreur(s) à rattraper · ${plan.counts.nouveau} nouveauté(s)` : 'Rien à proposer : importez du contenu ou changez les filtres.'}</div>
  </div>
  <div>
    <div class="row between" style="margin:4px 2px 8px"><div class="h3">Jeux rapides</div><span class="s">2 min</span></div>
    <div class="hs" style="margin-bottom:12px">
      <button class="game" data-go="flux" style="background:linear-gradient(160deg,var(--ink),#2a3550);color:#fff"><div style="font-size:22px">↕</div><div class="h3" style="color:#fff">Défilement express</div><div class="s" style="color:#cfd5df">Glissez, répondez, enchaînez</div><div class="s" style="color:var(--brass);font-weight:700;margin-top:4px">Lancer ›</div></button>
      <button class="game" data-go="jeu" data-params='{"type":"eccac"}' style="background:linear-gradient(135deg,var(--ec2),var(--cac2))"><div style="font-size:22px">⚖</div><div class="h3">EC ou CAC ?</div><div class="s">Classez chaque règle</div><div class="s" style="color:var(--ink);font-weight:700;margin-top:4px">Jouer ›</div></button>
      <button class="game" data-go="jeu" data-params='{"type":"chrono"}' style="background:var(--blue2)"><div style="font-size:22px">⏱</div><div class="h3">Chrono 10</div><div class="s">10 QCM en 3 minutes</div><div class="s" style="color:var(--ink);font-weight:700;margin-top:4px">Jouer ›</div></button>
      <button class="game" data-go="seance" data-params='{"mode":"erreurs"}' style="background:var(--bad2)"><div style="font-size:22px">🎯</div><div class="h3">Mission rattrapage</div><div class="s">${errs.length} erreur(s) active(s)</div><div class="s" style="color:var(--ink);font-weight:700;margin-top:4px">Lancer ›</div></button>
    </div>
    ${dangerous ? `<div class="card row tap" data-go="erreurs" style="background:var(--bad2);border:none"><div class="sq" style="background:var(--bad);color:#fff">${dangerous}</div><div class="grow"><b>Erreur${dangerous > 1 ? 's' : ''} dangereuse${dangerous > 1 ? 's' : ''}</b><div class="s">Fausse${dangerous > 1 ? 's' : ''} alors que vous étiez sûr : priorité absolue.</div></div></div>` : ''}
    <div class="card"><div class="row between"><div class="h3">Défi de la semaine</div><span class="chip brass">${ch.done ? 'réussi ✓' : `reste ${ch.daysLeft} j`}</span></div>
      <div class="p" style="margin-top:4px">« ${ch.title} » : ${esc(ch.desc)}</div>
      <div class="bar" style="margin-top:8px;height:10px"><i style="width:${ch.n / ch.target * 100}%;background:var(--brass)"></i></div><div class="s" style="margin-top:4px">${ch.n} / ${ch.target}</div></div>
  </div></div>
  <div class="grid-desk3">
    <div class="card"><div class="row between"><div class="h3">Maîtrise</div><button class="help" data-help="maitrise">comment ?</button></div>
      <div class="row" style="gap:16px;margin-top:6px"><div><div class="big" style="color:var(--ok)">${cov.mastered}</div><div class="s">maîtrisées</div></div><div><div class="big">${cov.seen}</div><div class="s">parcourues</div></div><div><div class="big" style="color:var(--mute)">${cov.n}</div><div class="s">disponibles</div></div></div>
      <div class="bar" style="margin-top:10px"><i style="width:${cov.pSeen * 100}%;background:var(--soft);border:1px solid var(--line)"></i><i style="width:${cov.pMastered * 100}%;background:var(--ok)"></i></div>
      <div class="s" style="margin-top:6px">Parcouru ≠ maîtrisé. Contenu validé maîtrisé : ${cov.masteredValid} / ${cov.valid}.</div></div>
    <div class="card"><div class="h3" style="margin-bottom:6px">Points faibles</div>
      ${weak.length ? weak.map(w => `<button class="li" style="width:100%;text-align:left" data-go="chapitre/${encodeURIComponent(w.ch.id)}">${partChip(w.ch.partie)}<span class="grow" style="font-size:13.5px;font-weight:600">${esc(w.ch.titre)}</span><span class="s">${pct(w.rate)}</span></button>`).join('') : '<div class="s">Apparaissent après quelques séances (3 réponses par chapitre au moins).</div>'}</div>
    <div class="card"><div class="h3" style="margin-bottom:6px">À venir</div>
      <div class="p">Aujourd'hui : <b>${due.today}</b> révision(s) · demain : ${due.tomorrow} · 7 jours : ${due.week}<br>
      Temps total : ${fr(E.totalHours())} h${lastExam ? `<br>Dernier examen blanc : <b>${fr(lastExam.note, 2)} / 20</b> (${lastExam.kind === 'calculee' ? 'note calculée' : 'auto-évaluée'})` : ''}<br>
      Objectif personnel : <b>${st.goal} / 20</b></div></div>
  </div>`;

  const mount = root => {
    root.querySelectorAll('[data-dur]').forEach(b => b.addEventListener('click', async () => {
      let m = b.dataset.dur;
      if (m === 'custom') { m = prompt('Durée de la séance (minutes) :', '25'); if (!m) return; }
      m = Math.max(2, Math.min(120, parseInt(m, 10) || 10));
      await E.saveSettings({ dailyMinutes: m }); rerender();
    }));
    root.querySelector('#start')?.addEventListener('click', () => go('jouer', { min: E.S.settings.dailyMinutes }));
    root.querySelectorAll('[data-help]').forEach(b => b.addEventListener('click', () => import('./progress.js').then(m => m.explain(b.dataset.help))));
  };
  return { html, mount };
}
