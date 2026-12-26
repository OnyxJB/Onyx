'use strict';
/* Local stand-ins for the two things ONYX talks to, so the whole app can be tested without internet:
   - shim: pretends to be Supabase. Sign-up, sign-in, tokens that expire, and the /rest/v1/rpc/<fn> calls,
     which run the REAL schema.sql functions inside Postgres under the caller's role and JWT claims.
   - site: pretends to be a static host (Cloudflare Pages, Netlify, GitHub Pages). It serves the app files with
     the security headers from _headers, including the Content-Security-Policy, and can serve under a sub-path. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { makeDb, rpc } = require('./pg');

const ROOT = path.join(__dirname, '..');
const b64 = (b) => Buffer.from(b).toString('base64url');

function listen(server) {
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res(server.address().port)));
}

async function startShim(opts = {}) {
  const db = opts.db || await makeDb();
  const anonKey = opts.anonKey || 'test-anon-key-' + 'x'.repeat(30);
  const secret = crypto.randomBytes(32);
  const users = new Map();      // email -> {id, hash, meta}
  const byId = new Map();
  const refresh = new Map();    // token -> {uid, sid}
  const stats = { rpc: {}, auth: {}, anonRpc: 0 };

  const sign = (claims) => {
    const h = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64(JSON.stringify(claims));
    return `${h}.${p}.${crypto.createHmac('sha256', secret).update(h + '.' + p).digest('base64url')}`;
  };
  const verify = (tok) => {
    const [h, p, s] = String(tok).split('.');
    if (!s) return { err: 'invalid' };
    const want = crypto.createHmac('sha256', secret).update(h + '.' + p).digest('base64url');
    if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return { err: 'invalid' };
    const c = JSON.parse(Buffer.from(p, 'base64url').toString());
    if (c.exp * 1000 < Date.now()) return { err: 'expired' };
    return { claims: c };
  };
  const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
  const session = (u, sid) => {
    const ttl = opts.ttl || 3600, now = Math.floor(Date.now() / 1000), exp = now + ttl;
    const rt = crypto.randomBytes(12).toString('hex');
    refresh.set(rt, { uid: u.id, sid });
    return {
      access_token: sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, iat: now, exp, session_id: sid }),
      token_type: 'bearer', expires_in: ttl, expires_at: exp, refresh_token: rt,
      user: { id: u.id, email: u.email, user_metadata: u.meta },
    };
  };

  const send = (res, status, body, extra = {}) => {
    const data = body === undefined || status === 204 ? '' : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*', ...extra });
    res.end(data);
  };
  const readBody = (req) => new Promise((resolve) => {
    let s = ''; req.on('data', (c) => { s += c; });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { resolve(null); } });
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, prefer', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Max-Age': '600' });
      return res.end();
    }
    if (opts.down) return send(res, 503, { message: 'service unavailable' });
    if (req.headers.apikey !== anonKey) return send(res, 401, { message: 'No API key found in request', hint: 'No `apikey` request header or url param was found.' });
    const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
    if (body === null) return send(res, 400, { code: 400, error_code: 'bad_json', msg: 'Could not parse request body as JSON' });
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const p = url.pathname;
    const count = (k) => { stats.auth[k] = (stats.auth[k] || 0) + 1; };

    try {
      if (p === '/auth/v1/signup' && req.method === 'POST') {
        count('signup');
        const email = String(body.email || '').toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return send(res, 400, { code: 400, error_code: 'email_address_invalid', msg: `Email address "${email}" is invalid` });
        if (String(body.password || '').length < 6) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
        if (users.has(email)) return send(res, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
        const meta = body.data && typeof body.data === 'object' ? body.data : {};
        const r = await db.query('insert into auth.users(email, raw_user_meta_data) values ($1, $2::jsonb) returning id', [email, JSON.stringify(meta)]);
        const salt = crypto.randomBytes(8).toString('hex');
        const u = { id: r.rows[0].id, email, meta, salt, hash: hashPw(body.password, salt) };
        users.set(email, u); byId.set(u.id, u);
        if (opts.confirmEmail) return send(res, 200, { id: u.id, email, user_metadata: meta, confirmation_sent_at: new Date().toISOString() });
        return send(res, 200, session(u, crypto.randomUUID()));
      }
      if (p === '/auth/v1/token' && req.method === 'POST') {
        const gt = url.searchParams.get('grant_type');
        count('token:' + gt);
        if (gt === 'password') {
          const u = users.get(String(body.email || '').toLowerCase());
          if (!u || u.hash !== hashPw(String(body.password || ''), u.salt)) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
          return send(res, 200, session(u, crypto.randomUUID()));
        }
        if (gt === 'refresh_token') {
          const rt = refresh.get(body.refresh_token);
          if (!rt) return send(res, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
          refresh.delete(body.refresh_token);
          return send(res, 200, session(byId.get(rt.uid), rt.sid));
        }
        return send(res, 400, { code: 400, error_code: 'validation_failed', msg: 'unsupported grant_type' });
      }
      if (p === '/auth/v1/user') {
        const v = bearer ? verify(bearer[1]) : { err: 'none' };
        if (v.err) return send(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' });
        const u = byId.get(v.claims.sub);
        if (req.method === 'GET') return send(res, 200, { id: u.id, email: u.email, user_metadata: u.meta });
        if (req.method === 'PUT') {
          count('update-user');
          if (body.password) {
            if (String(body.password).length < 6) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
            if (hashPw(body.password, u.salt) === u.hash) return send(res, 422, { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' });
            u.hash = hashPw(body.password, u.salt);
          }
          return send(res, 200, { id: u.id, email: u.email, user_metadata: u.meta });
        }
      }
      if (p === '/auth/v1/logout' && req.method === 'POST') {
        count('logout:' + url.searchParams.get('scope'));
        const v = bearer ? verify(bearer[1]) : { err: 'none' };
        if (!v.err) for (const [k, r] of refresh) if (r.sid === v.claims.session_id) refresh.delete(k);
        return send(res, 204);
      }
      const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(p);
      if (m && req.method === 'POST') {
        let uid = null;
        if (bearer && bearer[1] !== anonKey) {
          const v = verify(bearer[1]);
          if (v.err === 'expired') return send(res, 401, { code: 'PGRST303', details: null, hint: null, message: 'JWT expired' });
          if (v.err) return send(res, 401, { code: 'PGRST301', details: null, hint: null, message: 'JWT invalid' });
          uid = v.claims.sub;
        }
        stats.rpc[m[1]] = (stats.rpc[m[1]] || 0) + 1;
        if (!uid) stats.anonRpc++;
        const r = await rpc(db, uid, m[1], body);
        if (r.status === 404 && /does not exist/.test(r.body.message || '')) return send(res, 404, { code: 'PGRST202', message: 'Could not find the function public.' + m[1], details: null, hint: null });
        return send(res, r.status, r.body);
      }
      return send(res, 404, { message: 'not found' });
    } catch (e) {
      console.error('shim error', e);
      return send(res, 500, { message: String(e.message || e) });
    }
  });
  const port = await listen(server);
  return {
    db, port, anonKey, url: 'http://127.0.0.1:' + port, stats, opts,
    close: () => new Promise((r) => server.close(() => r())),
    users,
  };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

/* base: the sub-path the site is served under, e.g. '/onyx/' (GitHub Pages project sites do this) */
async function startSite(shim, { base = '/', placeholder = false } = {}) {
  const headersFile = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  const globalBlock = headersFile.split(/\n\s*\n/)[0].split('\n').slice(1).map((l) => l.trim()).filter(Boolean);
  const csp = (h) => h.replace('https://*.supabase.co', shim.url);
  const config = placeholder ? "window.ONYX_CONFIG={SUPABASE_URL:'https://YOUR-PROJECT.supabase.co',SUPABASE_ANON_KEY:'YOUR_PUBLISHABLE_KEY'};" : `window.ONYX_CONFIG={SUPABASE_URL:${JSON.stringify(shim.url)},SUPABASE_ANON_KEY:${JSON.stringify(shim.anonKey)},VAPID_PUBLIC_KEY:"BEexyx9kud1o4Rzb2A8CD4czl0test"};`;
  const hits = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    hits.push(p);
    if (!p.startsWith(base)) { res.writeHead(404); return res.end('outside base'); }
    p = p.slice(base.length);
    if (p === '' || p.endsWith('/')) p += 'index.html';
    if (/^(test|supabase|node_modules)\//.test(p) || p.startsWith('.') || p === 'package.json' || p === 'package-lock.json') { res.writeHead(404); return res.end('no'); }
    const h = { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' };
    globalBlock.forEach((l) => { const i = l.indexOf(':'); h[l.slice(0, i).trim()] = csp(l.slice(i + 1).trim()); });
    if (p === 'config.js') { res.writeHead(200, h); return res.end(config); }
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, h); return res.end('not found'); }
    res.writeHead(200, h); res.end(fs.readFileSync(file));
  });
  const port = await listen(server);
  return { port, url: 'http://127.0.0.1:' + port + base, origin: 'http://127.0.0.1:' + port, hits, close: () => new Promise((r) => server.close(() => r())) };
}

module.exports = { startShim, startSite };
