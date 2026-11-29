// Parcourt toutes les routes et relève les erreurs de console.
import { createRequire } from 'module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const PACK = process.env.PACK;
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const pg = await ctx.newPage(); const errs = [];
pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${m.type()}] ${m.text()}`); });
pg.on('pageerror', e => errs.push('[pageerror] ' + e.message));
await pg.goto(BASE); await pg.waitForTimeout(1200);
if (PACK) {
  const fs = await import('fs'); const txt = fs.readFileSync(PACK, 'utf8');
  const n = await pg.evaluate(async t => { const m = await import('./js/content.js'); const p = await m.importPackFile(t); return p.items.length; }, txt);
  console.log('pack importé', n);
}
const routes = ['', 'parcours', 'parcours?part=CAC', 'chapitre/P-A4', 'notion/N-EC-INSCRIPTION', 'question/QN-EC-INSCRIPTION-1', 'question/Q-2018N-13', 'question/Q-2026N-3', 'annales', 'annales?v=themes', 'session/S-2018N', 'erreurs', 'examen', 'progres', 'carte', 'carriere', 'stats', 'base', 'compte', 'reglages', 'connexion', 'menu', 'seance', 'jeu?type=eccac', 'jeu?type=chrono'];
for (const r of routes) {
  await pg.goto(BASE + '#/' + r); await pg.waitForTimeout(350);
  const t = await pg.evaluate(() => document.querySelector('#main').innerText.slice(0, 90).replace(/\s+/g, ' '));
  const bad = /Un problème est survenu/.test(t);
  console.log((bad ? 'ÉCHEC ' : 'ok    ') + (r || '(accueil)').padEnd(30), '|', t);
}
console.log(errs.length ? errs.join('\n') : 'aucune erreur console');
await b.close();
