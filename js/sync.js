// Comptes et synchronisation (Supabase, offre gratuite). Aucune bibliothèque externe : appels HTTP directs.
// Connexion : e-mail + code à 6 chiffres (pas de lien magique : sur iPhone, l'app installée et Safari ne partagent pas leur session).
// Les données restent d'abord locales (IndexedDB) ; la synchro pousse/tire les lignes modifiées, la plus récente gagne.
import * as db from './db.js';
import { CONFIG } from './config.js';

const LS_CFG = 'deca.supabase', LS_AUTH = 'deca.auth';
let syncing = false; const subs = new Set();
export const status = { state: 'local', last: null, error: null, pending: 0 };
const emit = () => subs.forEach(f => f(status));
export const onStatus = f => { subs.add(f); return () => subs.delete(f); };

export function config() {
  try { const c = JSON.parse(localStorage.getItem(LS_CFG) || 'null'); if (c && c.url && c.anonKey) return c; } catch (e) { /* */ }
  return CONFIG.supabaseUrl && CONFIG.supabaseAnonKey ? { url: CONFIG.supabaseUrl, anonKey: CONFIG.supabaseAnonKey } : null;
}
export function setConfig(url, anonKey) {
  if (!url) { localStorage.removeItem(LS_CFG); return; }
  localStorage.setItem(LS_CFG, JSON.stringify({ url: url.replace(/\/+$/, ''), anonKey: anonKey.trim() }));
}
export const enabled = () => !!config();

export function auth() { try { return JSON.parse(localStorage.getItem(LS_AUTH) || 'null'); } catch (e) { return null; } }
function setAuth(a) { if (a) localStorage.setItem(LS_AUTH, JSON.stringify(a)); else localStorage.removeItem(LS_AUTH); }
export const user = () => auth()?.user || null;

async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
  const c = config(); if (!c) throw new Error('Synchronisation non configurée.');
  const r = await fetch(c.url + path, {
    method, headers: { apikey: c.anonKey, 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token || c.anonKey), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text(); let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
  if (!r.ok) {
    const msg = (data && (data.msg || data.message || data.error_description || data.error)) || r.statusText;
    const err = new Error(typeof msg === 'string' ? msg : 'Erreur serveur'); err.status = r.status; throw err;
  }
  return data;
}

export async function sendCode(email) {
  await call('/auth/v1/otp', { method: 'POST', body: { email: email.trim().toLowerCase(), create_user: true } });
}

export async function verifyCode(email, code) {
  const d = await call('/auth/v1/verify', { method: 'POST', body: { type: 'email', email: email.trim().toLowerCase(), token: code.trim() } });
  setAuth({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user: { id: d.user.id, email: d.user.email } });
  return user();
}

async function token() {
  const a = auth(); if (!a) throw new Error('Non connecté.');
  if (Date.now() < a.expires_at - 60000) return a.access_token;
  const d = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: a.refresh_token } });
  setAuth({ ...a, access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000 });
  return d.access_token;
}

export async function logout() {
  try { await call('/auth/v1/logout', { method: 'POST', token: await token() }); } catch (e) { /* hors ligne : on déconnecte localement */ }
  setAuth(null); status.state = 'local'; emit();
}

/** Synchronise : pousse les lignes locales modifiées, puis récupère celles modifiées ailleurs. */
export async function syncNow() {
  if (!enabled() || !user() || syncing) return status;
  if (!navigator.onLine) { status.state = 'offline'; emit(); return status; }
  syncing = true; status.state = 'syncing'; emit();
  try {
    const tk = await token();
    const dirty = await db.dirtyRows();
    for (let i = 0; i < dirty.length; i += 400) {
      const chunk = dirty.slice(i, i + 400);
      const rows = chunk.map(({ store, row }) => { const v = { ...row }; delete v.dirty; return { store, id: String(row.id), value: v, updated_at: row.updated_at || Date.now() }; });
      await call('/rest/v1/user_data?on_conflict=user_id,store,id', { method: 'POST', token: tk, body: rows, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      await db.markClean(chunk);
    }
    const since = Number(await db.kvGet('sync.pulled', 0)) || 0;
    let maxT = since, got = 0;
    for (let page = 0; page < 50; page++) {
      const rows = await call(`/rest/v1/user_data?select=store,id,value,updated_at&updated_at=gt.${maxT}&order=updated_at.asc&limit=1000`, { token: tk });
      for (const r of rows) {
        const cur = await db.get(r.store, r.id);
        if (!cur || (cur.updated_at || 0) < r.updated_at) { await db.put(r.store, { ...r.value, updated_at: r.updated_at }, true); got++; }
        maxT = Math.max(maxT, r.updated_at);
      }
      if (rows.length < 1000) break;
    }
    await db.put('kv', { id: 'sync.pulled', value: maxT, updated_at: 0 }, true);
    status.state = 'ok'; status.last = Date.now(); status.error = null; status.pulled = got; status.pushed = dirty.length;
  } catch (e) {
    status.state = 'error'; status.error = e.message;
  } finally { syncing = false; emit(); }
  return status;
}

// ---- Paquet personnel dans l'espace privé du compte (pour le retrouver sur l'autre appareil) ----
export async function uploadPack(pack) {
  const tk = await token();
  await call('/rest/v1/user_packs?on_conflict=user_id,id', { method: 'POST', token: tk, body: [{ id: pack.pack.id, data: pack, updated_at: Date.now() }], headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
}
export async function listRemotePacks() {
  const tk = await token();
  return call('/rest/v1/user_packs?select=id,updated_at', { token: tk });
}
export async function downloadPack(id) {
  const tk = await token();
  const r = await call(`/rest/v1/user_packs?select=data&id=eq.${encodeURIComponent(id)}`, { token: tk });
  return r[0]?.data;
}

// ---- Profil et invitations ----
export async function profile() {
  const tk = await token();
  const r = await call('/rest/v1/profiles?select=user_id,display_name,role', { token: tk });
  return r.find(p => p.user_id === user().id) || null;
}
export async function invite(email) {
  const tk = await token();
  await call('/rest/v1/invitations', { method: 'POST', token: tk, body: { email: email.trim().toLowerCase() }, headers: { Prefer: 'return=minimal' } });
}
export async function invitations() {
  const tk = await token();
  return call('/rest/v1/invitations?select=email,created_at,accepted_at&order=created_at.desc', { token: tk });
}

let timer = null;
export function startAuto() {
  stopAuto();
  timer = setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60000);
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}
export function stopAuto() { if (timer) clearInterval(timer); timer = null; }
