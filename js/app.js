// DéontoDEC — point d'entrée : démarrage, compte, routage, coquille (barre latérale / barre d'onglets).
import * as db from './db.js';
import * as content from './content.js';
import * as E from './engine.js';
import * as sync from './sync.js';
import { icon, $, toast } from './ui.js';
import * as home from './views/home.js';
import * as play from './views/play.js';
import * as learn from './views/learn.js';
import * as prog from './views/progress.js';
import * as admin from './views/admin.js';
import * as feed from './views/feed.js';

export const app = { route: '', params: {}, user: null, cleanup: null };

const ROUTES = {
  '': home.home, flux: feed.flux, seance: play.sessionIntro, jouer: play.player, parcours: learn.parcours, chapitre: learn.chapitre,
  notion: learn.notion, question: learn.question, annales: learn.annales, session: learn.sessionView, erreurs: learn.erreurs,
  examen: play.examHome, 'examen-run': play.examRun, 'examen-res': play.examResult, jeu: play.game, bilan: play.bilan,
  progres: prog.progres, carte: prog.carte, carriere: prog.carriere, stats: prog.stats,
  menu: menuView, base: admin.base, compte: admin.compte, reglages: admin.reglages, connexion: admin.connexion,
};
const IMMERSIVE = new Set(['flux', 'jouer', 'examen-run', 'jeu', 'bilan', 'connexion']);
const NAV = [['sep', 'Réviser'], ['', 'Accueil', 'home'], ['flux', 'Défilement express', 'cards'], ['parcours', 'Parcours', 'path'], ['erreurs', 'Carnet d\'erreurs', 'err'],
  ['sep', 'S\'évaluer'], ['annales', 'Annales', 'book'], ['examen', 'Examen blanc', 'timer'],
  ['sep', 'Suivre'], ['progres', 'Progrès', 'chart'], ['carte', 'Carte de maîtrise', 'grid'], ['carriere', 'Carrière et défis', 'trophy'],
  ['sep', 'Gérer'], ['base', 'Base pédagogique', 'db'], ['compte', 'Compte et synchro', 'user'], ['reglages', 'Réglages', 'gear']];
const TABS = [['', 'Accueil', 'home'], ['parcours', 'Parcours', 'path'], null, ['annales', 'Annales', 'book'], ['menu', 'Plus', 'menu']];

export function go(route, params) {
  const q = params ? '?' + new URLSearchParams(params).toString() : '';
  location.hash = '#/' + route + q;
}
export function applyTheme() {
  const t = E.S.settings.theme || localStorage.getItem('deca.theme') || 'auto';
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.classList.toggle('reduce-motion', E.S.settings.animations === false);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0D1420' : '#F6F3EC');
}

async function menuView() {
  const html = `<div class="h1 serif" style="margin:6px 0 12px">Menu</div>${NAV.map(n => n[0] === 'sep' ? `<div class="k" style="margin:14px 4px 6px">${n[1]}</div>` : `<button class="card tap row" style="width:100%;text-align:left;margin-bottom:6px;padding:12px 14px" data-go="${n[0]}"><span style="width:22px;height:22px;display:inline-block">${icon(n[2], 1.9)}</span><span class="grow" style="font-weight:600">${n[1]}</span><span class="s">›</span></button>`).join('')}
    <div class="s center" style="margin-top:12px" id="menusync"></div>`;
  return { html, mount: root => { const el = root.querySelector('#menusync'); const u = sync.user(); el.textContent = u ? 'Connecté : ' + u.email : 'Mode local (sans compte)'; } };
}

function shell(route) {
  const errs = [...E.S.errors.values()].filter(e => !e.resolved).length;
  const navRoute = route === 'chapitre' || route === 'notion' ? 'parcours' : route === 'session' || route === 'question' ? 'annales' : route === 'examen-res' ? 'examen' : route;
  const tabRoute = ['', 'parcours', 'annales'].includes(navRoute) ? navRoute : 'menu';
  $('#side').innerHTML = `<div class="brand"><div class="logo">DD</div><div><div class="serif" style="font-weight:700;font-size:17px">DéontoDEC</div><div class="s">Épreuve 1 · Déontologie</div></div></div>
    <button class="revbtn" data-go="seance">${icon('play')} Réviser maintenant</button>
    ${NAV.map(n => n[0] === 'sep' ? `<div class="sep">${n[1]}</div>` : `<button class="nav ${navRoute === n[0] ? 'on' : ''}" data-go="${n[0]}">${icon(n[2], 1.9)}${n[1]}${n[0] === 'erreurs' && errs ? `<span class="cnt">${errs}</span>` : ''}</button>`).join('')}
    <div style="flex:1"></div><div class="mini s" id="sidesync"></div>`;
  $('#tabbar').innerHTML = TABS.map(t => t ? `<button class="tab ${tabRoute === t[0] ? 'on' : ''}" data-go="${t[0]}">${icon(t[2], tabRoute === t[0] ? 2.4 : 1.8)}${t[1]}</button>`
    : `<button class="tab fab" data-go="seance" aria-label="Réviser"><div class="dot">${icon('play')}</div><span>Réviser</span></button>`).join('');
  renderSyncBadge();
}
function renderSyncBadge() {
  const el = $('#sidesync'); if (!el) return;
  const st = sync.status; const u = sync.user();
  el.innerHTML = u ? `<b>${st.state === 'ok' ? '● Synchronisé' : st.state === 'syncing' ? '↻ Synchronisation…' : st.state === 'error' ? '⚠ Synchro en échec' : st.state === 'offline' ? '○ Hors ligne' : '● Connecté'}</b><br>${u.email}`
    : 'Mode local (sans compte)<br>Sauvegarde : Compte > Exporter';
}

async function render() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [route, qs] = raw.split('?');
  const parts = route.split('/'); const name = parts[0] || '';
  const params = Object.fromEntries(new URLSearchParams(qs || '')); if (parts[1]) params.id = decodeURIComponent(parts.slice(1).join('/'));
  if (!app.user && name !== 'connexion' && sync.enabled() && !localStorage.getItem('deca.mode')) return go('connexion');
  const view = ROUTES[name] || home.home;
  if (app.cleanup) { try { app.cleanup(); } catch (e) { /* */ } app.cleanup = null; }
  app.route = name; app.params = params;
  document.body.classList.toggle('immersive', IMMERSIVE.has(name));
  shell(name);
  const main = $('#main');
  try {
    const out = await view(params);
    main.innerHTML = out.bare ? out.html : `<div class="view">${out.html}</div>`;
    window.scrollTo(0, 0);
    if (out.mount) app.cleanup = out.mount(main) || null;
    document.body.classList.toggle('has-dock', !!out.dock);
    if (out.dock) { $('#dock').innerHTML = `<div class="dock-in">${out.dock}</div>`; $('#dock').hidden = false; } else { $('#dock').hidden = true; $('#dock').innerHTML = ''; }
    if (out.mountDock) out.mountDock($('#dock'));
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><div class="h3">Un problème est survenu</div><p class="p">${String(e.message || e)}</p><button class="btn small sec" data-go="">Retour à l'accueil</button></div>`;
  }
}

export async function refresh() { await E.loadState(); render(); }
export function rerender() { render(); }

export async function startUser(u) {
  app.user = u;
  await db.open(u ? 'deca-' + u.id : 'deca-local');
  await content.load();
  await E.loadState();
  applyTheme();
  if (u && sync.enabled()) {
    sync.startAuto();
    sync.syncNow().then(async st => { if (st.pulled) { await content.load(); await E.loadState(); render(); } });
  }
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (b) { e.preventDefault(); const r = b.dataset.go; const p = b.dataset.params ? JSON.parse(b.dataset.params) : null; go(r, p); }
});
window.addEventListener('hashchange', render);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
sync.onStatus(renderSyncBadge);
db.onChange(() => { /* les vues relisent l'état au rendu */ });

(async function boot() {
  applyTheme();
  const u = sync.enabled() ? sync.user() : null;
  await startUser(u);
  db.requestPersist();
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Mise à jour disponible : rouvrez l\'application pour l\'appliquer.', 5000); });
      });
    }).catch(() => {});
  }
})();
