'use strict';
/* Test helpers: a real Postgres engine (PGlite) loaded with the Supabase-like bootstrap and the real
   schema.sql, plus a function that calls a public RPC the way PostgREST does (as a role, with JWT claims). */
const fs = require('fs');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');

async function makeDb() {
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(__dirname, 'bootstrap.sql'), 'utf8'));
  await db.exec(fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8'));
  return db;
}

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

async function signature(db, fn) {
  const r = await db.query(
    `select a.name, format_type(a.t, null) as type
       from pg_proc p, unnest(p.proargnames, string_to_array(p.proargtypes::text, ' ')::oid[]) as a(name, t)
      where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [fn]).catch(() => ({ rows: [] }));
  return r.rows;
}

/* Run as `uid` (a signed-in user) or anonymously (uid null). Returns {status, body}. */
async function rpc(db, uid, fn, args = {}) {
  const sig = await signature(db, fn);
  const parts = sig.filter((a) => a.name in args).map((a) =>
    a.type === 'jsonb' ? `${a.name} := ($1::jsonb -> ${q(a.name)})`
                       : `${a.name} := (($1::jsonb) ->> ${q(a.name)})::${a.type}`);
  const claims = JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' });
  try {
    let out;
    await db.transaction(async (tx) => {
      await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
      const r = await tx.query(`select public.${fn}(${parts.join(', ')}) as r`, parts.length ? [JSON.stringify(args)] : []);
      out = r.rows[0] && r.rows[0].r;
    });
    return { status: 200, body: out };
  } catch (e) {
    const code = String(e.code || '');
    let status = 400;
    if (/^PT\d{3}$/.test(code)) status = +code.slice(2);
    else if (code === '42501') status = uid ? 403 : 401;
    else if (code === '42883') status = 404;
    return { status, body: { code, message: e.message } };
  }
}

async function addUser(db, email, name) {
  const r = await db.query(`insert into auth.users(email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [email, JSON.stringify(name ? { name } : {})]);
  return r.rows[0].id;
}

module.exports = { makeDb, rpc, addUser, signature };
