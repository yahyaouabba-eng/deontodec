// FSRS-4.5 : répétition espacée (Free Spaced Repetition Scheduler, algorithme ouvert d'open-spaced-repetition).
// Paramètres par défaut publiés pour FSRS-4.5. Notes : 1 = à revoir, 2 = difficile, 3 = correct, 4 = facile.
export const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367,
  1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
export const DECAY = -0.5;
export const FACTOR = 19 / 81; // (0.9^(1/DECAY) - 1)
export const DAY = 86400000;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function retrievability(elapsedDays, stability) {
  if (!stability) return 0;
  return Math.pow(1 + FACTOR * Math.max(0, elapsedDays) / stability, DECAY);
}

export function intervalFor(stability, requestRetention = 0.9, maxDays = 365) {
  const i = (stability / FACTOR) * (Math.pow(requestRetention, 1 / DECAY) - 1);
  return clamp(Math.round(i), 1, maxDays);
}

const initStability = g => Math.max(W[g - 1], 0.1);
const initDifficulty = g => clamp(W[4] - (g - 3) * W[5], 1, 10);

function nextDifficulty(d, g) {
  const nd = d - W[6] * (g - 3);
  return clamp(W[7] * initDifficulty(3) + (1 - W[7]) * nd, 1, 10);
}

function stabilityAfterSuccess(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}

function stabilityAfterFailure(d, s, r) {
  return Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
}

/**
 * Applique une note à l'état d'une carte.
 * state = { due, stability, difficulty, reps, lapses, last, state: 'new'|'review'|'relearning' }
 * Renvoie un nouvel état (l'original n'est pas modifié).
 * Les cartes ratées (note 1) reviennent dans la même séance ou après 10 minutes.
 */
export function review(state, grade, now = Date.now(), opts = {}) {
  const rr = opts.requestRetention || 0.9;
  const maxDays = opts.maxDays || 365;
  const s0 = state && state.reps ? state : null;
  let stability, difficulty, lapses = s0 ? s0.lapses || 0 : 0;
  if (!s0) {
    stability = initStability(grade);
    difficulty = initDifficulty(grade);
  } else {
    const elapsed = (now - (s0.last || now)) / DAY;
    const r = retrievability(elapsed, s0.stability);
    difficulty = nextDifficulty(s0.difficulty, grade);
    if (grade === 1) { stability = stabilityAfterFailure(s0.difficulty, s0.stability, r); lapses += 1; }
    else stability = stabilityAfterSuccess(s0.difficulty, s0.stability, r, grade);
  }
  stability = Math.max(0.1, stability);
  let due;
  if (grade === 1) due = now + 10 * 60000;
  else due = now + intervalFor(stability, rr, maxDays) * DAY;
  return {
    due, stability, difficulty, lapses,
    reps: (s0 ? s0.reps : 0) + 1,
    last: now,
    state: grade === 1 ? 'relearning' : 'review',
  };
}

/** Prévisualise l'intervalle (en jours, ou minutes si < 1 j) pour chaque note. */
export function preview(state, now = Date.now(), opts = {}) {
  const out = {};
  for (const g of [1, 2, 3, 4]) {
    const n = review(state, g, now, opts);
    const ms = n.due - now;
    out[g] = ms < DAY ? `${Math.round(ms / 60000)} min` : `${Math.round(ms / DAY)} j`;
  }
  return out;
}
