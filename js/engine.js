// Moteur pédagogique : séances, notation, maîtrise, carnet d'erreurs, statistiques, gamification.
// Toutes les règles sont explicites et documentées dans docs/GUIDE-UTILISATEUR.md (« Comment sont calculés les indicateurs »).
import * as db from './db.js';
import * as fsrs from './fsrs.js';
import { C, playable, isValidated } from './content.js';

export const DEFAULT_SETTINGS = {
  examDate: '2027-05-04T10:30:00+02:00', // SIEC, calendrier 2027 : mardi 4 mai 2027, 10 h 30 – 11 h 30
  goal: 16, dailyMinutes: 10, theme: 'auto', animations: true,
  sealed: ['S-2026N', 'S-2026M'], // sujets réservés aux examens blancs (modifiable)
  validatedOnly: false, // true : ne réviser que le contenu au statut « validé »
  requestRetention: 0.9,
};
export const COST = { carte: 20, qcm: 40, qrc: 150 }; // secondes estimées par exercice
export const MASTERY = { sureCount: 3, sureDays: 2, stability: 21 };
export const LEVELS = [[0, 'Stagiaire'], [300, 'Collaborateur'], [1200, 'Chef de mission'], [3000, 'Manager'], [6000, 'Associé']];
export const CAUSES = {
  connaissance: 'Notion jamais vue', memorisation: 'Oubli (mémorisation)', confusion: 'Confusion entre deux règles',
  ec_cac: 'Confusion EC / CAC', interpretation: 'Erreur d\'interprétation', lecture: 'Mauvaise lecture de la question',
  reference: 'Référence oubliée', chiffre: 'Chiffre ou délai',
};

export const S = { settings: { ...DEFAULT_SETTINGS }, cards: new Map(), errors: new Map(), log: [], exams: [] };

const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export { dayKey };

export async function loadState() {
  S.settings = { ...DEFAULT_SETTINGS, ...(await db.kvGet('settings', {})) };
  const live = rows => rows.filter(r => !r.deleted);
  S.cards = new Map(live(await db.all('cards')).map(c => [c.id, c]));
  S.errors = new Map(live(await db.all('errors')).map(e => [e.id, e]));
  S.log = live(await db.all('log')).sort((a, b) => a.t - b.t);
  S.exams = live(await db.all('exams')).sort((a, b) => b.t - a.t);
  return S;
}

export async function saveSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  await db.kvSet('settings', S.settings);
}

export const sealedSet = () => new Set(S.settings.sealed || []);
export function isSealed(it) { return !!(it.session && sealedSet().has(it.session.id)); }

/** Questions disponibles pour l'entraînement quotidien. */
export function trainable(filter = {}) {
  const sealed = sealedSet();
  return [...C.items.values()].filter(it => playable(it)
    && !(it.session && sealed.has(it.session.id))
    && (!S.settings.validatedOnly || isValidated(it))
    && (!filter.chapter || it.chapitre_id === filter.chapter)
    && (!filter.part || it.partie === filter.part)
    && (!filter.notion || it.notion_id === filter.notion)
    && (!filter.type || it.type === filter.type));
}

export function daysToExam(now = Date.now()) {
  return Math.ceil((new Date(S.settings.examDate).getTime() - now) / fsrs.DAY);
}

// ---------- Maîtrise ----------
export function level(it) {
  const c = S.cards.get(it.id);
  if (!c || !c.fsrs) return 'non_vue';
  const f = c.fsrs;
  const sureDays = new Set(c.sure_days || []);
  if ((c.sure_count || 0) >= MASTERY.sureCount && sureDays.size >= MASTERY.sureDays && f.stability >= MASTERY.stability) return 'maitrisee';
  if (c.last_grade === 1 || (f.lapses && f.stability < 3)) return 'fragile';
  if (f.stability >= 7) return 'acquise';
  return 'en_cours';
}
export const LEVEL_LABEL = { non_vue: 'non vue', fragile: 'fragile', en_cours: 'en cours', acquise: 'acquise', maitrisee: 'maîtrisée' };

export function coverage(items) {
  const n = items.length;
  let seen = 0, mastered = 0, masteredValid = 0, valid = 0;
  for (const it of items) {
    const l = level(it);
    if (l !== 'non_vue') seen++;
    if (l === 'maitrisee') mastered++;
    if (isValidated(it)) { valid++; if (l === 'maitrisee') masteredValid++; }
  }
  return { n, seen, mastered, valid, masteredValid, pSeen: n ? seen / n : 0, pMastered: n ? mastered / n : 0 };
}

// ---------- Séance ----------
function shuffle(a, seed = Date.now()) {
  let s = seed % 2147483647; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function weekBalance(now = Date.now()) {
  const from = now - 7 * fsrs.DAY; const ms = { EC: 0, CAC: 0 };
  for (const l of S.log) if (l.t >= from) { const it = C.items.get(l.item); if (it && ms[it.partie] !== undefined) ms[it.partie] += l.ms || 20000; }
  const tot = ms.EC + ms.CAC;
  return { EC: tot ? ms.EC / tot : 0.5, CAC: tot ? ms.CAC / tot : 0.5, total: tot };
}

/**
 * Compose une séance pour une durée donnée (minutes).
 * Ordre de priorité : 1) révisions arrivées à échéance (les plus proches de l'oubli d'abord),
 * 2) erreurs « dangereuses » (fausses alors que vous étiez sûr) et erreurs répétées,
 * 3) nouveautés, en rééquilibrant EC/CAC et en couvrant les chapitres les moins parcourus.
 * Les thèmes sont entrelacés. Les QRC deviennent des cartes de rappel dans les séances courtes.
 */
export function buildSession(minutes, filter = {}, now = Date.now()) {
  const budget = minutes * 60;
  const pool = trainable(filter);
  const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999);
  const due = [], fresh = [], errs = [];
  for (const it of pool) {
    const c = S.cards.get(it.id);
    if (!c || !c.fsrs) fresh.push(it);
    else if (c.fsrs.due <= endOfDay.getTime()) due.push(it);
    const e = S.errors.get(it.id);
    if (e && !e.resolved && (!c || !c.fsrs || c.fsrs.due > endOfDay.getTime()) && (e.dangerous || e.count >= 2)) errs.push(it);
  }
  const R = it => { const f = S.cards.get(it.id).fsrs; return fsrs.retrievability((now - f.last) / fsrs.DAY, f.stability); };
  due.sort((a, b) => R(a) - R(b));
  errs.sort((a, b) => (S.errors.get(b.id).dangerous ? 1 : 0) - (S.errors.get(a.id).dangerous ? 1 : 0) || S.errors.get(b.id).count - S.errors.get(a.id).count);

  // Nouveautés : partie en retard sur la semaine d'abord, puis chapitres les moins parcourus, entrelacés.
  const bal = weekBalance(now);
  const behind = bal.EC <= bal.CAC ? 'EC' : 'CAC';
  const chSeen = new Map();
  for (const it of pool) { const k = it.chapitre_id; const v = chSeen.get(k) || [0, 0]; v[1]++; if (S.cards.get(it.id)) v[0]++; chSeen.set(k, v); }
  const byCh = new Map();
  for (const it of shuffle(fresh.slice(), now)) { if (!byCh.has(it.chapitre_id)) byCh.set(it.chapitre_id, []); byCh.get(it.chapitre_id).push(it); }
  const chOrder = [...byCh.keys()].sort((a, b) => {
    const pa = C.chapters.get(a)?.partie === behind ? 0 : 1, pb = C.chapters.get(b)?.partie === behind ? 0 : 1;
    const ra = chSeen.get(a) ? chSeen.get(a)[0] / chSeen.get(a)[1] : 0, rb = chSeen.get(b) ? chSeen.get(b)[0] / chSeen.get(b)[1] : 0;
    return pa - pb || ra - rb;
  });
  const freshOrdered = []; let more = true;
  while (more) { more = false; for (const k of chOrder) { const l = byCh.get(k); if (l.length) { freshOrdered.push(l.shift()); more = true; } } }

  const dte = daysToExam(now);
  const newShare = dte < 0 ? 0.4 : dte <= 21 ? 0.15 : dte <= 60 ? 0.3 : 0.45;
  const modeFor = it => (it.type === 'qcm' || it.type === 'qcm_multi' || it.type === 'vf') ? 'qcm'
    : it.type === 'carte' ? 'carte' : (minutes >= 15 && !filter.recallOnly ? 'qrc' : 'carte');
  const steps = []; let used = 0; const taken = new Set();
  const add = (it, why) => {
    if (taken.has(it.id)) return false;
    const mode = modeFor(it); const cost = COST[mode];
    if (used + cost > budget * 1.08 && steps.length) return false;
    steps.push({ item: it.id, mode, why }); used += cost; taken.add(it.id); return true;
  };
  let qrcCount = 0;
  const addLimited = (it, why) => {
    if (modeFor(it) === 'qrc') { if (qrcCount >= Math.max(1, Math.floor(minutes / 15))) return false; qrcCount++; }
    return add(it, why);
  };
  for (const it of errs.slice(0, Math.ceil(budget * 0.2 / 30))) addLimited(it, 'erreur');
  for (const it of due) { if (used >= budget * (1 - newShare) && freshOrdered.length) break; addLimited(it, 'revision'); }
  for (const it of freshOrdered) { if (used >= budget) break; addLimited(it, 'nouveau'); }
  for (const it of due) { if (used >= budget) break; addLimited(it, 'revision'); }
  // entrelacement : éviter deux exercices du même chapitre d'affilée
  for (let i = 1; i < steps.length; i++) {
    const ch = C.items.get(steps[i].item).chapitre_id;
    if (ch === C.items.get(steps[i - 1].item).chapitre_id) {
      const j = steps.findIndex((s, k) => k > i && C.items.get(s.item).chapitre_id !== ch);
      if (j > 0) [steps[i], steps[j]] = [steps[j], steps[i]];
    }
  }
  return { steps, seconds: used, counts: { revision: steps.filter(s => s.why === 'revision').length, erreur: steps.filter(s => s.why === 'erreur').length, nouveau: steps.filter(s => s.why === 'nouveau').length } };
}

// ---------- Notation ----------
export function gradeQCM(correct, certainty) {
  if (!correct) return 1;
  return certainty === 'sur' ? 3 : certainty === 'hesitant' ? 2 : 1;
}
export function gradeQRC(ratio) { return ratio >= 0.9 ? 3 : ratio >= 0.6 ? 2 : 1; }

export function checkQCM(it, chosen) {
  const good = new Set(it.options.filter(o => o.correct).map(o => o.lettre));
  const ch = new Set(chosen);
  return good.size === ch.size && [...good].every(x => ch.has(x));
}

/**
 * Enregistre une réponse : met à jour FSRS, le journal, le carnet d'erreurs.
 * r = { mode, grade, correct, certainty, ms, answer, score, session }
 */
export async function record(it, r, now = Date.now()) {
  const before = level(it); // avant toute modification de la carte
  const prev = S.cards.get(it.id);
  const card = prev ? { ...prev } : { id: it.id, sure_days: [], sure_count: 0, seen: 0, ok: 0, ko: 0 };
  card.fsrs = fsrs.review(card.fsrs, r.grade, now, { requestRetention: S.settings.requestRetention });
  card.seen = (card.seen || 0) + 1;
  card.last_grade = r.grade;
  if (r.correct === true || r.grade >= 3) card.ok = (card.ok || 0) + 1; else if (r.correct === false || r.grade === 1) card.ko = (card.ko || 0) + 1;
  const sure = (r.mode === 'qcm' || r.mode === 'exam') ? (r.correct && r.certainty === 'sur') : r.grade >= 3;
  if (sure) { card.sure_count = (card.sure_count || 0) + 1; const d = dayKey(now); if (!(card.sure_days || []).includes(d)) card.sure_days = [...(card.sure_days || []), d].slice(-10); }
  S.cards.set(it.id, card); await db.put('cards', card);
  const after = level(it);
  const dangerous = r.correct === false && r.certainty === 'sur';
  const entry = { id: db.uid(), t: now, item: it.id, mode: r.mode, grade: r.grade, correct: r.correct ?? (r.grade >= 3), certainty: r.certainty || null, ms: Math.min(r.ms || 0, 10 * 60000), score: r.score ?? null, dangerous, mastered_now: before !== 'maitrisee' && after === 'maitrisee', session: r.session || null };
  S.log.push(entry); await db.put('log', entry);
  // Carnet d'erreurs
  const failed = r.correct === false || r.grade === 1;
  let e = S.errors.get(it.id);
  if (failed) {
    e = e || { id: it.id, count: 0, first_t: now, cause: null };
    e.count++; e.last_t = now; e.last_answer = r.answer ?? null; e.resolved = false; e.ok_streak = 0;
    e.dangerous = e.dangerous || dangerous;
    if (r.cause) e.cause = r.cause;
    S.errors.set(it.id, e); await db.put('errors', e);
  } else if (e && !e.resolved) {
    e.ok_streak = (e.ok_streak || 0) + (sure ? 1 : 0);
    if (e.ok_streak >= 2 && card.fsrs.stability >= 4) { e.resolved = true; e.resolved_t = now; }
    S.errors.set(it.id, e); await db.put('errors', e);
  }
  return { card, entry, error: e, levelBefore: before, levelAfter: after };
}

export async function setErrorCause(itemId, cause) {
  const e = S.errors.get(itemId); if (!e) return;
  e.cause = cause; await db.put('errors', e);
}

export async function updateCard(itemId, patch) {
  const card = S.cards.get(itemId) || { id: itemId, sure_days: [], sure_count: 0, seen: 0 };
  Object.assign(card, patch); S.cards.set(itemId, card); await db.put('cards', card);
  return card;
}

// ---------- Examens blancs ----------
export function examFromSession(sessionId) {
  const s = C.sessions.get(sessionId); if (!s) return null;
  const items = s.items.map(id => C.items.get(id)).filter(Boolean);
  return { id: db.uid(), session: sessionId, label: s.label, format: s.format, items: items.map(i => i.id), minutes: 60, scored: items.every(playable) };
}

export function customExam(format = 'QCM', now = Date.now()) {
  const sealed = sealedSet();
  const pick = part => shuffle([...C.items.values()].filter(it => playable(it) && it.partie === part && !(it.session && sealed.has(it.session.id))
    && (format === 'QCM' ? it.type === 'qcm' : it.type !== 'qcm')), now).slice(0, 10);
  const items = [...pick('EC'), ...pick('CAC')];
  return { id: db.uid(), session: null, label: `Examen personnalisé (${format})`, format, items: items.map(i => i.id), minutes: 60, scored: true };
}

/** Note d'un examen. QCM : 1 point par bonne réponse, faux = 0 → note calculée. QRC : grille auto-évaluée → note auto-évaluée. */
export const examAuto = (exam, it) => exam.format === 'QCM' && it.type === 'qcm';
export function scoreExam(exam, answers) {
  let pts = 0, max = 0, answered = 0, self = 0;
  const detail = exam.items.map(id => {
    const it = C.items.get(id); const a = answers[id] || {};
    if (a.chosen?.length || a.ratio != null || a.text) answered++;
    if (examAuto(exam, it)) {
      const ok = a.chosen?.length ? checkQCM(it, a.chosen) : false; max += 1; if (ok) pts += 1;
      return { id, ok, points: ok ? 1 : 0, max: 1 };
    }
    // Question rédigée (QRC, ou question d'un sujet QCM dont la clé n'est pas établie) : grille auto-évaluée.
    self++;
    const m = exam.format === 'QCM' ? 1 : 2; const r = a.ratio ?? 0; const p = Math.round(r * m * 4) / 4; max += m; pts += p;
    return { id, ok: r >= 0.6, points: p, max: m, self: true };
  });
  const note = max ? Math.round(pts / max * 20 * 4) / 4 : 0;
  return { note, pts, max, answered, self, kind: self ? 'autoevaluee' : 'calculee', detail };
}

export async function saveExam(exam, answers, startedAt, now = Date.now()) {
  const res = scoreExam(exam, answers);
  const row = { id: exam.id, t: now, label: exam.label, session: exam.session, format: exam.format, minutes_used: Math.round((now - startedAt) / 60000), ...res, answers };
  S.exams.unshift(row); await db.put('exams', row);
  for (const d of res.detail) {
    const it = C.items.get(d.id); const a = answers[d.id] || {};
    if (!a.chosen?.length && a.ratio == null) continue;
    const grade = d.self ? gradeQRC(a.ratio || 0) : gradeQCM(d.ok, a.certainty || 'sur');
    await record(it, { mode: 'exam', grade, correct: d.ok, certainty: a.certainty || 'sur', answer: a.chosen || a.text, ms: 0, session: exam.id });
  }
  return row;
}

// ---------- Statistiques ----------
export function streak(now = Date.now()) {
  const days = new Set(S.log.map(l => dayKey(l.t)));
  let n = 0; let t = now;
  if (!days.has(dayKey(t))) t -= fsrs.DAY; // la série tient jusqu'à la fin de la journée
  while (days.has(dayKey(t))) { n++; t -= fsrs.DAY; }
  return { n, today: days.has(dayKey(now)), days };
}

export function todayMinutes(now = Date.now()) {
  const d = dayKey(now); return S.log.filter(l => dayKey(l.t) === d).reduce((a, l) => a + (l.ms || 0), 0) / 60000;
}
export function totalHours() { return S.log.reduce((a, l) => a + (l.ms || 0), 0) / 3600000; }

export function successRate(days = 30, now = Date.now()) {
  const from = now - days * fsrs.DAY; const L = S.log.filter(l => l.t >= from && l.correct !== null);
  const ok = L.filter(l => l.correct).length; const sure = L.filter(l => l.certainty === 'sur');
  return { n: L.length, rate: L.length ? ok / L.length : null, sureRight: sure.length ? sure.filter(l => l.correct).length / sure.length : null, nSure: sure.length };
}

export function dueCounts(now = Date.now()) {
  const eod = new Date(now); eod.setHours(23, 59, 59, 999);
  const sealed = sealedSet(); let today = 0, tomorrow = 0, week = 0;
  for (const c of S.cards.values()) {
    const it = C.items.get(c.id); if (!it || !c.fsrs || (it.session && sealed.has(it.session.id))) continue;
    if (c.fsrs.due <= eod.getTime()) today++;
    else if (c.fsrs.due <= eod.getTime() + fsrs.DAY) tomorrow++;
    if (c.fsrs.due <= eod.getTime() + 7 * fsrs.DAY) week++;
  }
  return { today, tomorrow, week };
}

export function weakChapters(limit = 3) {
  const out = [];
  for (const ch of C.chapters.values()) {
    const items = trainable({ chapter: ch.id }); if (!items.length) continue;
    const L = S.log.filter(l => C.items.get(l.item)?.chapitre_id === ch.id && l.correct !== null).slice(-40);
    if (L.length < 3) continue;
    out.push({ ch, rate: L.filter(l => l.correct).length / L.length, n: L.length, errors: [...S.errors.values()].filter(e => !e.resolved && C.items.get(e.id)?.chapitre_id === ch.id).length });
  }
  return out.sort((a, b) => a.rate - b.rate).slice(0, limit);
}

// ---------- Gamification : l'XP récompense la justesse, la certitude et la maîtrise ----------
export function xp() {
  let x = 0;
  for (const l of S.log) {
    if (l.correct && l.certainty === 'sur') x += 4; else if (l.correct && l.certainty === 'hesitant') x += 2; else if (l.correct) x += 1;
    if (!l.certainty && l.grade >= 3) x += 2;
    if (l.mastered_now) x += 25;
  }
  const perDay = new Map(); for (const l of S.log) { const d = dayKey(l.t); perDay.set(d, (perDay.get(d) || 0) + (l.ms || 0)); }
  for (const ms of perDay.values()) if (ms >= S.settings.dailyMinutes * 60000) x += 15;
  x += S.exams.length * 30;
  return x;
}
export function levelFor(x) {
  let i = 0; for (let k = 0; k < LEVELS.length; k++) if (x >= LEVELS[k][0]) i = k;
  const next = LEVELS[i + 1];
  return { index: i + 1, name: LEVELS[i][1], from: LEVELS[i][0], to: next ? next[0] : null, nextName: next ? next[1] : null };
}

export function badges() {
  const st = streak(); const sr = successRate(3650);
  const resolved = [...S.errors.values()].filter(e => e.resolved).length;
  const ecCacStreak = (() => { let best = 0, cur = 0; for (const l of S.log.filter(l => l.mode === 'jeu')) { cur = l.correct ? cur + 1 : 0; best = Math.max(best, cur); } return best; })();
  const mastered = [...C.items.values()].filter(it => level(it) === 'maitrisee').length;
  return [
    { id: 'regulier7', icon: '📅', name: 'Régularité', desc: '7 jours de suite', ok: st.n >= 7 },
    { id: 'regulier30', icon: '🗓', name: 'Constance', desc: '30 jours de suite', ok: st.n >= 30 },
    { id: 'juste_sur', icon: '🎯', name: 'Juste et sûr', desc: '90 % de réponses « sûr » exactes (50 au moins)', ok: sr.nSure >= 50 && sr.sureRight >= 0.9 },
    { id: 'sans_confusion', icon: '⚖', name: 'Sans confusion', desc: '20 bonnes réponses d\'affilée à « EC ou CAC ? »', ok: ecCacStreak >= 20 },
    { id: 'premier_examen', icon: '⏱', name: 'Conditions réelles', desc: 'Un premier examen blanc terminé', ok: S.exams.length >= 1 },
    { id: 'carnet', icon: '🧹', name: 'Erreurs vaincues', desc: '10 erreurs corrigées durablement', ok: resolved >= 10 },
    { id: 'cent', icon: '💯', name: 'Cent questions', desc: '100 questions différentes travaillées', ok: S.cards.size >= 100 },
    { id: 'maitrise25', icon: '🏛', name: 'Socle solide', desc: '25 questions maîtrisées', ok: mastered >= 25 },
  ];
}

export function weeklyChallenge(now = Date.now()) {
  const d = new Date(now); const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  const n = S.log.filter(l => l.t >= monday && l.correct && (l.mode === 'jeu' || l.mode === 'qcm')).length;
  const daysLeft = 7 - ((d.getDay() + 6) % 7);
  return { title: 'Zéro confusion', desc: '25 bonnes réponses cette semaine en QCM ou au jeu « EC ou CAC ? »', n: Math.min(n, 25), target: 25, daysLeft, done: n >= 25 };
}

export function annalesMatrix() {
  const sessions = [...C.sessions.values()].sort((a, b) => a.annee - b.annee || (a.mois > b.mois ? 1 : -1));
  const rows = new Map();
  for (const s of sessions) for (const id of s.items) {
    const it = C.items.get(id); if (!it) continue;
    const k = it.chapitre_id; if (!rows.has(k)) rows.set(k, new Map());
    rows.get(k).set(s.id, (rows.get(k).get(s.id) || 0) + 1);
  }
  return { sessions, rows };
}
