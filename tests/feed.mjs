// Défilement express : glisser (geste tactile simulé), répondre, revenir, comptage. iPhone 13 émulé dans Chromium.
import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(import.meta.url); const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/'; const PACK = process.env.PACK; const OUT = process.env.OUT || 'tests/out';
fs.mkdirSync(OUT, { recursive: true });
const out = []; const t = (n, c, i = '') => { out.push({ name: n, ok: !!c, info: String(i) }); console.log((c ? '✓ ' : '✗ ') + n + (i ? ' — ' + i : '')); };
const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }); const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(BASE); await pg.waitForTimeout(1000);
if (PACK) await pg.evaluate(async txt => { await (await import('./js/content.js')).importPackFile(txt); }, fs.readFileSync(PACK, 'utf8'));
const cdp = await ctx.newCDPSession(pg);
// Geste tactile réel (toucher, glisser, relâcher) : dy < 0 = doigt vers le haut = question suivante.
const swipe = async dy => {
  const y0 = dy < 0 ? 560 : 140;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 360, y: y0 }] });
  for (let k = 1; k <= 10; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 360, y: y0 + dy * k / 10 * 0.8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(900);
};
const cur = () => pg.evaluate(() => { const f = document.querySelector('#feed'); return Math.round(f.scrollTop / f.clientHeight); });
const logN = () => pg.evaluate(async () => (await import('./js/engine.js')).S.log.filter(l => l.session === 'flux').length);

await pg.goto(BASE + '#/flux'); await pg.waitForTimeout(800);
const info = await pg.evaluate(async () => { const fm = await import('./js/views/feed.js'); const { C } = await import('./js/content.js'); const E = await import('./js/engine.js');
  const short = E.trainable().filter(fm.isShort); return { short: short.length, all: E.trainable().length, slides: document.querySelectorAll('.slide').length, types: [...new Set(short.map(i => i.type))] }; });
t('Défilement ouvert, questions courtes seulement', info.slides > 5 && info.short < info.all, JSON.stringify(info));
await pg.screenshot({ path: `${OUT}/feed-1.png` });
t('Une question par écran (hauteur = écran)', await pg.evaluate(() => Math.abs(document.querySelector('.slide').getBoundingClientRect().height - innerHeight) < 2));

// 1. Glisser vers le haut sans répondre : rien n'est compté
await swipe(-500); const i1 = await cur();
t('Glisser vers le haut : question suivante', i1 === 1, 'écran ' + i1);
t('Passer sans répondre ne compte pas', (await logN()) === 0);
// 2. Répondre sur l'écran courant (QCM) ou afficher la correction
const answered = await pg.evaluate(() => { const s = document.querySelector('.slide[data-k="1"]'); const o = s.querySelector('[data-l]'); if (o) { o.click(); return 'qcm'; } const r = s.querySelector('[data-reveal]'); if (r) { r.click(); return 'carte'; } return 'piege'; });
await pg.waitForTimeout(400);
if (answered === 'carte') { await pg.click('.slide[data-k="1"] [data-g="3"]'); await pg.waitForTimeout(300); }
await pg.screenshot({ path: `${OUT}/feed-2-reponse.png` });
t('Réponse donnée : comptée dans la progression', answered === 'piege' || (await logN()) === 1, answered);
// 3. Revenir en arrière puis revenir : pas de double comptage
await swipe(-500); await swipe(500); await swipe(500);
t('Glisser vers le bas : retour en arrière', (await cur()) === 0, 'écran ' + await cur());
await swipe(-500);
const st = await pg.evaluate(() => !!document.querySelector('.slide[data-k="1"] .toastres, .slide[data-k="1"] .opt.good'));
t('Question déjà répondue : correction conservée, pas de 2e comptage', (answered === 'piege' || st) && (await logN()) === (answered === 'piege' ? 0 : 1));
// 4. Afficher la correction sans répondre : compte comme « à revoir »
let k = await cur();
for (let n = 0; n < 12; n++) { await swipe(-500); k = await cur(); if (await pg.evaluate(k => !!document.querySelector(`.slide[data-k="${k}"] [data-reveal]`), k)) break; }
const before = await logN();
const what = await pg.evaluate(k => { const s = document.querySelector(`.slide[data-k="${k}"]`); const r = s.querySelector('[data-reveal]'); if (r) { r.click(); return s.querySelector('[data-l]') ? 'qcm' : 'carte'; } return 'autre'; }, k);
await pg.waitForTimeout(400);
if (what === 'carte') { await swipe(-500); await pg.waitForTimeout(300); }
t('Correction affichée (sans répondre) puis passage : comptée', what !== 'autre' && (await logN()) === before + 1, `${what}, ${await logN()} comptées`);
// 5. Chargement continu
for (let n = 0; n < 24; n++) await pg.keyboard.press('ArrowDown'), await pg.waitForTimeout(260);
const slides = await pg.evaluate(() => document.querySelectorAll('.slide').length);
t('Suite chargée en continu (clavier ↓ sur ordinateur)', slides > 25, slides + ' écrans chargés');
// 6. Filtre « Chiffres »
await pg.goto(BASE + '#/flux?kind=chiffres'); await pg.waitForTimeout(700);
t('Filtre « Chiffres et délais »', await pg.evaluate(() => [...document.querySelectorAll('.slide')].slice(0, 10).every(s => s.querySelector('.chip.brass'))));
await pg.screenshot({ path: `${OUT}/feed-3-chiffres.png` });
// 7. Couche ludique : série, XP, palier, objectif
await pg.goto(BASE + '#/flux?nouveau=1'); await pg.waitForTimeout(800);
let banners = [];
pg.on('console', () => {});
for (let n = 0, done = 0; n < 40 && done < 10; n++) {
  const k = await cur();
  const r = await pg.evaluate(async k => { const s = document.querySelector(`.slide[data-k="${k}"]`); if (!s || !s.querySelector('[data-l]:not([disabled])')) return 0;
    const { C } = await import('./js/content.js'); const fm = await import('./js/views/feed.js');
    const id = [...C.items.values()].find(i => i.enonce && s.querySelector('.serif')?.textContent === i.enonce && (i.options || []).some(o => o.correct));
    if (!id || id.type === 'qcm_multi') return 0; s.querySelector(`[data-l="${id.options.find(o => o.correct).lettre}"]`).click(); return 1; }, k);
  if (r) { done++; await pg.waitForTimeout(450); const b = await pg.evaluate(() => [...document.querySelectorAll('.feedbanner .big')].map(x => x.textContent)); banners.push(...b); if (done === 1) await pg.screenshot({ path: `${OUT}/feed-4-juste.png` }); }
  await swipe(-500);
}
await pg.waitForTimeout(900); banners.push(...await pg.evaluate(() => [...document.querySelectorAll('.feedbanner .big')].map(x => x.textContent)));
const hud = await pg.evaluate(() => ({ streak: document.querySelector('#streak').textContent, goal: document.querySelector('#goal').style.width, fc: document.querySelector('#fc').textContent }));
t('Série de bonnes réponses et XP affichés', /🔥 10/.test(hud.streak) && /\+20 XP/.test(hud.fc), JSON.stringify(hud));
t('Annonces de série, record et palier', banners.some(b => /5 d'affilée|Record/.test(b)) && banners.some(b => /Palier 10/.test(b)), [...new Set(banners)].join(' | '));
t('Barre d\'objectif (20 questions) à mi-parcours', hud.goal === '50%', hud.goal);
t('Record de série enregistré dans les réglages', (await pg.evaluate(async () => (await import('./js/engine.js')).S.settings.feedBest)) >= 10);
t('Aucune erreur JavaScript', !errs.length, errs.join(' | '));
fs.writeFileSync(`${OUT}/feed.json`, JSON.stringify(out, null, 1));
await b.close(); const f = out.filter(r => !r.ok).length; console.log(`\n${out.length - f} / ${out.length} réussis`); process.exit(f ? 1 : 0);
