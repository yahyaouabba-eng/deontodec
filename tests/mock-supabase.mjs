// Faux serveur Supabase (GoTrue + PostgREST, sous-ensemble utilisé par js/sync.js) pour tester la synchronisation
// sans compte réel. Code de connexion accepté : 123456. Ce n'est PAS un test du vrai service Supabase.
import http from 'http';
const users = new Map(); const data = new Map(); const packs = new Map(); const tokens = new Map();
let seq = 0; const uid = email => { if (!users.has(email)) users.set(email, '00000000-0000-0000-0000-' + String(++seq).padStart(12, '0')); return users.get(email); };
export function start(port = 54400) {
  const srv = http.createServer(async (req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let body = ''; for await (const c of req) body += c; body = body ? JSON.parse(body) : null;
    const u = new URL(req.url, 'http://x'); const send = (code, obj) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
    const who = () => tokens.get((req.headers.authorization || '').replace('Bearer ', ''));
    if (u.pathname === '/auth/v1/otp') return send(200, {});
    if (u.pathname === '/auth/v1/verify') {
      if (body.token !== '123456') return send(403, { msg: 'Token has expired or is invalid' });
      const id = uid(body.email); const at = 'at-' + Math.random(); tokens.set(at, id);
      return send(200, { access_token: at, refresh_token: 'rt-' + id, expires_in: 3600, user: { id, email: body.email } });
    }
    if (u.pathname === '/auth/v1/token') { const id = body.refresh_token.slice(3); const at = 'at-' + Math.random(); tokens.set(at, id); return send(200, { access_token: at, refresh_token: body.refresh_token, expires_in: 3600 }); }
    if (u.pathname === '/auth/v1/logout') return send(204);
    const me = who(); if (!me) return send(401, { message: 'JWT invalide' });
    if (u.pathname === '/rest/v1/user_data') {
      if (req.method === 'POST') { for (const r of body) data.set(`${me}|${r.store}|${r.id}`, { ...r, user_id: me }); return send(201); }
      const gt = Number((u.searchParams.get('updated_at') || 'gt.0').slice(3)); const lim = Number(u.searchParams.get('limit') || 1000);
      const rows = [...data.values()].filter(r => r.user_id === me && r.updated_at > gt).sort((a, b) => a.updated_at - b.updated_at).slice(0, lim);
      return send(200, rows.map(({ store, id, value, updated_at }) => ({ store, id, value, updated_at })));
    }
    if (u.pathname === '/rest/v1/user_packs') {
      if (req.method === 'POST') { for (const r of body) packs.set(`${me}|${r.id}`, { ...r, user_id: me }); return send(201); }
      const idf = u.searchParams.get('id'); const rows = [...packs.values()].filter(p => p.user_id === me && (!idf || 'eq.' + p.id === idf));
      return send(200, u.searchParams.get('select') === 'data' ? rows.map(p => ({ data: p.data })) : rows.map(p => ({ id: p.id, updated_at: p.updated_at })));
    }
    if (u.pathname === '/rest/v1/profiles') return send(200, [{ user_id: me, display_name: 'test', role: me.endsWith('1') ? 'admin' : 'membre' }]);
    if (u.pathname === '/rest/v1/invitations') return send(200, []);
    send(404, { message: 'inconnu' });
  });
  return new Promise(r => srv.listen(port, () => r(srv)));
}
