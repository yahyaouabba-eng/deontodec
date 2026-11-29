// Synchronisation entre deux « appareils » (deux navigateurs Chromium isolés) via le faux serveur Supabase.
import { createRequire } from 'module'; import fs from 'fs'; import { start } from './mock-supabase.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/'; const PACK = process.env.PACK;
const out = []; const t = (n, c, i = '') => { out.push({ name: n, ok: !!c, info: String(i) }); console.log((c ? '✓ ' : '✗ ') + n + (i ? ' — ' + i : '')); };
const PORT = +(process.env.MOCK_PORT || 54400); const srv = await start(PORT); const b = await chromium.launch();
async function device(name) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } }); const pg = await ctx.newPage();
  await pg.addInitScript(port => localStorage.setItem('deca.supabase', JSON.stringify({ url: 'http://localhost:' + port, anonKey: 'cle-anon-de-test-0000000000' })), PORT);
  await pg.goto(BASE); await pg.waitForTimeout(1000);
  return pg;
}
async function login(pg, email) {
  t('Sans session : écran de connexion', (await pg.evaluate(() => location.hash)).startsWith('#/connexion'));
  await pg.fill('#email', email); await pg.click('#send'); await pg.waitForTimeout(500);
  await pg.fill('#code', '000000'); await pg.click('#verify'); await pg.waitForTimeout(500);
  t('Code erroné refusé', (await pg.evaluate(() => location.hash)).startsWith('#/connexion'));
  await pg.fill('#code', '123456'); await pg.click('#verify'); await pg.waitForTimeout(1500);
  t('Code correct : connecté', await pg.evaluate(() => JSON.parse(localStorage.getItem('deca.auth') || 'null')?.user?.email), email);
}
const A = await device('A'); await login(A, 'oba@test.fr');
if (PACK) {
  await A.evaluate(async txt => { const c = await import('./js/content.js'); await c.importPackFile(txt); }, fs.readFileSync(PACK, 'utf8'));
  await A.evaluate(async () => { const db = await import('./js/db.js'); const s = await import('./js/sync.js'); await s.uploadPack((await db.get('packs', 'personnel-annales')).data); });
}
await A.evaluate(async () => { const E = await import('./js/engine.js'); const { C } = await import('./js/content.js');
  const its = [...C.items.values()].filter(i => (i.options || []).some(o => o.correct)).slice(0, 5);
  for (const it of its) await E.record(it, { mode: 'qcm', grade: 3, correct: true, certainty: 'sur' });
  await E.saveSettings({ name: 'OBA', dailyMinutes: 15 }); });
const sa = await A.evaluate(async () => { const s = await import('./js/sync.js'); return await s.syncNow(); });
t('Appareil A : envoi', sa.state === 'ok' && sa.pushed >= 11, `${sa.pushed} lignes envoyées`);
const B = await device('B'); await login(B, 'oba@test.fr');
await B.waitForTimeout(1500);
const sb = await B.evaluate(async () => { const E = await import('./js/engine.js'); const { C } = await import('./js/content.js'); return { log: E.S.log.length, name: E.S.settings.name, mins: E.S.settings.dailyMinutes, items: C.items.size }; });
t('Appareil B : progression récupérée', sb.log === 5 && sb.name === 'OBA' && sb.mins === 15, JSON.stringify(sb));
if (PACK) t('Appareil B : paquet personnel installé depuis l\'espace privé', sb.items > 400, sb.items + ' questions');
// Modification concurrente : la plus récente gagne
await B.evaluate(async () => { const E = await import('./js/engine.js'); await E.saveSettings({ dailyMinutes: 30 }); (await import('./js/sync.js')).syncNow(); });
await B.waitForTimeout(800);
await A.evaluate(async () => { const s = await import('./js/sync.js'); await s.syncNow(); const E = await import('./js/engine.js'); await E.loadState(); });
t('Réglage modifié sur B visible sur A', (await A.evaluate(async () => (await import('./js/engine.js')).S.settings.dailyMinutes)) === 30);
// Compte différent : isolé
const C2 = await device('C'); await login(C2, 'ami@test.fr'); await C2.waitForTimeout(1000);
t('Autre compte : progression séparée', (await C2.evaluate(async () => (await import('./js/engine.js')).S.log.length)) === 0);
t('Base locale distincte par compte', (await C2.evaluate(async () => (await import('./js/db.js')).currentName())) !== (await A.evaluate(async () => (await import('./js/db.js')).currentName())));
fs.mkdirSync('tests/out', { recursive: true }); fs.writeFileSync('tests/out/sync.json', JSON.stringify(out, null, 1));
await b.close(); srv.close(); const f = out.filter(r => !r.ok).length; console.log(`\n${out.length - f} / ${out.length} réussis`); process.exit(f ? 1 : 0);
