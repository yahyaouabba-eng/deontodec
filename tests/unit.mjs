// Tests unitaires du moteur, exécutés dans Chromium (les modules utilisent IndexedDB).
// Usage : node tests/unit.mjs  (serveur local sur BASE)
import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const b = await chromium.launch(); const pg = await b.newPage();
await pg.goto(BASE + 'tests/blank.html');
const res = await pg.evaluate(async () => {
  const out = []; const t = (name, cond, info = '') => out.push({ name, ok: !!cond, info: String(info) });
  const F = await import('/js/fsrs.js'); const db = await import('/js/db.js'); const CT = await import('/js/content.js'); const E = await import('/js/engine.js');
  const D = F.DAY; const t0 = Date.UTC(2026, 10, 2, 9);
  // ---- FSRS
  t('FSRS : rétention 90 % ⇒ intervalle = stabilité', F.intervalFor(10, 0.9) === 10, F.intervalFor(10, 0.9));
  t('FSRS : R(S jours) = 0,9', Math.abs(F.retrievability(10, 10) - 0.9) < 1e-9, F.retrievability(10, 10));
  let s = F.review(null, 3, t0); t('FSRS : 1re réponse « correct » ⇒ stabilité initiale w2', Math.abs(s.stability - F.W[2]) < 1e-9 && s.reps === 1, s.stability);
  const s2 = F.review(s, 3, s.due); t('FSRS : révision réussie à l\'échéance ⇒ stabilité augmente', s2.stability > s.stability, `${s.stability.toFixed(2)} → ${s2.stability.toFixed(2)}`);
  const s3 = F.review(s2, 1, s2.due); t('FSRS : oubli ⇒ stabilité baisse, retour dans 10 min, lapsus +1', s3.stability < s2.stability && s3.due - s2.due === 600000 && s3.lapses === 1);
  const e = F.review(s, 4, s.due), h = F.review(s, 2, s.due); t('FSRS : facile > correct > difficile', e.stability > s2.stability && s2.stability > h.stability);
  t('FSRS : plafond 365 jours', F.intervalFor(1e6) === 365);
  // ---- Contenu
  t('Paquet sans en-tête refusé', CT.validatePack({ items: [] }).length > 0);
  t('Identifiants en double refusés', CT.validatePack({ pack: { id: 'x' }, items: [{ id: 'a', type: 'qcm', enonce: 'e' }, { id: 'a', type: 'qcm', enonce: 'e' }] }).some(m => /double/.test(m)));
  const opts = (k) => ['A', 'B', 'C', 'D'].map(l => ({ lettre: l, texte: 'opt ' + l, correct: l === k }));
  const pack = { pack: { id: 'test', licence: 'partageable' }, chapitres: [{ id: 'P-A1', titre: 'Ch EC', partie: 'EC' }, { id: 'P-B2', titre: 'Ch CAC', partie: 'CAC' }],
    items: [
      ...Array.from({ length: 12 }, (_, i) => ({ id: 'EC' + i, chapitre_id: 'P-A1', partie: 'EC', type: 'qcm', enonce: 'q' + i, options: opts('B'), statut: i < 6 ? 'valide' : 'a_verifier' })),
      ...Array.from({ length: 12 }, (_, i) => ({ id: 'CAC' + i, chapitre_id: 'P-B2', partie: 'CAC', type: 'carte', enonce: 'c' + i, reponse: 'r', statut: 'valide' })),
      { id: 'SANS', chapitre_id: 'P-A1', partie: 'EC', type: 'qrc', enonce: 'x', statut: 'sans_corrige' },
      { id: 'SC1', chapitre_id: 'P-A1', partie: 'EC', type: 'qcm', enonce: 's', options: opts('A'), statut: 'valide', session: { id: 'S-2026N', label: 'N26', n: 1, format: 'QCM' } },
      { id: 'H', chapitre_id: 'P-A1', partie: 'EC', type: 'qrc', enonce: 'h', reponse: 'Historique', statut: 'a_verifier' },
    ], sessions: [{ id: 'S-2026N', label: 'N26', annee: 2026, mois: 'N', format: 'QCM', items: ['SC1'] }],
    corrections: [{ id: 'H', correction_actualisee: 'Actualisée', statut: 'corrige', date_verification: '2026-11-29' }] };
  CT.merge([pack]);
  const H = CT.C.items.get('H');
  t('Couche de correction : réponse historique intacte, actualisée à part', H.reponse === 'Historique' && H.verification.correction_actualisee === 'Actualisée' && H.statut === 'corrige');
  t('Question sans corrigé non jouable', !CT.playable(CT.C.items.get('SANS')));
  await db.open('deca-test-' + Math.random()); await E.loadState();
  t('Sujet scellé exclu de l\'entraînement', !E.trainable().some(i => i.id === 'SC1') && E.trainable().length === 25, E.trainable().length);
  await E.saveSettings({ validatedOnly: true });
  t('Mode « contenu validé » : seules les questions validées', E.trainable().every(CT.isValidated) && E.trainable().length === 19, E.trainable().length);
  await E.saveSettings({ validatedOnly: false });
  // ---- Séance
  const plan = E.buildSession(5, {}, t0);
  t('Séance de 5 min : budget respecté', plan.seconds <= 5 * 60 + 40 && plan.steps.length > 0, `${plan.steps.length} exercices, ${plan.seconds} s`);
  const parts = plan.steps.map(st => CT.C.items.get(st.item).partie); t('Séance : EC et CAC mélangés', parts.includes('EC') && parts.includes('CAC'), parts.join(','));
  // ---- Notation et maîtrise
  t('Note QCM : faux=1, sûr=3, hésitant=2, hasard=1', E.gradeQCM(false, 'sur') === 1 && E.gradeQCM(true, 'sur') === 3 && E.gradeQCM(true, 'hesitant') === 2 && E.gradeQCM(true, 'hasard') === 1);
  const it = CT.C.items.get('EC0');
  let now = t0; await E.record(it, { mode: 'qcm', grade: 3, correct: true, certainty: 'sur' }, now);
  t('Une seule bonne réponse ne rend pas « maîtrisée »', E.level(it) !== 'maitrisee', E.level(it));
  for (let k = 0; k < 6 && E.level(it) !== 'maitrisee'; k++) { now = E.S.cards.get('EC0').fsrs.due; await E.record(it, { mode: 'qcm', grade: 3, correct: true, certainty: 'sur' }, now); }
  const c = E.S.cards.get('EC0');
  t('Maîtrise : ≥ 3 « sûr » justes, ≥ 2 jours, stabilité ≥ 21 j', E.level(it) === 'maitrisee' && c.sure_count >= 3 && c.sure_days.length >= 2 && c.fsrs.stability >= 21, `${c.sure_count} sûr, ${c.sure_days.length} jours, S=${c.fsrs.stability.toFixed(1)}`);
  t('XP de maîtrise accordée une fois', E.S.log.filter(l => l.item === 'EC0' && l.mastered_now).length === 1);
  // ---- Carnet d'erreurs
  const it2 = CT.C.items.get('EC1');
  let r = await E.record(it2, { mode: 'qcm', grade: 1, correct: false, certainty: 'sur', answer: ['A'] }, t0);
  t('Erreur « sûr mais faux » marquée dangereuse', r.error && r.error.dangerous && !r.error.resolved);
  now = t0 + 60000; r = await E.record(it2, { mode: 'qcm', grade: 3, correct: true, certainty: 'sur' }, now);
  t('Une réussite ne suffit pas à corriger l\'erreur', !r.error.resolved);
  for (let k = 0; k < 4 && !E.S.errors.get('EC1').resolved; k++) { now = E.S.cards.get('EC1').fsrs.due; await E.record(it2, { mode: 'qcm', grade: 3, correct: true, certainty: 'sur' }, now); }
  t('Erreur corrigée après 2 réussites « sûr » et stabilité ≥ 4 j', E.S.errors.get('EC1').resolved && E.S.cards.get('EC1').fsrs.stability >= 4);
  r = await E.record(CT.C.items.get('EC2'), { mode: 'qcm', grade: 1, correct: true, certainty: 'hasard' }, t0);
  t('Juste « au hasard » : compté comme à revoir (note 1)', E.S.cards.get('EC2').last_grade === 1);
  // ---- Examen
  const ex = { id: 'x', format: 'QCM', items: ['EC3', 'EC4', 'H'] };
  const sc = E.scoreExam(ex, { EC3: { chosen: ['B'] }, EC4: { chosen: ['A'] }, H: { ratio: 0.5 } });
  t('Examen QCM : 1 point par bonne réponse, question sans clé auto-évaluée sur 1', sc.pts === 1.5 && sc.max === 3 && sc.kind === 'autoevaluee', JSON.stringify({ pts: sc.pts, max: sc.max, note: sc.note, kind: sc.kind }));
  const sc2 = E.scoreExam({ id: 'y', format: 'QCM', items: ['EC3', 'EC4'] }, { EC3: { chosen: ['B'] } });
  t('Examen tout QCM : note « calculée »', sc2.kind === 'calculee' && sc2.note === 10, sc2.note);
  const sc3 = E.scoreExam({ id: 'z', format: 'QRC', items: ['H'] }, { H: { ratio: 1 } });
  t('Examen QRC : 2 points par question', sc3.max === 2 && sc3.note === 20);
  // ---- Série
  const st = E.streak(t0 + 3 * D); t('Série calculée sur jours consécutifs', typeof st.n === 'number');
  return out;
});
for (const r of res) console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.info ? ' — ' + r.info : ''));
const fails = res.filter(r => !r.ok).length; console.log(`\n${res.length - fails} / ${res.length} réussis`);
fs.mkdirSync('tests/out', { recursive: true }); fs.writeFileSync('tests/out/unit.json', JSON.stringify(res, null, 1));
await b.close(); process.exit(fails ? 1 : 0);
