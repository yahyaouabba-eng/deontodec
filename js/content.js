// Base pédagogique : chargement et fusion des paquets de contenu.
// Un paquet = { pack, chapitres, notions, items, sessions, regles, corrections? }.
// Paquets intégrés : content/index.json (partageables). Paquets importés : stockés dans IndexedDB (ex. paquet personnel).
import * as db from './db.js';

export const VALIDATED = new Set(['valide', 'corrige']);
export const STATUS_LABEL = {
  valide: 'Validé', corrige: 'Corrigé et validé', conteste: 'Contesté', a_verifier: 'À vérifier',
  sans_corrige: 'Sans corrigé', obsolete: 'Obsolète',
};
export const ORIGIN_LABEL = { annale: 'Annale réelle', reformulee: 'Reformulée d\'une annale', nouvelle: 'Question nouvelle' };
export const SOURCE_LABEL = { officielle: 'Correction officielle', autre: 'Autre source (non officielle)', pedagogique: 'Correction pédagogique' };

export const C = {
  packs: [], items: new Map(), chapters: new Map(), notions: new Map(), sessions: new Map(), regles: new Map(),
  programme: [], loadedAt: 0,
};

function validatePack(p) {
  const errs = [];
  if (!p || !p.pack || !p.pack.id) errs.push('En-tête « pack.id » manquant.');
  for (const k of ['chapitres', 'items']) if (p && p[k] && !Array.isArray(p[k])) errs.push(`« ${k} » doit être une liste.`);
  const ids = new Set();
  for (const it of (p && p.items) || []) {
    if (!it.id || !it.type || !it.enonce) errs.push(`Question incomplète : ${it.id || '(sans id)'}`);
    if (ids.has(it.id)) errs.push(`Identifiant en double : ${it.id}`);
    ids.add(it.id);
  }
  return errs;
}
export { validatePack };

async function fetchJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  return r.json();
}

export async function load() {
  const packs = [];
  try {
    const idx = await fetchJSON('content/index.json');
    for (const f of idx.packs || []) {
      try { const p = await fetchJSON('content/' + f); p._origin = 'integre'; packs.push(p); }
      catch (e) { console.warn('Paquet intégré illisible', f, e); }
    }
  } catch (e) { console.warn('Index de contenu indisponible', e); }
  for (const row of await db.all('packs')) { const p = row.data; p._origin = 'importe'; packs.push(p); }
  merge(packs);
  return C;
}

export function merge(packs) {
  C.packs = []; C.items.clear(); C.chapters.clear(); C.notions.clear(); C.sessions.clear(); C.regles.clear(); C.programme = [];
  const corrections = [];
  for (const p of packs) {
    C.packs.push({ ...p.pack, _origin: p._origin, nb: (p.items || []).length });
    for (const t of p.programme || []) C.programme.push(t);
    for (const ch of p.chapitres || []) if (!C.chapters.has(ch.id)) C.chapters.set(ch.id, { ...ch });
    for (const n of p.notions || []) C.notions.set(n.id, { ...n, _pack: p.pack.id, _licence: p.pack.licence });
    for (const r of p.regles || []) C.regles.set(r.id, r);
    for (const it of p.items || []) C.items.set(it.id, { ...it, _pack: p.pack.id, _licence: p.pack.licence });
    for (const s of p.sessions || []) {
      const cur = C.sessions.get(s.id);
      C.sessions.set(s.id, cur ? { ...cur, ...s, items: [...new Set([...(cur.items || []), ...(s.items || [])])] } : { ...s });
    }
    for (const c of p.corrections || []) corrections.push(c);
  }
  // Corrections vérifiées : la correction historique est conservée, l'actualisée est présentée à part.
  for (const c of corrections) {
    const it = C.items.get(c.id);
    if (!it) continue;
    it.verification = { ...c };
    if (c.statut) it.statut = c.statut;
    if (c.date_verification) it.date_verification = c.date_verification;
  }
  // Chapitres implicites
  for (const it of C.items.values()) {
    if (it.chapitre_id && !C.chapters.has(it.chapitre_id)) C.chapters.set(it.chapitre_id, { id: it.chapitre_id, partie: it.partie, titre: it.chapitre_id });
    if (!it.chapitre_id && it.notion_id && C.notions.get(it.notion_id)) it.chapitre_id = C.notions.get(it.notion_id).chapitre_id;
  }
  C.loadedAt = Date.now();
}

/** Une question est jouable si elle a une réponse exploitable. */
export function playable(it) {
  if (!it || it.statut === 'sans_corrige' || it.statut === 'obsolete') return false;
  if (it.type === 'qcm' || it.type === 'qcm_multi' || it.type === 'vf') return (it.options || []).some(o => o.correct === true);
  return !!(it.reponse || (it.grille && it.grille.length));
}
export const isValidated = it => VALIDATED.has(it.statut);

export function itemsOfChapter(chId) { return [...C.items.values()].filter(i => i.chapitre_id === chId); }

export function chaptersByPart() {
  const out = { EC: [], CAC: [], commun: [] };
  for (const ch of C.chapters.values()) (out[ch.partie] || out.commun).push(ch);
  for (const k in out) out[k].sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99) || a.titre.localeCompare(b.titre, 'fr'));
  return out;
}

export function sessionsSorted() {
  return [...C.sessions.values()].sort((a, b) => (b.annee - a.annee) || (a.mois < b.mois ? 1 : -1));
}

export async function importPackFile(text) {
  let p;
  try { p = JSON.parse(text); } catch (e) { throw new Error('Fichier JSON illisible.'); }
  const errs = validatePack(p);
  if (errs.length) throw new Error(errs.slice(0, 5).join('\n'));
  await db.put('packs', { id: p.pack.id, data: p, imported_at: Date.now() });
  await load();
  return p;
}

export async function removePack(id) { await db.del('packs', id); await load(); }
