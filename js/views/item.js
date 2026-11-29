// Rendu partagé d'une question : provenance, sources, statut, correction historique / actualisée.
import { C, STATUS_LABEL, ORIGIN_LABEL, SOURCE_LABEL, isValidated } from '../content.js';
import { esc, partChip } from '../ui.js';

export function statusChip(it) {
  const s = it.statut || 'a_verifier';
  const cls = isValidated(it) ? 'ok' : s === 'conteste' || s === 'obsolete' ? 'bad' : 'warn';
  return `<span class="chip ${cls}">${STATUS_LABEL[s] || s}</span>`;
}

export function headChips(it) {
  const ch = C.chapters.get(it.chapitre_id);
  return `<div class="row wrap" style="gap:6px;margin-bottom:8px">${partChip(it.partie)}
    ${it.session ? `<span class="chip">Annale ${esc(it.session.label)} · Q${it.session.n}</span>` : `<span class="chip">${esc(ORIGIN_LABEL[it.origine] || 'Question')}</span>`}
    ${ch ? `<span class="chip">${esc(ch.titre)}</span>` : ''}</div>`;
}

export function sourceBox(it) {
  const refs = (it.refs || []).map(r => typeof r === 'string' ? r : (r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.texte)}</a>` : esc(r.texte)));
  const regles = (it.regles || it.verification?.regles || []).map(id => C.regles.get(id)).filter(Boolean);
  return `<div class="src"><b>Références :</b> ${refs.length ? refs.join(' ; ') : '<i>aucune référence précise dans la source</i>'}
    ${regles.map(r => `<br>§ ${esc(r.ref_actuelle || r.reference || r.id)}${r.source_url ? ` · <a href="${esc(r.source_url)}" target="_blank" rel="noopener">texte</a>` : ''}${r.date_lecture ? ` · lu le ${esc(r.date_lecture)}` : ''}`).join('')}
    <div class="row wrap" style="gap:6px;margin-top:6px">
      <span class="chip">${esc(ORIGIN_LABEL[it.origine] || it.origine || '')}</span>
      ${it.correction_source ? `<span class="chip">${esc(SOURCE_LABEL[it.correction_source] || it.correction_source)}</span>` : ''}
      ${statusChip(it)}
      <span class="chip">${it.date_verification ? 'Vérifié le ' + esc(it.date_verification) : 'Non vérifié sur texte officiel'}</span>
    </div>${it.source_correction ? `<div class="s" style="margin-top:6px">${esc(it.source_correction)}</div>` : ''}</div>`;
}

/** Correction historique et correction actualisée, toujours séparées. */
export function correctionBlocks(it) {
  const v = it.verification;
  let html = '';
  if (it.reponse && it.type !== 'qcm') html += `<div class="card" style="border-left:5px solid var(--${it.partie === 'CAC' ? 'cac' : 'ec'})"><div class="k">${v && v.correction_actualisee ? 'Correction historique (date de l\'annale)' : 'Réponse attendue'}</div><div style="font-size:15px;line-height:1.5;margin-top:6px">${esc(it.reponse)}</div></div>`;
  if (it.explication) html += `<details class="card" ${it.type === 'qcm' ? 'open' : ''}><summary>Explication <span class="s">(${esc(it.correction_source === 'autre' ? 'corrigé non officiel' : 'pédagogique')})</span></summary><div class="p" style="margin-top:8px">${esc(it.explication)}</div></details>`;
  if (it.pourquoi_faux && Object.keys(it.pourquoi_faux).length) html += `<div class="card"><div class="k" style="margin-bottom:6px">Pourquoi les autres réponses sont fausses</div><div class="p">${Object.entries(it.pourquoi_faux).map(([l, t]) => `<b>${esc(l)}</b> ${esc(t)}`).join('<br>')}</div></div>`;
  if (v && (v.correction_actualisee || v.justification)) {
    html += `<div class="card" style="background:var(--blue2);border:none"><div class="k" style="color:var(--blue)">Correction actualisée${v.date_verification ? ' · vérifiée le ' + esc(v.date_verification) : ''}</div>
      ${v.correction_actualisee ? `<div style="font-size:15px;line-height:1.5;margin-top:6px">${esc(v.correction_actualisee)}</div>` : '<div class="s" style="margin-top:4px">Correction historique confirmée.</div>'}
      ${v.justification ? `<div class="p" style="margin-top:6px">${esc(v.justification)}</div>` : ''}</div>`;
  }
  return html;
}
