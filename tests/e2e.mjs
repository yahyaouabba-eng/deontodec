// Scénario complet dans Chromium (émulation d'un écran d'iPhone, ce n'est pas un vrai iPhone).
// Usage : node tests/e2e.mjs  (serveur local sur BASE, paquet personnel dans PACK, facultatif)
import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(import.meta.url); const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/'; const PACK = process.env.PACK; const OUT = process.env.OUT || 'tests/out';
fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, cond, info = '') => { results.push({ name, ok: !!cond, info }); console.log((cond ? '✓ ' : '✗ ') + name + (info ? ' — ' + info : '')); };
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
const pg = await ctx.newPage(); const errs = [];
pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
const shot = n => pg.screenshot({ path: `${OUT}/${n}.png` });
const wait = ms => pg.waitForTimeout(ms);

await pg.goto(BASE); await wait(1200);
ok('Accueil affiché sans compte (synchro non configurée)', await pg.locator('text=Objectif du jour').count());
if (PACK) {
  const n = await pg.evaluate(async t => (await (await import('./js/content.js')).importPackFile(t)).items.length, fs.readFileSync(PACK, 'utf8'));
  ok('Import du paquet personnel', n > 300, n + ' questions');
}
await pg.goto(BASE + '#/'); await wait(500); await shot('01-accueil');

// --- Séance de 5 minutes : répondre à tout
await pg.click('[data-dur="5"]'); await wait(300);
await pg.click('#start'); await wait(500); await shot('02-seance-q1');
let steps = 0;
for (let i = 0; i < 40; i++) {
  const route = await pg.evaluate(() => location.hash);
  if (route.startsWith('#/bilan')) break;
  if (await pg.locator('.opt[data-l]').count()) {
    await pg.locator('.opt[data-l]').first().click(); await wait(120);
    try { await pg.locator('[data-c="sur"]').click({ timeout: 4000 }); } catch (e) { await shot('xx-sur-' + i); console.log(await pg.evaluate(() => [location.hash, innerHeight, JSON.stringify(document.querySelector('[data-c="sur"]')?.getBoundingClientRect()), document.querySelector('#dock').getBoundingClientRect().bottom])); throw new Error('clic Sûr impossible'); }
    await wait(250);
    if (steps === 0) await shot('03-qcm-correction');
    if (await pg.locator('.modal').count()) { await pg.locator('.modal button').first().click(); await wait(150); }
    await pg.keyboard.press('Enter'); await wait(250);
  } else if (await pg.locator('#flipbtn, .flip').count()) {
    await pg.keyboard.press('Space'); await wait(250);
    if (steps < 3) await shot('04-carte-' + steps);
    await pg.keyboard.press('3'); await wait(250);
  } else if (await pg.locator('textarea').count()) {
    await pg.fill('textarea', 'Réponse de test'); await pg.keyboard.press('Enter'); await wait(250);
    const tg = pg.locator('.tg'); if (await tg.count()) await tg.first().click();
    await pg.keyboard.press('Enter'); await wait(250);
  } else { await shot('xx-bloque-' + i); break; }
  if (await pg.locator('.modal').count()) { await pg.locator('.modal button').first().click(); await wait(150); }
  steps++;
}
await wait(400); await shot('05-bilan');
ok('Séance menée jusqu\'au bilan', (await pg.evaluate(() => location.hash)).startsWith('#/bilan'), steps + ' exercices');
const st = await pg.evaluate(async () => { const E = await import('./js/engine.js'); return { log: E.S.log.length, cards: E.S.cards.size, xp: E.xp(), errors: E.S.errors.size }; });
ok('Réponses enregistrées (journal, cartes FSRS)', st.log >= steps && st.cards > 0, JSON.stringify(st));
await pg.click('#end'); await wait(400);

// --- Persistance : rechargement
await pg.reload(); await wait(1200);
const st2 = await pg.evaluate(async () => { const E = await import('./js/engine.js'); return E.S.log.length; });
ok('Progression conservée après rechargement (IndexedDB)', st2 === st.log, `${st2} réponses`);

// --- Examen blanc QCM (sujet scellé nov. 2026)
await pg.goto(BASE + '#/examen'); await wait(500); await shot('06-examen-accueil');
await pg.click('[data-exam="S-2026N"]'); await wait(500); await shot('07-examen-run');
for (let i = 0; i < 20; i++) {
  if (await pg.locator('.opt[data-l]').count()) await pg.locator('.opt[data-l]').nth(i % 4).click();
  await wait(80);
  if (await pg.locator('#nxt').count()) { await pg.click('#nxt'); await wait(120); }
}
pg.once('dialog', d => d.accept());
await pg.click('#fin'); await wait(600);
if ((await pg.evaluate(() => location.hash)).startsWith('#/examen-run')) { // questions rédigées à auto-évaluer
  for (let i = 0; i < 20 && (await pg.locator('#gn').count()); i++) { await pg.click('#gn'); await wait(150); }
}
await wait(500); await shot('08-examen-resultat');
const ex = await pg.evaluate(async () => { const E = await import('./js/engine.js'); const x = E.S.exams[0]; return x && { note: x.note, kind: x.kind, max: x.max, pts: x.pts }; });
ok('Examen blanc noté et enregistré', ex && ex.max === 20, JSON.stringify(ex));

// --- Jeu EC ou CAC
await pg.goto(BASE + '#/jeu?type=eccac'); await wait(400); await shot('09-jeu-eccac');
for (let i = 0; i < 3; i++) { await pg.keyboard.press(i % 2 ? 'ArrowRight' : 'ArrowLeft'); await wait(350); }
ok('Jeu EC ou CAC jouable au clavier', (await pg.evaluate(async () => (await import('./js/engine.js')).S.log.filter(l => l.mode === 'jeu').length)) >= 1);

// --- Pages de suivi
for (const r of ['parcours', 'notion/N-EC-INSCRIPTION', 'question/Q-2018N-13', 'annales', 'erreurs', 'progres', 'carte', 'reglages', 'menu']) { await pg.goto(BASE + '#/' + r); await wait(350); await shot('10-' + r.replace(/[\/?=]/g, '_')); }

// --- Hors ligne : rechargement sans réseau après la première visite
await pg.goto(BASE); await wait(800);
await pg.evaluate(() => navigator.serviceWorker.ready); await wait(500);
await pg.reload(); await wait(800);
await ctx.setOffline(true);
await pg.reload(); await wait(1500);
const offline = await pg.evaluate(() => ({ txt: document.body.innerText.slice(0, 60), items: document.querySelector('#main').innerText.length }));
ok('Réouverture hors ligne (service worker)', offline.items > 200, offline.txt.replace(/\s+/g, ' '));
await pg.goto(BASE + '#/parcours'); await wait(600);
ok('Navigation hors ligne', (await pg.locator('.station').count()) > 5);
await ctx.setOffline(false);

// --- Bureau
const pg2 = await (await b.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
await pg2.goto(BASE); await wait(1200); await pg2.screenshot({ path: `${OUT}/20-bureau-accueil.png` });
ok('Barre latérale bureau visible ≥ 900 px', await pg2.locator('#side .nav').count() > 5);

ok('Aucune erreur JavaScript', !errs.length, errs.slice(0, 5).join(' | '));
fs.writeFileSync(`${OUT}/resultats.json`, JSON.stringify({ date: new Date().toISOString(), results, errs }, null, 1));
await b.close();
process.exit(results.every(r => r.ok) ? 0 : 1);
