// Gérer : base pédagogique (paquets, statuts, signalements), compte et synchronisation, réglages, connexion.
import * as E from '../engine.js';
import * as db from '../db.js';
import * as sync from '../sync.js';
import * as content from '../content.js';
import { C, STATUS_LABEL, ORIGIN_LABEL, isValidated, playable } from '../content.js';
import { CONFIG } from '../config.js';
import { esc, toast, download, pickFile, relTime, fmtDate, modal } from '../ui.js';
import { go, rerender, refresh, startUser, applyTheme } from '../app.js';
import { statusChip } from './item.js';

const LICENCE = { partageable: ['Partageable', 'ok'], personnel: ['Personnel, ne pas diffuser', 'bad'] };

// ------------------------------------------------------------------ Base pédagogique
export async function base(p) {
  const st = p.st || ''; const q = (p.q || '').toLowerCase(); const page = +(p.page || 0);
  const items = [...C.items.values()];
  const counts = {}; for (const it of items) counts[it.statut || 'a_verifier'] = (counts[it.statut || 'a_verifier'] || 0) + 1;
  const filtered = items.filter(it => (!st || (it.statut || 'a_verifier') === st) && (!q || (it.enonce + ' ' + it.id).toLowerCase().includes(q)));
  const per = 40; const shown = filtered.slice(page * per, page * per + per);
  const flags = [...E.S.cards.values()].filter(c => c.flags?.length && C.items.get(c.id));
  const html = `<div class="h1 serif" style="margin:6px 0 4px">Base pédagogique</div>
  <div class="p" style="margin-bottom:12px">${items.length} questions, ${C.notions.size} fiches, ${C.regles.size} règles vérifiées, ${C.sessions.size} sessions d'annales. Seuls les statuts « Validé » et « Corrigé et validé » entrent dans le parcours validé.</div>
  <div class="card"><div class="row between" style="margin-bottom:6px"><div class="h3">Paquets de contenu</div><button class="btn small" style="width:auto" id="imp">Importer un paquet…</button></div>
    ${C.packs.map(pk => { const L = LICENCE[pk.licence] || [pk.licence || '?', '']; return `<div class="li"><div class="grow"><b>${esc(pk.titre || pk.id)}</b><div class="s">${esc(pk.id)} · version ${esc(pk.version || '?')} · ${pk.nb} questions · ${pk._origin === 'integre' ? 'intégré à l\'appli' : 'importé sur cet appareil'}</div></div>
      <span class="chip ${L[1]}">${esc(L[0])}</span>${pk._origin === 'importe' ? `<button class="chip" data-up="${esc(pk.id)}" ${sync.user() ? '' : 'disabled'} title="Copier dans mon espace privé">☁︎</button><button class="chip bad" data-rm="${esc(pk.id)}">Retirer</button>` : ''}</div>`; }).join('') || '<div class="s">Aucun paquet.</div>'}
    <div class="s" style="margin-top:8px">Le paquet personnel (annales et corrigés reviser-dec) n'est jamais publié avec l'appli : importez-le ici depuis votre fichier. ☁︎ le copie dans votre espace privé de synchronisation, pour le retrouver sur vos autres appareils.</div></div>
  ${flags.length ? `<div class="card"><div class="h3" style="margin-bottom:4px">Signalements (${flags.length})</div>${flags.map(c => `<button class="li" style="width:100%;text-align:left" data-go="question/${encodeURIComponent(c.id)}"><span class="grow"><b>${esc(c.id)}</b><br><span class="s">${c.flags.map(f => `${fmtDate(f.t)} : ${esc(f.why)}`).join(' · ')}</span></span></button>`).join('')}
    <button class="btn small sec" id="expflags" style="margin-top:8px;width:auto">Exporter les signalements</button></div>` : ''}
  <div class="card"><div class="h3" style="margin-bottom:8px">Questions</div>
    <div class="row wrap" style="gap:6px;margin-bottom:8px"><button class="chip ${!st ? 'ink' : ''}" data-st="">Toutes · ${items.length}</button>${Object.entries(counts).map(([k, n]) => `<button class="chip ${k === st ? 'ink' : ''}" data-st="${k}">${esc(STATUS_LABEL[k] || k)} · ${n}</button>`).join('')}</div>
    <input class="input" id="q" placeholder="Rechercher (énoncé ou identifiant)" value="${esc(p.q || '')}" style="margin-bottom:8px">
    <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Id</th><th>Question</th><th>Origine</th><th>Statut</th></tr></thead><tbody>
    ${shown.map(it => `<tr><td><a href="#/question/${encodeURIComponent(it.id)}">${esc(it.id)}</a></td><td>${esc(it.enonce.slice(0, 120))}${it.enonce.length > 120 ? '…' : ''}${playable(it) ? '' : ' <span class="s">(non jouable)</span>'}</td><td class="s">${esc(ORIGIN_LABEL[it.origine] || it.origine || '')}</td><td>${statusChip(it)}</td></tr>`).join('')}</tbody></table></div>
    <div class="row between" style="margin-top:8px"><button class="btn small sec" style="width:auto" data-page="${page - 1}" ${page ? '' : 'disabled'}>‹ Précédent</button><span class="s">${filtered.length ? page * per + 1 : 0}–${Math.min(filtered.length, page * per + per)} sur ${filtered.length}</span><button class="btn small sec" style="width:auto" data-page="${page + 1}" ${(page + 1) * per < filtered.length ? '' : 'disabled'}>Suivant ›</button></div></div>`;
  return {
    html,
    mount: root => {
      root.querySelector('#imp').onclick = async () => {
        const txt = await pickFile(); if (!txt) return;
        try { const pk = await content.importPackFile(txt); toast(`Paquet « ${pk.pack.titre || pk.pack.id} » importé : ${pk.items.length} questions.`); rerender(); }
        catch (e) { modal(`<div class="h3">Import impossible</div><p class="p" style="white-space:pre-wrap">${esc(e.message)}</p><button class="btn" data-close>Fermer</button>`); }
      };
      root.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { if (!confirm('Retirer ce paquet de cet appareil ? Votre progression est conservée.')) return; await content.removePack(b.dataset.rm); rerender(); });
      root.querySelectorAll('[data-up]').forEach(b => b.onclick = async () => {
        try { const row = await db.get('packs', b.dataset.up); await sync.uploadPack(row.data); toast('Paquet copié dans votre espace privé.'); } catch (e) { toast('Échec : ' + e.message, 4000); }
      });
      root.querySelectorAll('[data-st]').forEach(b => b.onclick = () => go('base', { st: b.dataset.st, q: p.q || '' }));
      root.querySelectorAll('[data-page]').forEach(b => b.onclick = () => go('base', { st, q: p.q || '', page: b.dataset.page }));
      const qi = root.querySelector('#q'); qi.onchange = () => go('base', { st, q: qi.value });
      root.querySelector('#expflags')?.addEventListener('click', () => download('signalements-dec-academy.json', JSON.stringify(flags.map(c => ({ id: c.id, signalements: c.flags })), null, 1)));
    },
  };
}

// ------------------------------------------------------------------ Compte et synchronisation
export async function compte() {
  const u = sync.user(); const cfg = sync.config(); const st = sync.status;
  let prof = null, invs = [], remote = [], err = null;
  if (u && navigator.onLine) {
    try { prof = await sync.profile(); if (prof?.role === 'admin') invs = await sync.invitations(); remote = await sync.listRemotePacks(); } catch (e) { err = e.message; }
  }
  const dirty = (await db.dirtyRows()).length;
  const localPacks = new Set((await db.all('packs')).map(r => r.id));
  const html = `<div class="h1 serif" style="margin:6px 0 12px">Compte et synchro</div>
  <div class="card"><div class="h3">${u ? esc(u.email) : 'Mode local, sans compte'}</div>
    <div class="p" style="margin-top:4px">${u ? `${prof ? (prof.role === 'admin' ? 'Administrateur' : 'Membre') : 'Compte'} · ${st.state === 'ok' ? 'synchronisé ' + relTime(st.last) : st.state === 'error' ? '<b style="color:var(--bad)">échec : ' + esc(st.error) + '</b>' : st.state === 'offline' ? 'hors ligne' : 'en attente'} · ${dirty} modification(s) à envoyer`
      : 'Vos données restent sur cet appareil. Pensez à exporter une sauvegarde de temps en temps.'}</div>
    ${err ? `<div class="s" style="color:var(--bad);margin-top:4px">${esc(err)}</div>` : ''}
    <div class="row wrap" style="gap:8px;margin-top:12px">${u ? '<button class="btn small" style="width:auto" id="syncnow">↻ Synchroniser maintenant</button><button class="btn small sec" style="width:auto" id="logout">Se déconnecter</button>'
      : cfg ? '<button class="btn small" style="width:auto" data-go="connexion">Se connecter</button>' : ''}</div></div>
  ${u && remote.length ? `<div class="card"><div class="h3" style="margin-bottom:4px">Paquets dans votre espace privé</div>${remote.map(r => `<div class="li"><span class="grow">${esc(r.id)}<br><span class="s">mis à jour ${relTime(r.updated_at)}</span></span><button class="btn small sec" style="width:auto" data-dl="${esc(r.id)}">${localPacks.has(r.id) ? 'Mettre à jour ici' : 'Installer ici'}</button></div>`).join('')}</div>` : ''}
  ${prof?.role === 'admin' ? `<div class="card"><div class="h3">Inviter un proche</div><div class="p" style="margin:4px 0 10px">Seules les adresses invitées peuvent créer un compte (${CONFIG.maxAccounts} comptes au plus, vous compris). Chacun a sa propre progression, invisible des autres. Le paquet personnel n'est pas partagé : chacun importe le sien.</div>
    <div class="row" style="gap:8px"><input class="input" id="invmail" type="email" placeholder="adresse e-mail" autocomplete="off"><button class="btn small" style="width:auto" id="inv">Inviter</button></div>
    ${invs.map(i => `<div class="li"><span class="grow">${esc(i.email)}</span><span class="chip ${i.accepted_at ? 'ok' : ''}">${i.accepted_at ? 'compte créé' : 'invitée'}</span></div>`).join('')}</div>` : ''}
  <div class="card"><div class="h3">Sauvegarde</div><div class="p" style="margin:4px 0 10px">Fichier contenant votre progression (réponses, révisions, erreurs, examens, réglages). À garder en lieu sûr ; réimportable sur n'importe quel appareil.</div>
    <div class="row wrap" style="gap:8px"><button class="btn small" style="width:auto" id="exp">Exporter ma progression</button><button class="btn small sec" style="width:auto" id="expp">… avec mes paquets importés</button><button class="btn small sec" style="width:auto" id="impb">Importer une sauvegarde</button></div></div>
  <details class="card" ${cfg ? '' : 'open'}><summary>Configurer la synchronisation (Supabase)</summary>
    <div class="p" style="margin:8px 0">Facultatif. Créez un projet Supabase gratuit (région UE) et exécutez <code>supabase/schema.sql</code> : voir le guide d'installation. Seules l'URL du projet et la clé publique « anon » vont ici, jamais la clé « service_role ».</div>
    <label class="field"><span class="k">URL du projet</span><input class="input" id="url" placeholder="https://xxxx.supabase.co" value="${esc(cfg?.url || '')}"></label>
    <label class="field"><span class="k">Clé publique anon</span><input class="input" id="key" placeholder="eyJ…" value="${esc(cfg?.anonKey || '')}"></label>
    <div class="row" style="gap:8px"><button class="btn small" style="width:auto" id="savecfg">Enregistrer</button>${cfg ? '<button class="btn small sec" style="width:auto" id="rmcfg">Désactiver</button>' : ''}</div></details>
  <div class="s center">DéontoDEC ${esc(CONFIG.appVersion)} · base locale « ${esc(db.currentName())} »</div>`;
  return {
    html,
    mount: root => {
      const $ = s => root.querySelector(s);
      $('#syncnow')?.addEventListener('click', async () => { const r = await sync.syncNow(); toast(r.state === 'ok' ? `Synchronisé : ${r.pushed} envoyée(s), ${r.pulled} reçue(s).` : 'Échec : ' + (r.error || r.state), 4000); await refresh(); });
      $('#logout')?.addEventListener('click', async () => {
        if (!confirm('Se déconnecter ? Les données de ce compte restent sur cet appareil et dans votre espace en ligne.')) return;
        await sync.syncNow(); await sync.logout(); sync.stopAuto(); localStorage.setItem('deca.mode', 'local'); await startUser(null); go('');
      });
      $('#inv')?.addEventListener('click', async () => { const m = $('#invmail').value; if (!/^\S+@\S+\.\S+$/.test(m)) return toast('Adresse invalide.'); try { await sync.invite(m); toast('Invitation enregistrée. Envoyez l\'adresse de l\'appli à votre proche : il se connectera avec cet e-mail.', 5000); rerender(); } catch (e) { toast('Échec : ' + e.message, 5000); } });
      root.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => { try { const pk = await sync.downloadPack(b.dataset.dl); await content.importPackFile(JSON.stringify(pk)); toast('Paquet installé sur cet appareil.'); rerender(); } catch (e) { toast('Échec : ' + e.message, 4000); } });
      const stamp = new Date().toISOString().slice(0, 10);
      $('#exp').onclick = async () => download(`deontodec-sauvegarde-${stamp}.json`, JSON.stringify(await db.exportAll(false)));
      $('#expp').onclick = async () => download(`deontodec-sauvegarde-complete-${stamp}.json`, JSON.stringify(await db.exportAll(true)));
      $('#impb').onclick = async () => { const t = await pickFile(); if (!t) return; try { const n = await db.importAll(JSON.parse(t)); await content.load(); await refresh(); toast(`${n} élément(s) restauré(s).`); } catch (e) { toast('Échec : ' + e.message, 4000); } };
      $('#savecfg').onclick = () => {
        const url = $('#url').value.trim(), key = $('#key').value.trim();
        if (!/^https:\/\/[^/]+$/.test(url.replace(/\/+$/, '')) || key.length < 20) return toast('URL ou clé invalide.');
        sync.setConfig(url, key); toast('Configuration enregistrée.'); go('connexion');
      };
      $('#rmcfg')?.addEventListener('click', async () => { if (!confirm('Désactiver la synchronisation sur cet appareil ?')) return; await sync.logout(); sync.setConfig(''); localStorage.setItem('deca.mode', 'local'); await startUser(null); rerender(); });
    },
  };
}

// ------------------------------------------------------------------ Réglages
export async function reglages() {
  const s = E.S.settings;
  const sess = content.sessionsSorted();
  const sealed = new Set(s.sealed || []);
  const examLocal = s.examDate ? new Date(s.examDate) : null;
  const pad = n => String(n).padStart(2, '0');
  const dtVal = examLocal ? `${examLocal.getFullYear()}-${pad(examLocal.getMonth() + 1)}-${pad(examLocal.getDate())}T${pad(examLocal.getHours())}:${pad(examLocal.getMinutes())}` : '';
  const html = `<div class="h1 serif" style="margin:6px 0 12px">Réglages</div>
  <div class="card"><label class="field"><span class="k">Prénom (affiché à l'accueil)</span><input class="input" id="name" value="${esc(s.name || '')}"></label>
    <label class="field"><span class="k">Date et heure de l'épreuve</span><input class="input" type="datetime-local" id="exam" value="${dtVal}"></label>
    <div class="s" style="margin:-6px 0 12px">Par défaut : mardi 4 mai 2027, 10 h 30 (calendrier SIEC 2027). Vérifiez votre convocation.</div>
    <div class="grid2"><label class="field"><span class="k">Minutes par jour</span><input class="input" type="number" min="2" max="120" id="mins" value="${s.dailyMinutes}"></label>
    <label class="field"><span class="k">Objectif de note (/ 20)</span><input class="input" type="number" min="1" max="20" step="0.5" id="goal" value="${s.goal}"></label></div></div>
  <div class="card"><div class="h3" style="margin-bottom:8px">Apprentissage</div>
    <button class="tg" id="valid" data-v="${s.validatedOnly ? 1 : 0}"><span class="sw"></span><span class="grow"><b>Uniquement le contenu validé</b><br><span class="s">Ne réviser que les questions dont la réponse est vérifiée sur le texte officiel en vigueur (${[...C.items.values()].filter(isValidated).length} questions aujourd'hui).</span></span></button>
    <label class="field" style="margin-top:8px"><span class="k">Rétention visée par les révisions</span><select class="input" id="ret">${[0.85, 0.9, 0.95].map(r => `<option value="${r}" ${s.requestRetention === r ? 'selected' : ''}>${Math.round(r * 100)} % ${r === 0.9 ? '(recommandé)' : r > 0.9 ? '(plus de révisions)' : '(moins de révisions)'}</option>`).join('')}</select></label></div>
  <div class="card"><div class="h3">Sujets scellés</div><div class="p" style="margin:4px 0 8px">Un sujet scellé n'apparaît jamais en révision : gardez-le pour un examen blanc dans des conditions réelles.</div>
    ${sess.map(x => `<button class="tg" data-seal="${esc(x.id)}" data-v="${sealed.has(x.id) ? 1 : 0}"><span class="sw"></span><span class="grow">${esc(x.label)} <span class="s">· ${x.format}${x.corrige === false ? ' · sans corrigé' : ''}</span></span></button>`).join('') || '<div class="s">Aucune annale chargée.</div>'}</div>
  <div class="card"><div class="h3" style="margin-bottom:8px">Affichage</div>
    <div class="seg" style="margin-bottom:10px">${[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, l]) => `<button data-theme="${k}" class="${(s.theme || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <button class="tg" id="anim" data-v="${s.animations === false ? 0 : 1}"><span class="sw"></span><span class="grow">Animations et confettis</span></button></div>
  <div class="card"><div class="h3">Remise à zéro</div><div class="p" style="margin:4px 0 10px">Efface toute la progression de ce compte sur cet appareil (réponses, révisions, erreurs, examens). Exportez une sauvegarde avant.</div>
    <button class="btn small sec" style="width:auto;color:var(--bad)" id="reset">Tout effacer…</button></div>`;
  return {
    html,
    mount: root => {
      const $ = q => root.querySelector(q);
      const save = async patch => { await E.saveSettings(patch); toast('Enregistré'); };
      $('#name').onchange = e => save({ name: e.target.value.trim() });
      $('#exam').onchange = e => { const d = new Date(e.target.value); if (!isNaN(d)) save({ examDate: d.toISOString() }); };
      $('#mins').onchange = e => save({ dailyMinutes: Math.max(2, Math.min(120, parseInt(e.target.value, 10) || 10)) });
      $('#goal').onchange = e => save({ goal: Math.max(1, Math.min(20, parseFloat(e.target.value) || 12)) });
      $('#ret').onchange = e => save({ requestRetention: parseFloat(e.target.value) });
      $('#valid').onclick = async () => { await save({ validatedOnly: !s.validatedOnly }); rerender(); };
      $('#anim').onclick = async () => { await save({ animations: s.animations === false }); applyTheme(); rerender(); };
      root.querySelectorAll('[data-theme]').forEach(b => b.onclick = async () => { await save({ theme: b.dataset.theme }); localStorage.setItem('deca.theme', b.dataset.theme); applyTheme(); rerender(); });
      root.querySelectorAll('[data-seal]').forEach(b => b.onclick = async () => { const set = new Set(E.S.settings.sealed || []); set.has(b.dataset.seal) ? set.delete(b.dataset.seal) : set.add(b.dataset.seal); await save({ sealed: [...set] }); rerender(); });
      $('#reset').onclick = async () => {
        if (prompt('Tapez EFFACER pour confirmer la remise à zéro de votre progression.') !== 'EFFACER') return;
        // Les suppressions sont propagées à la synchro par des lignes vides plus récentes (« pierres tombales »).
        for (const st of ['cards', 'log', 'errors', 'exams']) { const rows = await db.all(st); for (const r of rows) await db.put(st, { id: r.id, deleted: true }); }
        await refresh(); toast('Progression effacée.');
      };
    },
  };
}

// ------------------------------------------------------------------ Connexion
export async function connexion(p) {
  const cfg = sync.config();
  const step = p.email ? 'code' : 'email';
  const html = `<div style="max-width:420px;margin:8vh auto 0">
    <div class="center"><div class="logo" style="margin:0 auto 12px;width:64px;height:64px;font-size:24px">DD</div><div class="h1 serif">DéontoDEC</div><div class="p">Épreuve 1 · Réglementation professionnelle et déontologie</div></div>
    ${!cfg ? `<div class="card" style="margin-top:20px"><div class="p">La synchronisation n'est pas configurée sur cet appareil. Vous pouvez utiliser l'appli sans compte : tout reste sur cet appareil.</div></div>`
      : step === 'email' ? `<div class="card" style="margin-top:20px"><label class="field"><span class="k">Votre adresse e-mail</span><input class="input" type="email" id="email" autocomplete="email" inputmode="email" placeholder="vous@exemple.fr"></label>
        <button class="btn" id="send">Recevoir un code</button><div class="s" style="margin-top:8px">Un code à 6 chiffres vous est envoyé par e-mail. Seules les adresses invitées peuvent créer un compte.</div></div>`
      : `<div class="card" style="margin-top:20px"><div class="p" style="margin-bottom:10px">Code envoyé à <b>${esc(p.email)}</b>. Il est valable une heure.</div>
        <label class="field"><span class="k">Code à 6 chiffres</span><input class="input" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" style="font-size:24px;letter-spacing:6px;text-align:center"></label>
        <button class="btn" id="verify">Se connecter</button><button class="btn sec" style="margin-top:8px" data-go="connexion">Changer d'adresse</button></div>`}
    <button class="btn sec" id="local" style="margin-top:12px">Continuer sans compte</button>
    <div class="s center" style="margin-top:10px">Sans compte, la progression reste sur cet appareil ; vous pourrez vous connecter plus tard (Compte et synchro). Les données locales sans compte ne sont pas fusionnées automatiquement dans un compte : utilisez Exporter puis Importer.</div></div>`;
  return {
    html,
    mount: root => {
      const $ = q => root.querySelector(q);
      $('#local').onclick = async () => { localStorage.setItem('deca.mode', 'local'); if (sync.user()) { /* déjà connecté */ } else await startUser(null); go(''); };
      $('#send')?.addEventListener('click', async e => {
        const m = $('#email').value.trim(); if (!/^\S+@\S+\.\S+$/.test(m)) return toast('Adresse invalide.');
        e.target.disabled = true;
        try { await sync.sendCode(m); go('connexion', { email: m }); }
        catch (er) { e.target.disabled = false; toast(/invit|not allowed|Database error|signup/i.test(er.message) ? 'Cette adresse n\'est pas invitée. Demandez une invitation à l\'administrateur.' : 'Échec : ' + er.message, 5000); }
      });
      $('#verify')?.addEventListener('click', async e => {
        const c = $('#code').value.replace(/\s/g, ''); if (!/^\d{6,10}$/.test(c)) return toast('Code à 6 chiffres attendu.');
        e.target.disabled = true;
        try {
          const u = await sync.verifyCode(p.email, c);
          localStorage.removeItem('deca.mode');
          await startUser(u);
          // Paquets de l'espace privé absents de cet appareil : installation automatique.
          try { const local = new Set((await db.all('packs')).map(r => r.id)); for (const r of await sync.listRemotePacks()) if (!local.has(r.id)) { const pk = await sync.downloadPack(r.id); if (pk) await content.importPackFile(JSON.stringify(pk)); } } catch (er) { console.warn(er); }
          toast('Connecté.'); go('');
        } catch (er) { e.target.disabled = false; toast('Code refusé : ' + er.message, 5000); }
      });
      $('#code')?.focus(); $('#email')?.focus();
    },
  };
}
