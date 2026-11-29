// Stockage local (IndexedDB). Une base par compte : « deca-local » hors connexion, « deca-<id> » par utilisateur.
const STORES = ['kv', 'cards', 'log', 'errors', 'exams', 'packs'];
const SYNCED = ['kv', 'cards', 'log', 'errors', 'exams']; // les paquets ne passent pas par la synchro des lignes
let db = null, dbName = null;
const listeners = new Set();

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function req(r) {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export async function open(name = 'deca-local') {
  if (db && dbName === name) return db;
  if (db) db.close();
  dbName = name;
  db = await new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) {
        const os = d.createObjectStore(s, { keyPath: 'id' });
        if (s !== 'packs') os.createIndex('updated_at', 'updated_at');
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return db;
}

export const currentName = () => dbName;
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };

function tx(store, mode = 'readonly') { return db.transaction(store, mode).objectStore(store); }

export async function get(store, id) { return req(tx(store).get(id)); }
export async function all(store) { return req(tx(store).getAll()); }

/** Écrit une ligne. `fromSync` évite de la marquer « à pousser ». */
export async function put(store, row, fromSync = false) {
  if (store !== 'packs' && !fromSync) { row.updated_at = Date.now(); row.dirty = 1; }
  await req(tx(store, 'readwrite').put(row));
  if (!fromSync) listeners.forEach(f => f(store, row));
  return row;
}

export async function putMany(store, rows, fromSync = false) {
  const t = db.transaction(store, 'readwrite'); const os = t.objectStore(store);
  for (const r of rows) {
    if (store !== 'packs' && !fromSync) { r.updated_at = Date.now(); r.dirty = 1; }
    os.put(r);
  }
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
}

export async function del(store, id) { await req(tx(store, 'readwrite').delete(id)); }
export async function clear(store) { await req(tx(store, 'readwrite').clear()); }

export async function kvGet(key, def = null) { const r = await get('kv', key); return r ? r.value : def; }
export async function kvSet(key, value) { return put('kv', { id: key, value }); }

export async function dirtyRows() {
  const out = [];
  for (const s of SYNCED) for (const r of await all(s)) if (r.dirty) out.push({ store: s, row: r });
  return out;
}

export async function markClean(items) {
  for (const { store, row } of items) {
    const cur = await get(store, row.id);
    if (cur && cur.updated_at === row.updated_at) { delete cur.dirty; await req(tx(store, 'readwrite').put(cur)); }
  }
}

/** Export complet (sauvegarde). Les paquets importés sont inclus à part, sur demande. */
export async function exportAll(includePacks = false) {
  const out = { app: 'DéontoDEC', format: 1, exported_at: new Date().toISOString(), db: dbName, data: {} };
  for (const s of SYNCED) out.data[s] = await all(s);
  if (includePacks) out.data.packs = await all('packs');
  return out;
}

/** Restauration : fusion ligne à ligne, la version la plus récente gagne. */
export async function importAll(dump) {
  if (!dump || !['DéontoDEC', 'DEC Academy'].includes(dump.app)) throw new Error('Fichier de sauvegarde non reconnu.');
  let n = 0;
  for (const s of Object.keys(dump.data || {})) {
    if (!STORES.includes(s)) continue;
    for (const r of dump.data[s]) {
      const cur = s === 'packs' ? null : await get(s, r.id);
      if (!cur || (r.updated_at || 0) > (cur.updated_at || 0)) {
        await req(tx(s, 'readwrite').put({ ...r, dirty: s === 'packs' ? undefined : 1 })); n++;
      }
    }
  }
  listeners.forEach(f => f('*'));
  return n;
}

export async function requestPersist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* ignoré */ }
  return false;
}
