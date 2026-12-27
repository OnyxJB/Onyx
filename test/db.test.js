'use strict';
/* Tests the real schema.sql in a real Postgres engine: privacy, crews, history, and API surface. */
const { makeDb, rpc, addUser } = require('./pg');

let pass = 0, fail = 0;
const ok = (cond, msg, extra) => { if (cond) { pass++; } else { fail++; console.log('  FAIL: ' + msg, extra === undefined ? '' : JSON.stringify(extra)); } };
const section = (s) => console.log('\n' + s);

module.exports = async function run() {
  const db = await makeDb();
  const alice = await addUser(db, 'alice@example.com', 'Alice');
  const bob = await addUser(db, 'bob@example.com', 'Bob');
  const carol = await addUser(db, 'carol@example.com', 'Carol');
  const dave = await addUser(db, 'dave@example.com', null);

  section('profile and names');
  let r = await rpc(db, alice, 'me');
  ok(r.status === 200 && r.body.user.name === 'Alice' && r.body.user.email === 'alice@example.com', 'me() uses signup name', r);
  r = await rpc(db, dave, 'me');
  ok(r.body.user.name === 'dave', 'name falls back to email prefix', r.body);
  r = await rpc(db, alice, 'set_profile', { p_name: '  Ali   Cat\u0007  ' });
  ok(r.status === 200 && r.body.user.name === 'Ali Cat', 'set_profile cleans spaces and control characters', r.body);
  r = await rpc(db, alice, 'set_profile', { p_name: '   ' });
  ok(r.status === 400, 'empty name rejected', r);
  r = await rpc(db, alice, 'set_profile', { p_name: 'A'.repeat(60) });
  ok(r.body.user.name.length === 24, 'name capped at 24');
  await rpc(db, alice, 'set_profile', { p_name: 'Alice' });

  section('signed-out access');
  r = await rpc(db, null, 'me');
  ok(r.status === 401 || r.status === 403, 'anon cannot call me()', r);
  r = await rpc(db, null, 'get_docs');
  ok(r.status === 401 || r.status === 403, 'anon cannot read docs', r);
  r = await rpc(db, null, 'put_docs', { p_docs: [] });
  ok(r.status === 401 || r.status === 403, 'anon cannot write docs', r);
  r = await rpc(db, null, 'crew_board', { p_id: '00000000-0000-0000-0000-000000000000' });
  ok(r.status === 401 || r.status === 403, 'anon cannot read crews', r);

  section('private data');
  r = await rpc(db, alice, 'put_docs', { p_docs: [
    { col: 'workouts', id: 'w1', body: { id: 'w1', name: 'Push', exercises: [{ sets: [{ kg: 100, reps: 5 }] }] } },
    { col: 'exercises', id: 'x1', body: { id: 'x1', name: 'Alice custom lift' } },
    { col: 'meta', id: 'settings', body: { rest: 120 } },
  ] });
  ok(r.status === 200, 'alice saves three docs', r);
  r = await rpc(db, alice, 'get_docs');
  ok(r.body.docs.length === 3 && r.body.more === false, 'alice reads her three docs', r.body);
  ok(r.body.docs.every((d) => /Z$/.test(d.ts)), 'timestamps are ISO strings');
  r = await rpc(db, bob, 'get_docs');
  ok(r.body.docs.length === 0, 'bob sees none of alice\'s data', r.body);
  await rpc(db, bob, 'put_docs', { p_docs: [{ col: 'workouts', id: 'w1', body: { id: 'w1', name: 'Bob legs' } }] });
  r = await rpc(db, alice, 'get_docs');
  const aw = r.body.docs.find((d) => d.col === 'workouts' && d.id === 'w1');
  ok(aw.body.name === 'Push', 'bob writing the same id does not touch alice\'s copy', aw);
  r = await rpc(db, bob, 'get_docs');
  ok(r.body.docs.length === 1 && r.body.docs[0].body.name === 'Bob legs', 'bob has his own copy');

  section('validation');
  r = await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'secrets', id: 'a', body: {} }] });
  ok(r.status === 400, 'unknown collection rejected', r);
  r = await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'workouts', id: 'bad id!', body: {} }] });
  ok(r.status === 400, 'bad id rejected', r);
  r = await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'workouts', id: 'a', body: [1] }] });
  ok(r.status === 400, 'non-object body rejected', r);
  r = await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'workouts', id: 'big', body: { x: 'y'.repeat(260000) } }] });
  ok(r.status === 413, 'oversized body rejected', r.status);
  r = await rpc(db, alice, 'put_docs', { p_docs: 'nope' });
  ok(r.status === 400, 'non-array rejected');
  r = await rpc(db, alice, 'put_docs', { p_docs: Array.from({ length: 51 }, (_, i) => ({ col: 'meta', id: 'm' + i, body: {} })) });
  ok(r.status === 400, 'more than 50 docs per call rejected');

  section('history is kept, nothing is lost');
  const hist = async () => (await db.query(`select count(*)::int n from onyx.doc_history where user_id = $1 and col = 'workouts' and id = 'w1'`, [alice])).rows[0].n;
  ok(await hist() === 0, 'no history before the first overwrite');
  await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'workouts', id: 'w1', body: { id: 'w1', name: 'Push', exercises: [{ sets: [{ kg: 105, reps: 5 }] }] } }] });
  ok(await hist() === 1, 'first overwrite keeps the earlier version');
  const old = (await db.query(`select body from onyx.doc_history where user_id = $1 and id = 'w1'`, [alice])).rows[0].body;
  ok(old.exercises[0].sets[0].kg === 100, 'the saved earlier version is the original', old);
  await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'workouts', id: 'w1', body: { id: 'w1', name: 'Push', exercises: [{ sets: [{ kg: 110, reps: 5 }] }] } }] });
  ok(await hist() === 1, 'rapid autosaves do not flood history (10 minute throttle)');
  await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'workouts', id: 'w1', body: { _del: true } }] });
  ok(await hist() === 2, 'a removal always keeps the version it replaced');
  r = await rpc(db, alice, 'get_docs');
  const tomb = r.body.docs.find((d) => d.id === 'w1' && d.col === 'workouts');
  ok(tomb && tomb.body._del === true, 'removal is stored as a tombstone, not a delete');
  await db.exec(`update onyx.doc_history set saved_at = now() - interval '1 hour'`);
  await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'workouts', id: 'w1', body: { id: 'w1', name: 'Push restored' } }] });
  ok(await hist() === 3, 'after 10 minutes the next overwrite is kept again');
  await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'meta', id: 'settings', body: { rest: 90 } }, { col: 'meta', id: 'settings', body: { rest: 60 } }] });
  const mh = (await db.query(`select count(*)::int n from onyx.doc_history where col = 'meta'`)).rows[0].n;
  ok(mh === 0, 'meta and pbs do not write history');

  section('unchanged saves do not bump the sync clock');
  r = await rpc(db, alice, 'get_docs');
  const t0 = r.body.docs.find((d) => d.col === 'exercises').ts;
  await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'exercises', id: 'x1', body: { id: 'x1', name: 'Alice custom lift' } }] });
  r = await rpc(db, alice, 'get_docs');
  ok(r.body.docs.find((d) => d.col === 'exercises').ts === t0, 'identical save leaves ts alone');

  section('incremental sync and paging');
  const many = Array.from({ length: 30 }, (_, i) => ({ col: 'pbs', id: 'p' + String(i).padStart(2, '0'), body: { i } }));
  await rpc(db, alice, 'put_docs', { p_docs: many });
  const seen = [];
  let cur = {};
  for (let guard = 0; guard < 20; guard++) {
    r = await rpc(db, alice, 'get_docs', { ...cur, p_limit: 7 });
    r.body.docs.forEach((d) => seen.push(d.col + '/' + d.id));
    if (!r.body.more) break;
    const last = r.body.docs[r.body.docs.length - 1];
    cur = { p_ts: last.ts, p_col: last.col, p_id: last.id };
  }
  ok(new Set(seen).size === seen.length, 'paging returns no duplicates', seen.length);
  const total = (await db.query(`select count(*)::int n from onyx.docs where user_id = $1`, [alice])).rows[0].n;
  ok(seen.length === total, 'paging returns every row exactly once', { seen: seen.length, total });
  // Space the rows one minute apart (trigger paused so the test can set the clock), then test deltas.
  await db.exec(`alter table onyx.docs disable trigger docs_touch;
    update onyx.docs d set updated_at = now() - (x.rn * interval '1 minute')
      from (select user_id, col, id, row_number() over (order by col, id) rn from onyx.docs) x
     where d.user_id = x.user_id and d.col = x.col and d.id = x.id;
    alter table onyx.docs enable trigger docs_touch;`);
  r = await rpc(db, alice, 'get_docs');
  const cursor = r.body.docs[r.body.docs.length - 1].ts;
  ok(r.body.docs.every((d, i, arr) => i === 0 || arr[i - 1].ts <= d.ts), 'results come oldest change first');
  r = await rpc(db, alice, 'get_docs', { p_ts: cursor });
  ok(r.body.docs.length === 1 && r.body.docs[0].ts === cursor, 'delta with nothing new repeats only the newest item (safe overlap)', r.body.docs.length);
  await rpc(db, alice, 'put_docs', { p_docs: [{ col: 'pbs', id: 'p00', body: { i: 'changed' } }] });
  r = await rpc(db, alice, 'get_docs', { p_ts: cursor });
  ok(r.body.docs.some((d) => d.id === 'p00' && d.body.i === 'changed') && r.body.docs.length <= 2, 'delta returns the changed item', r.body.docs.map((d) => d.id));
  r = await rpc(db, alice, 'get_docs', { p_ts: '2020-01-01T00:00:00Z' });
  ok(r.body.docs.length === total, 'an old cursor returns everything');

  section('crews');
  r = await rpc(db, alice, 'create_crew', { p_name: '  Iron   Club ' });
  ok(r.status === 200 && r.body.crews.length === 1 && r.body.crews[0].name === 'Iron Club', 'alice creates a crew', r);
  const crew = r.body.crews[0];
  ok(/^[A-HJ-NP-Z2-9]{8}$/.test(crew.code) && crew.owner === true && crew.members === 1, 'code format, owner flag, one member', crew);
  r = await rpc(db, null, 'invite_info', { p_code: crew.code.toLowerCase() });
  ok(r.status === 200 && r.body.name === 'Iron Club' && r.body.by === 'Alice' && r.body.members === 1, 'anyone can read invite info (name, count, inviter only)', r.body);
  ok(Object.keys(r.body).sort().join() === 'by,members,name', 'invite info exposes nothing else', Object.keys(r.body));
  r = await rpc(db, null, 'invite_info', { p_code: 'ZZZZZZZZ' });
  ok(r.status === 404, 'bad code gives 404', r);
  r = await rpc(db, bob, 'join_crew', { p_code: ' ' + crew.code.slice(0, 4) + '-' + crew.code.slice(4).toLowerCase() });
  ok(r.status === 200 && r.body.id === crew.id && r.body.crews[0].members === 2 && r.body.crews[0].owner === false, 'bob joins with a messy code', r.body);
  r = await rpc(db, bob, 'join_crew', { p_code: crew.code });
  ok(r.status === 200 && r.body.crews[0].members === 2, 'joining twice is harmless');
  r = await rpc(db, carol, 'join_crew', { p_code: 'NOPE' });
  ok(r.status === 404, 'join with wrong code is 404', r);

  section('crew leaderboard and privacy');
  r = await rpc(db, alice, 'post_summary', { p: {
    wk: '2026-12-07', target: 4, workouts: 12, weekN: 3, weekVol: 20500.4, total: 120000, streak: 5, lastDay: '2026-12-09',
    lifts: { squat: 180.26, bench: 120, deadlift: 220, ohp: 70, hack: 999, __proto__: { x: 1 } },
    pbs: [{ n: 'Squat', t: '180 kg', d: '2026-12-09', secret: 'no' }, 1, null, { n: 'a' }, { n: 'b' }, { n: 'c' }],
    live: { name: 'Push', ex: 'Bench', sets: 4, ts: 1790000000000, notes: 'private' },
    email: 'alice@example.com', workoutsList: [{ big: 'no' }],
  } });
  ok(r.status === 200, 'alice posts a summary', r);
  const row = (await db.query(`select summary from onyx.board where user_id = $1`, [alice])).rows[0].summary;
  ok(!('email' in row) && !('workoutsList' in row), 'unlisted fields are dropped', Object.keys(row));
  ok(!('hack' in row.lifts) && row.lifts.squat === 180.3, 'lifts whitelisted and rounded', row.lifts);
  ok(row.pbs.length === 4 && !('secret' in row.pbs[0]), 'at most four PBs, extras stripped', row.pbs);
  ok(!('notes' in row.live) && row.live.sets === 4 && row.live.ts === 1790000000000, 'live block cleaned', row.live);
  await rpc(db, alice, 'post_summary', { p: { weekVol: 'abc', streak: -5, total: 1e99, target: 99, lifts: 'x', pbs: 'x', live: 'x' } });
  const bad = (await db.query(`select summary from onyx.board where user_id = $1`, [alice])).rows[0].summary;
  ok(bad.weekVol === 0 && bad.streak === 0 && bad.total === 10000000000 && bad.target === 14 && bad.live === null && bad.pbs.length === 0,
    'junk numbers and types are clamped', bad);
  r = await rpc(db, alice, 'post_summary', { p: 'x' });
  ok(r.status === 400, 'non-object summary rejected');
  await rpc(db, alice, 'post_summary', { p: { wk: '2026-12-07', weekVol: 20500, weekN: 3, streak: 5, lifts: { squat: 180 }, live: { name: 'Push', ex: 'Bench', sets: 4, ts: 1790000000000 } } });
  await rpc(db, bob, 'post_summary', { p: { wk: '2026-12-07', weekVol: 15000, weekN: 2, streak: 2, lifts: { bench: 100 } } });
  r = await rpc(db, bob, 'crew_board', { p_id: crew.id });
  ok(r.status === 200 && r.body.members.length === 2, 'bob sees both members', r.body);
  const a = r.body.members.find((m) => m.id === alice);
  ok(a.name === 'Alice' && a.summary.weekVol === 20500 && a.summary.live.ex === 'Bench', 'bob sees alice\'s summary and live status', a);
  ok(JSON.stringify(r.body).indexOf('alice@example.com') < 0, 'no email addresses in the board', null);
  ok(JSON.stringify(r.body).indexOf('Push restored') < 0 && JSON.stringify(r.body).indexOf('"workouts":[') < 0, 'no workout data in the board');
  r = await rpc(db, carol, 'crew_board', { p_id: crew.id });
  ok(r.status === 404, 'a non-member cannot read the crew', r);
  r = await rpc(db, dave, 'leave_crew', { p_id: crew.id });
  ok(r.status === 404, 'a non-member cannot leave (or probe) a crew', r);
  r = await rpc(db, carol, 'remove_member', { p_crew: crew.id, p_user: bob });
  ok(r.status === 403, 'a non-owner cannot remove members', r);
  r = await rpc(db, bob, 'remove_member', { p_crew: crew.id, p_user: alice });
  ok(r.status === 403, 'a member cannot remove the owner', r);
  r = await rpc(db, alice, 'remove_member', { p_crew: crew.id, p_user: alice });
  ok(r.status === 400, 'owner cannot remove themselves');
  r = await rpc(db, alice, 'remove_member', { p_crew: crew.id, p_user: bob });
  ok(r.status === 200, 'owner removes bob', r);
  r = await rpc(db, bob, 'crew_board', { p_id: crew.id });
  ok(r.status === 404, 'removed member loses access at once', r);
  r = await rpc(db, bob, 'my_crews');
  ok(r.body.crews.length === 0, 'removed member has no crews');
  await rpc(db, bob, 'join_crew', { p_code: crew.code });

  section('leaving and ownership');
  r = await rpc(db, alice, 'leave_crew', { p_id: crew.id });
  ok(r.status === 200 && r.body.crews.length === 0, 'owner leaves', r);
  r = await rpc(db, bob, 'my_crews');
  ok(r.body.crews.length === 1 && r.body.crews[0].owner === true && r.body.crews[0].members === 1, 'ownership passes to bob', r.body);
  r = await rpc(db, bob, 'leave_crew', { p_id: crew.id });
  ok(r.status === 200, 'last member leaves');
  r = await rpc(db, null, 'invite_info', { p_code: crew.code });
  ok(r.status === 404, 'an empty crew is gone and its link stops working');

  section('limits');
  for (let i = 0; i < 10; i++) await rpc(db, carol, 'create_crew', { p_name: 'C' + i });
  r = await rpc(db, carol, 'create_crew', { p_name: 'one too many' });
  ok(r.status === 400 && r.body.message === 'limit', 'ten crews per owner', r);
  r = await rpc(db, carol, 'create_crew', { p_name: ' ' });
  ok(r.status === 400, 'blank crew name rejected');
  const cc = (await rpc(db, carol, 'my_crews')).body.crews[0];
  for (let i = 0; i < 99; i++) { const u = await addUser(db, `u${i}@x.com`, 'U' + i); await rpc(db, u, 'join_crew', { p_code: cc.code }); }
  r = await rpc(db, dave, 'join_crew', { p_code: cc.code });
  ok(r.status === 400 && r.body.message === 'full', 'a crew holds at most 100 people', r);

  section('shared sessions and comments');
  const erin = await addUser(db, 'erin@example.com', 'Erin');
  r = await rpc(db, dave, 'create_crew', { p_name: 'Lifters' });
  const crew2 = r.body.crews[0];
  await rpc(db, alice, 'join_crew', { p_code: crew2.code });
  await rpc(db, bob, 'join_crew', { p_code: crew2.code });
  const sess = { name: 'Push day', type: 'strength', durationSec: 3600, notes: 'felt strong',
    exercises: [{ name: 'Barbell Bench Press', muscle: 'chest', sets: [{ w: 100, r: 5 }, { w: 100, r: 4 }] }] };
  r = await rpc(db, null, 'share_sessions', { p: [] });
  ok(r.status === 401 || r.status === 403, 'anon cannot share');
  r = await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_a1', day: '2026-12-01', body: sess }] });
  ok(r.status === 200, 'alice shares a session', r);
  r = await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_a1', day: 'nonsense', body: sess }] });
  ok(r.status === 400, 'bad date rejected', r);
  r = await rpc(db, alice, 'share_sessions', { p: [{ wid: 'bad id!', day: '2026-12-01', body: sess }] });
  ok(r.status === 400, 'bad id rejected', r);
  r = await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_big', day: '2026-12-01', body: { x: 'y'.repeat(41000) } }] });
  ok(r.status === 413, 'huge session rejected', r);
  r = await rpc(db, alice, 'share_sessions', { p: Array.from({ length: 31 }, (_, i) => ({ wid: 'w' + i, day: '2026-12-01', body: {} })) });
  ok(r.status === 400, 'too many at once rejected', r);
  r = await rpc(db, bob, 'crew_feed', { p_crew: crew2.id });
  ok(r.status === 200 && r.body.items.length === 1 && r.body.items[0].name === 'Alice' && r.body.items[0].exercises === 1 && !r.body.items[0].body.exercises, 'bob sees the feed without the exercise list', r.body);
  r = await rpc(db, erin, 'crew_feed', { p_crew: crew2.id });
  ok(r.status === 404, 'a non-member cannot read the feed', r);
  r = await rpc(db, bob, 'get_shared', { p_owner: alice, p_wid: 'w_a1' });
  ok(r.status === 200 && r.body.body.exercises[0].sets[0].w === 100 && r.body.mine === false, 'bob opens the full session', r);
  r = await rpc(db, erin, 'get_shared', { p_owner: alice, p_wid: 'w_a1' });
  ok(r.status === 404, 'a stranger cannot open a session', r);
  r = await rpc(db, bob, 'get_shared', { p_owner: alice, p_wid: 'nope' });
  ok(r.status === 404, 'missing session is 404', r);
  r = await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_a1', p_text: '  Big bench!  ' });
  ok(r.status === 200 && r.body.comments.length === 1 && r.body.comments[0].text === 'Big bench!' && r.body.comments[0].name === 'Bob' && r.body.comments[0].mine === true, 'bob comments', r);
  r = await rpc(db, erin, 'add_comment', { p_owner: alice, p_wid: 'w_a1', p_text: 'hi' });
  ok(r.status === 404, 'a stranger cannot comment', r);
  r = await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_a1', p_text: '   ' });
  ok(r.status === 400, 'blank comment rejected', r);
  r = await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_a1', p_text: 'z'.repeat(700) });
  ok(r.status === 200 && r.body.comments[1].text.length === 500, 'long comment capped at 500', r);
  r = await rpc(db, alice, 'my_activity');
  ok(r.status === 200 && r.body.count === 2 && r.body.items[0].name === 'Bob' && r.body.items[0].title === 'Push day', 'alice sees comment activity', r.body);
  r = await rpc(db, alice, 'my_activity', { p_since: '2999-01-01T00:00:00Z' });
  ok(r.body.count === 0, 'activity respects since');
  r = await rpc(db, bob, 'my_activity');
  ok(r.body.count === 0, 'bob has no activity on his own comments');
  const cid = (await rpc(db, bob, 'get_shared', { p_owner: alice, p_wid: 'w_a1' })).body.comments[0].id;
  r = await rpc(db, carol, 'delete_comment', { p_id: cid });
  ok(r.status === 404, 'a third person cannot delete a comment', r);
  r = await rpc(db, bob, 'delete_comment', { p_id: cid });
  ok(r.status === 200 && r.body.comments.length === 1, 'author deletes own comment', r);
  const cid2 = r.body.comments[0].id;
  r = await rpc(db, alice, 'delete_comment', { p_id: cid2 });
  ok(r.status === 200 && r.body.comments.length === 0, 'session owner can delete any comment on it', r);
  for (let i = 0; i < 10; i++) await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_a1', p_text: 'spam ' + i });
  r = await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_a1', p_text: 'one more' });
  ok(r.status === 400, 'comment flood is slowed down', r);
  // leaving the crew removes access
  await rpc(db, bob, 'leave_crew', { p_id: crew2.id });
  r = await rpc(db, bob, 'get_shared', { p_owner: alice, p_wid: 'w_a1' });
  ok(r.status === 404, 'after leaving the crew bob can no longer open the session', r);
  await rpc(db, bob, 'join_crew', { p_code: crew2.code });
  // updates and removal
  r = await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_a1', day: '2026-12-01', body: { ...sess, notes: 'edited' } }] });
  r = await rpc(db, bob, 'get_shared', { p_owner: alice, p_wid: 'w_a1' });
  ok(r.body.body.notes === 'edited' && r.body.comments.length === 10, 'editing keeps the comments', r.body.comments.length);
  r = await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_a1', remove: true }] });
  r = await rpc(db, bob, 'crew_feed', { p_crew: crew2.id });
  ok(r.body.items.length === 0, 'unsharing one session removes it from the feed', r.body);
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_a2', day: '2026-12-02', body: sess }, { wid: 'w_a3', day: '2026-12-03', body: { ...sess, type: 'cardio' } }] });
  r = await rpc(db, bob, 'crew_feed', { p_crew: crew2.id, p_limit: 1 });
  ok(r.body.items.length === 1 && r.body.items[0].wid === 'w_a3', 'feed is newest first and paged', r.body);
  r = await rpc(db, bob, 'crew_feed', { p_crew: crew2.id, p_before: '2026-12-03' });
  ok(r.body.items.length === 1 && r.body.items[0].wid === 'w_a2', 'feed continues before a date', r.body);
  r = await rpc(db, alice, 'unshare_all');
  r = await rpc(db, bob, 'crew_feed', { p_crew: crew2.id });
  ok(r.body.items.length === 0, 'stop sharing clears everything');
  r = await rpc(db, alice, 'get_docs');
  ok(r.status === 200, 'private workouts are untouched by sharing');

  section('reactions and profile pictures');
  const jpg = 'data:image/jpeg;base64,' + 'A'.repeat(400);
  r = await rpc(db, alice, 'set_avatar', { p_img: jpg });
  ok(r.status === 200 && r.body.av > 0, 'alice sets a picture', r);
  r = await rpc(db, alice, 'set_avatar', { p_img: 'data:text/html;base64,AAAA' });
  ok(r.status === 400, 'only jpeg or webp pictures are accepted', r);
  r = await rpc(db, alice, 'set_avatar', { p_img: 'data:image/jpeg;base64,' + 'A'.repeat(31000) });
  ok(r.status === 413, 'huge picture rejected', r);
  r = await rpc(db, alice, 'set_avatar', { p_img: 'data:image/jpeg;base64,<script>' });
  ok(r.status === 400, 'picture with odd characters rejected', r);
  r = await rpc(db, bob, 'crew_avatars', { p_crew: crew2.id });
  const aid = Object.keys(r.body.avatars).find((k) => r.body.avatars[k].img === jpg);
  ok(r.status === 200 && aid, 'bob can fetch alice\'s picture', r);
  r = await rpc(db, bob, 'crew_avatars', { p_crew: crew2.id, p_have: { [aid]: r.body.avatars[aid].v } });
  ok(!r.body.avatars[aid], 'unchanged pictures are not sent again');
  r = await rpc(db, erin, 'crew_avatars', { p_crew: crew2.id });
  ok(r.status === 404, 'a stranger cannot fetch crew pictures', r);
  r = await rpc(db, alice, 'me');
  ok(r.body.user.av > 0, 'me includes the picture version');
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_r1', day: '2026-12-05', body: { name: 'Pull day', type: 'strength', exercises: [] } }] });
  r = await rpc(db, bob, 'react', { p_owner: alice, p_wid: 'w_r1', p_kind: 'fire' });
  ok(r.status === 200 && r.body.reactions.fire.n === 1 && r.body.reactions.fire.mine === true, 'bob reacts with fire', r);
  r = await rpc(db, bob, 'react', { p_owner: alice, p_wid: 'w_r1', p_kind: 'beast' });
  r = await rpc(db, alice, 'react', { p_owner: alice, p_wid: 'w_r1', p_kind: 'fire' });
  ok(r.body.reactions.fire.n === 2 && r.body.reactions.beast.n === 1, 'reactions are counted per kind', r.body);
  r = await rpc(db, bob, 'react', { p_owner: alice, p_wid: 'w_r1', p_kind: 'fire' });
  ok(r.body.reactions.fire.n === 1 && r.body.reactions.fire.mine === false, 'tapping again removes the reaction', r.body);
  r = await rpc(db, bob, 'react', { p_owner: alice, p_wid: 'w_r1', p_kind: 'lol' });
  ok(r.status === 400, 'unknown reaction rejected', r);
  r = await rpc(db, erin, 'react', { p_owner: alice, p_wid: 'w_r1', p_kind: 'fire' });
  ok(r.status === 404, 'a stranger cannot react', r);
  r = await rpc(db, bob, 'crew_feed', { p_crew: crew2.id });
  const it = r.body.items.find((x) => x.wid === 'w_r1');
  ok(it && it.reactions.beast.n === 1 && it.av > 0, 'feed carries reactions and picture version', it);
  r = await rpc(db, bob, 'get_shared', { p_owner: alice, p_wid: 'w_r1' });
  ok(r.body.reactions.beast.mine === true, 'session view carries my reactions');
  r = await rpc(db, bob, 'crew_board', { p_id: crew2.id });
  ok(r.body.members.some((m) => m.av > 0), 'leaderboard members carry the picture version');
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_r1', remove: true }] });
  r = await rpc(db, bob, 'get_shared', { p_owner: alice, p_wid: 'w_r1' });
  ok(r.status === 404, 'unsharing removes reactions with the session');
  r = await rpc(db, alice, 'set_avatar', { p_img: '' });
  ok(r.body.av === 0, 'a picture can be removed');

  section('leaderboards');
  r = await rpc(db, alice, 'post_summary', { p: { wk: '2026-12-14', workouts: 5, total: 20000, sets: 60, mins: 300, pbn: 3, bw: 82.46,
    days: [[20440, 1, 4000, 12, 60, 140, 100, 180, 60], [20441, 1, 3000, 10, 50, 0, 0, 0, 0], 'junk', [1, 2]], pbd: [20440, 'x', 20441], lifts: { squat: 140 } } });
  ok(r.status === 200, 'a summary with per-day rows is accepted', r);
  r = await rpc(db, bob, 'crew_board', { p_id: crew2.id });
  const am = r.body.members.find((m) => m.id === alice).summary;
  ok(am.days.length === 3 && am.days[0][2] === 4000 && am.days[0][5] === 140, 'per-day rows are stored', am.days);
  ok(am.pbd.length === 2 && am.pbn === 3 && am.sets === 60 && am.mins === 300 && am.bw === 82.5, 'totals and bodyweight are stored and rounded', am);
  const big = Array.from({ length: 200 }, (_, i) => [i, 1, 1, 1, 1, 1, 1, 1, 1]);
  await rpc(db, alice, 'post_summary', { p: { days: big, pbd: Array.from({ length: 300 }, (_, i) => i), bw: 99999 } });
  r = await rpc(db, bob, 'crew_board', { p_id: crew2.id });
  const bm = r.body.members.find((m) => m.id === alice).summary;
  ok(bm.days.length === 80 && bm.pbd.length === 80 && bm.bw === 500, 'oversized lists and numbers are capped', [bm.days.length, bm.pbd.length, bm.bw]);
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_r2', day: '2026-12-06', body: { name: 'Push day', type: 'strength', exercises: [] } }] });
  await rpc(db, bob, 'react', { p_owner: alice, p_wid: 'w_r2', p_kind: 'fire' });
  await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_r2', p_text: 'Strong work' });
  await rpc(db, alice, 'react', { p_owner: alice, p_wid: 'w_r2', p_kind: 'fire' });
  r = await rpc(db, alice, 'crew_community', { p_crew: crew2.id, p_week: '2020-01-01T00:00:00Z', p_month: '2020-01-01T00:00:00Z' });
  const cb = r.body.community[bob], ca = r.body.community[alice];
  ok(r.status === 200 && cb.ga === 2 && ca.ra === 2, 'support given and received are counted', r.body);
  ok(ca.ga === 0, 'reacting to your own session does not count');
  r = await rpc(db, alice, 'crew_community', { p_crew: crew2.id, p_week: '2999-01-01T00:00:00Z', p_month: '2999-01-01T00:00:00Z' });
  ok(r.body.community[bob].gw === 0 && r.body.community[bob].ga === 2, 'the period windows are respected', r.body);
  r = await rpc(db, erin, 'crew_community', { p_crew: crew2.id, p_week: '2020-01-01T00:00:00Z', p_month: '2020-01-01T00:00:00Z' });
  ok(r.status === 404, 'a stranger cannot read crew community counts', r);
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_r2', remove: true }] });

  section('crew admin, challenges and hall of fame');
  const todayN = Math.floor(Date.now() / 864e5), todayD = new Date().toISOString().slice(0, 10);
  const dayStr = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  r = await rpc(db, bob, 'set_announcement', { p_crew: crew2.id, p_text: 'hi' });
  ok(r.status === 403, 'only the admin can pin an announcement', r);
  r = await rpc(db, dave, 'set_announcement', { p_crew: crew2.id, p_text: 'Leg day Friday, no excuses' });
  r = await rpc(db, bob, 'crew_board', { p_id: crew2.id });
  ok(r.body.crew.announcement === 'Leg day Friday, no excuses' && r.body.crew.approval === false, 'members see the pinned announcement', r.body.crew);
  r = await rpc(db, bob, 'crew_settings', { p_crew: crew2.id, p_name: 'x', p_approval: true });
  ok(r.status === 403, 'only the admin can change crew settings', r);
  r = await rpc(db, dave, 'crew_settings', { p_crew: crew2.id, p_name: 'Iron Crew', p_approval: true });
  ok(r.status === 200 && r.body.crews.some((c) => c.name === 'Iron Crew'), 'admin renames the crew and turns on approval', r);
  const joined = await rpc(db, erin, 'join_crew', { p_code: crew2.code });
  ok(joined.status === 200 && joined.body.pending === true, 'with approval on, joining only sends a request', joined);
  r = await rpc(db, erin, 'crew_board', { p_id: crew2.id });
  ok(r.status === 404, 'a pending member sees nothing of the crew', r);
  r = await rpc(db, bob, 'crew_requests', { p_crew: crew2.id });
  ok(r.status === 403, 'members cannot see join requests');
  r = await rpc(db, dave, 'crew_requests', { p_crew: crew2.id });
  ok(r.body.requests.length === 1 && r.body.requests[0].id === erin, 'admin sees the request', r.body);
  r = await rpc(db, dave, 'crew_board', { p_id: crew2.id });
  ok(r.body.crew.pending === 1, 'the board shows the pending count to the admin');
  r = await rpc(db, bob, 'decide_request', { p_crew: crew2.id, p_user: erin, p_ok: true });
  ok(r.status === 403, 'members cannot approve requests');
  r = await rpc(db, dave, 'decide_request', { p_crew: crew2.id, p_user: erin, p_ok: true });
  r = await rpc(db, erin, 'crew_board', { p_id: crew2.id });
  ok(r.status === 200, 'an approved request becomes a member');
  await rpc(db, erin, 'leave_crew', { p_id: crew2.id });
  await rpc(db, erin, 'join_crew', { p_code: crew2.code });
  r = await rpc(db, dave, 'decide_request', { p_crew: crew2.id, p_user: erin, p_ok: false });
  r = await rpc(db, erin, 'crew_board', { p_id: crew2.id });
  ok(r.status === 404, 'a declined request stays out');
  await rpc(db, dave, 'crew_settings', { p_crew: crew2.id, p_name: 'Iron Crew', p_approval: false });
  const oldCode = crew2.code;
  r = await rpc(db, bob, 'regen_code', { p_crew: crew2.id });
  ok(r.status === 403, 'members cannot regenerate the code');
  r = await rpc(db, dave, 'regen_code', { p_crew: crew2.id });
  const newCode = r.body.crews.find((c) => c.id === crew2.id).code;
  ok(newCode && newCode !== oldCode, 'admin regenerates the invite code', r.body);
  r = await rpc(db, erin, 'join_crew', { p_code: oldCode });
  ok(r.status === 404, 'the old code stops working');
  const img = 'data:image/jpeg;base64,' + 'B'.repeat(300);
  r = await rpc(db, dave, 'set_crew_image', { p_crew: crew2.id, p_img: img });
  ok(r.status === 200 && r.body.imgv > 0, 'admin sets a crew picture', r);
  r = await rpc(db, bob, 'crew_image', { p_crew: crew2.id });
  ok(r.body.img === img, 'members can fetch the crew picture');
  r = await rpc(db, bob, 'set_crew_image', { p_crew: crew2.id, p_img: img });
  ok(r.status === 403, 'members cannot change the crew picture');
  r = await rpc(db, dave, 'set_crew_image', { p_crew: crew2.id, p_img: 'data:text/html;base64,AA' });
  ok(r.status === 400, 'a non-image crew picture is rejected');
  // challenges
  await rpc(db, alice, 'post_summary', { p: { wk: todayD, workouts: 9, total: 90000, streak: 4, lifts: { squat: 150, bench: 100 },
    days: [[todayN - 2, 1, 5000, 10, 40, 150, 0, 0, 0], [todayN - 1, 1, 6000, 12, 50, 0, 100, 0, 0]], pbd: [todayN - 1, todayN - 1] } });
  await rpc(db, bob, 'post_summary', { p: { wk: todayD, workouts: 3, total: 30000, streak: 1, lifts: { squat: 160 },
    days: [[todayN - 1, 1, 9000, 12, 30, 160, 0, 0, 0]], pbd: [] } });
  r = await rpc(db, erin, 'create_challenge', { p_crew: crew2.id, p_name: 'x', p_metric: 'volume', p_starts: todayD, p_ends: todayD });
  ok(r.status === 404, 'a stranger cannot create a challenge');
  r = await rpc(db, bob, 'create_challenge', { p_crew: crew2.id, p_name: 'Bad', p_metric: 'steps', p_starts: dayStr(todayN - 3), p_ends: todayD });
  ok(r.status === 400, 'an unknown challenge category is rejected');
  r = await rpc(db, bob, 'create_challenge', { p_crew: crew2.id, p_name: 'Bad', p_metric: 'volume', p_starts: dayStr(todayN + 5), p_ends: dayStr(todayN + 2) });
  ok(r.status === 400, 'a challenge cannot end before it starts');
  r = await rpc(db, bob, 'create_challenge', { p_crew: crew2.id, p_name: 'Bad', p_metric: 'volume', p_starts: todayD, p_ends: dayStr(todayN + 90) });
  ok(r.status === 400, 'a challenge cannot run longer than 60 days');
  r = await rpc(db, bob, 'create_challenge', { p_crew: crew2.id, p_name: 'Volume week', p_metric: 'volume', p_starts: dayStr(todayN - 3), p_ends: dayStr(todayN + 4), p_target: 20000 });
  ok(r.status === 200, 'a member creates a challenge', r);
  await rpc(db, alice, 'create_challenge', { p_crew: crew2.id, p_name: 'PB hunt', p_metric: 'pbs', p_starts: dayStr(todayN - 3), p_ends: dayStr(todayN + 4) });
  r = await rpc(db, alice, 'crew_challenges', { p_crew: crew2.id });
  const vw = r.body.challenges.find((c) => c.name === 'Volume week'), pb = r.body.challenges.find((c) => c.name === 'PB hunt');
  ok(vw && vw.scores[0].name === 'Alice' && vw.scores[0].v === 11000 && vw.scores[1].name === 'Bob' && vw.scores[1].v === 9000, 'volume scores come from the per-day rows', vw && vw.scores);
  ok(pb.scores.find((x) => x.name === 'Alice').v === 2, 'PB challenge counts personal bests in the window', pb.scores);
  ok(vw.final === false && vw.target === 20000, 'a running challenge is not final');
  r = await rpc(db, erin, 'crew_challenges', { p_crew: crew2.id });
  ok(r.status === 404, 'a stranger cannot read challenges');
  r = await rpc(db, bob, 'delete_challenge', { p_id: pb.id });
  ok(r.status === 403, 'only the creator or admin can delete a challenge', r);
  r = await rpc(db, dave, 'delete_challenge', { p_id: pb.id });
  ok(r.status === 200, 'the admin can delete a challenge');
  // finished challenge freezes its result
  await db.query(`insert into onyx.challenges (crew_id, name, metric, starts, ends, created_by) values ($1, 'Old sets', 'sets', $2, $3, $4)`,
    [crew2.id, dayStr(todayN - 6), dayStr(todayN - 5), bob]);
  await db.query(`update onyx.board set summary = jsonb_set(summary, '{days}', $2::jsonb) where user_id = $1`, [bob, JSON.stringify([[todayN - 6, 1, 100, 20, 30, 0, 0, 0, 0]])]);
  r = await rpc(db, alice, 'crew_challenges', { p_crew: crew2.id });
  const oldc = r.body.challenges.find((c) => c.name === 'Old sets');
  ok(oldc.final === true && oldc.winner && oldc.winner.name === 'Bob' && oldc.winner.v === 20, 'a finished challenge keeps its winner', oldc);
  await db.query(`update onyx.board set summary = jsonb_set(summary, '{days}', '[]'::jsonb) where user_id = $1`, [bob]);
  r = await rpc(db, alice, 'crew_challenges', { p_crew: crew2.id });
  ok(r.body.challenges.find((c) => c.name === 'Old sets').winner.v === 20, 'the frozen result does not change afterwards');
  // hall of fame
  r = await rpc(db, alice, 'crew_hof', { p_crew: crew2.id });
  ok(r.status === 200 && r.body.records.squat[0].name === 'Bob' && r.body.records.squat[0].v === 160, 'hall of fame holds the best squat', r.body);
  ok(r.body.records.bench[0].name === 'Alice' && r.body.records.streak[0].v === 4, 'hall of fame holds other records', r.body.records);
  ok(r.body.winners.some((w) => w.name === 'Old sets' && w.winner.name === 'Bob'), 'hall of fame lists challenge winners', r.body.winners);
  await rpc(db, alice, 'post_summary', { p: { wk: todayD, workouts: 9, total: 90000, streak: 4, lifts: { squat: 170, bench: 100 }, days: [], pbd: [] } });
  r = await rpc(db, bob, 'crew_hof', { p_crew: crew2.id });
  ok(r.body.records.squat[0].name === 'Alice' && r.body.records.squat[0].v === 170 && r.body.records.squat[1].name === 'Bob', 'a beaten record keeps its previous holder in the history', r.body.records.squat);
  await rpc(db, alice, 'post_summary', { p: { wk: todayD, workouts: 9, total: 90000, streak: 4, lifts: { squat: 100 }, days: [], pbd: [] } });
  r = await rpc(db, bob, 'crew_hof', { p_crew: crew2.id });
  ok(r.body.records.squat[0].v === 170, 'a record is never lowered');
  r = await rpc(db, erin, 'crew_hof', { p_crew: crew2.id });
  ok(r.status === 404, 'a stranger cannot read the hall of fame');
  r = await rpc(db, alice, 'my_activity');
  ok(Array.isArray(r.body.reactions) && typeof r.body.rcount === 'number', 'activity carries reactions');

  section('train with tags');
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_tag', day: todayD, body: { name: 'Leg day', type: 'strength', exercises: [], with: [{ id: bob, name: 'Bob' }, { id: erin, name: 'Erin' }] } }] });
  r = await rpc(db, bob, 'my_activity');
  ok(r.body.tcount >= 1 && r.body.tags.some((t) => t.wid === 'w_tag' && t.name === 'Alice' && t.title === 'Leg day'), 'a tagged crew mate is told', r.body);
  r = await rpc(db, erin, 'my_activity');
  ok(!(r.body.tags || []).some((t) => t.wid === 'w_tag'), 'a stranger tagged by id is not told, they share no crew');
  r = await rpc(db, alice, 'my_activity');
  ok(!(r.body.tags || []).some((t) => t.wid === 'w_tag'), 'the owner is not told about their own tags');
  r = await rpc(db, bob, 'my_activity', { p_since: '2999-01-01T00:00:00Z' });
  ok(r.body.tcount === 0, 'tags respect the since marker');

  section('phone alerts');
  await db.exec(`create schema if not exists net;
    create table if not exists net.calls (id serial, url text, body jsonb, headers jsonb);
    create table if not exists net._http_response (id bigint, status_code int, content text, error_msg text);
    create or replace function net.http_post(url text, body jsonb default '{}', headers jsonb default '{}') returns bigint
    language sql as $f$ insert into net.calls (url, body, headers) values (url, body, headers) returning id $f$;`);
  const calls = async () => (await db.query('select body, headers from net.calls order by id')).rows;
  r = await rpc(db, alice, 'save_push', { p_endpoint: 'http://insecure.example/x', p_p256dh: 'P'.repeat(30), p_auth: 'A'.repeat(12), p_kinds: '{c}' });
  ok(r.status === 400, 'an insecure push address is refused');
  r = await rpc(db, alice, 'save_push', { p_endpoint: 'https://push.example/alice-phone-endpoint', p_p256dh: 'P'.repeat(30), p_auth: 'A'.repeat(12), p_kinds: '{c,r,t}' });
  ok(r.status === 200, 'a phone can be registered', r);
  await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_tag', p_text: 'Nice one' });
  ok((await calls()).length === 0, 'nothing is sent until the edge function is connected');
  await db.exec(`select onyx.push_setup('https://example.test/functions/v1/push', 'sekret')`);
  await rpc(db, bob, 'add_comment', { p_owner: alice, p_wid: 'w_tag', p_text: 'Beast' });
  let cs = await calls();
  ok(cs.length === 1 && /Bob commented/.test(cs[0].body.title) && cs[0].body.body === 'Beast' && cs[0].body.subs[0].endpoint.includes('alice-phone') && cs[0].headers['x-push-secret'] === 'sekret', 'a comment alerts the owner', cs);
  await rpc(db, alice, 'add_comment', { p_owner: alice, p_wid: 'w_tag', p_text: 'Thanks' });
  ok((await calls()).length === 1, 'you are not alerted about your own comment');
  await rpc(db, bob, 'react', { p_owner: alice, p_wid: 'w_tag', p_kind: 'fire' });
  cs = await calls();
  ok(cs.length === 2 && /reacted/.test(cs[1].body.title), 'a reaction alerts the owner');
  await rpc(db, alice, 'save_push', { p_endpoint: 'https://push.example/alice-phone-endpoint', p_p256dh: 'P'.repeat(30), p_auth: 'A'.repeat(12), p_kinds: '{c}' });
  await rpc(db, bob, 'react', { p_owner: alice, p_wid: 'w_tag', p_kind: 'strong' });
  ok((await calls()).length === 2, 'alert choices are respected');
  await rpc(db, alice, 'save_push', { p_endpoint: 'https://push.example/alice-phone-endpoint', p_p256dh: 'P'.repeat(30), p_auth: 'A'.repeat(12), p_kinds: '{t}' });
  await rpc(db, bob, 'share_sessions', { p: [{ wid: 'w_btag', day: todayD, body: { name: 'Pull day', type: 'strength', exercises: [], with: [{ id: alice, name: 'Alice' }] } }] });
  cs = await calls();
  ok(cs.length === 3 && /added you/.test(cs[2].body.title) && cs[2].body.body === 'Pull day', 'a tag alerts the tagged crew mate', cs[2]);
  await rpc(db, bob, 'share_sessions', { p: [{ wid: 'w_btag', day: todayD, body: { name: 'Pull day', type: 'strength', exercises: [], with: [{ id: alice, name: 'Alice' }], notes: 'x' } }] });
  ok((await calls()).length === 3, 'editing a session does not alert the same person twice');
  await rpc(db, alice, 'save_push', { p_endpoint: 'https://push.example/alice-phone-endpoint', p_p256dh: 'P'.repeat(30), p_auth: 'A'.repeat(12), p_kinds: '{n}' });
  await rpc(db, bob, 'share_sessions', { p: [{ wid: 'w_bnew', day: todayD, body: { name: 'Fresh legs', type: 'strength', exercises: [] } }] });
  cs = await calls();
  ok(cs.length === 4 && /Bob logged a session/.test(cs[3].body.title) && cs[3].body.body === 'Fresh legs', 'a new crew session alerts crew mates', cs[3]);
  await rpc(db, bob, 'share_sessions', { p: [{ wid: 'w_bold', day: '2020-01-01', body: { name: 'Ancient', type: 'strength', exercises: [] } }] });
  await rpc(db, bob, 'share_sessions', { p: [{ wid: 'w_bnew', day: todayD, body: { name: 'Fresh legs', type: 'strength', exercises: [], notes: 'edit' } }] });
  ok((await calls()).length === 4, 'old history and edits do not alert the crew');
  r = await rpc(db, alice, 'push_test');
  ok(r.body.configured === true && r.body.pgnet === true && r.body.subs === 1 && r.body.id > 0, 'the test button reports what is wired up and sends a test', r.body);
  const tid = r.body.id;
  ok((await rpc(db, alice, 'push_status', { p_id: tid })).body.pending === true, 'a test with no answer yet shows as pending');
  await db.exec(`insert into net._http_response values (${tid}, 200, '{"sent":1,"failed":[]}', null)`);
  r = await rpc(db, alice, 'push_status', { p_id: tid });
  ok(r.body.pending === false && r.body.code === 200 && /sent/.test(r.body.content), 'the answer from the function is reported back', r.body);
  r = await rpc(db, erin, 'push_test');
  ok(r.body.subs === 0, 'a person with no registered phone is told so');
  r = await rpc(db, alice, 'push_prune', { p_endpoints: '{https://push.example/alice-phone-endpoint}' });
  ok(r.status !== 200, 'a signed-in person cannot call the prune function');
  r = await rpc(db, alice, 'delete_push', { p_endpoint: 'https://push.example/alice-phone-endpoint' });
  await rpc(db, bob, 'share_sessions', { p: [{ wid: 'w_btag2', day: todayD, body: { name: 'Again', type: 'strength', exercises: [], with: [{ id: alice, name: 'Alice' }] } }] });
  ok((await calls()).length === 5, 'a removed phone stops getting alerts');

  section('session photos');
  const pimg = 'data:image/jpeg;base64,' + 'C'.repeat(500);
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_ph', day: todayD, body: { name: 'Selfie day', type: 'strength', exercises: [], ph: 1 } }] });
  r = await rpc(db, alice, 'set_photo', { p_wid: 'w_ph', p_img: pimg });
  ok(r.status === 200, 'a photo is saved', r);
  r = await rpc(db, alice, 'get_photo', { p_owner: alice, p_wid: 'w_ph' });
  ok(r.body.img === pimg, 'the owner can read their photo');
  r = await rpc(db, bob, 'get_photo', { p_owner: alice, p_wid: 'w_ph' });
  ok(r.body.img === pimg, 'a crew mate can read the photo of a shared session');
  r = await rpc(db, erin, 'get_photo', { p_owner: alice, p_wid: 'w_ph' });
  ok(r.status === 404, 'a stranger cannot read the photo', r);
  r = await rpc(db, alice, 'set_photo', { p_wid: 'w_ph2', p_img: pimg });
  r = await rpc(db, bob, 'get_photo', { p_owner: alice, p_wid: 'w_ph2' });
  ok(r.status === 404, 'a photo on a session that is not shared stays private', r);
  r = await rpc(db, alice, 'set_photo', { p_wid: 'w_ph', p_img: 'data:text/html;base64,AAAA' });
  ok(r.status === 400, 'a non-image is rejected');
  r = await rpc(db, alice, 'set_photo', { p_wid: 'w_ph', p_img: 'data:image/jpeg;base64,' + 'D'.repeat(150000) });
  ok(r.status === 413, 'an oversized photo is rejected', r);
  await rpc(db, alice, 'share_sessions', { p: [{ wid: 'w_ph', remove: true }] });
  r = await rpc(db, bob, 'get_photo', { p_owner: alice, p_wid: 'w_ph' });
  ok(r.status === 404, 'un-sharing a session hides its photo from the crew', r);
  r = await rpc(db, alice, 'delete_photo', { p_wid: 'w_ph' });
  r = await rpc(db, alice, 'get_photo', { p_owner: alice, p_wid: 'w_ph' });
  ok(r.status === 404, 'a deleted photo is gone');

  section('the API cannot reach private things');
  const attempts = [
    ['direct table read', `select * from onyx.docs`],
    ['direct board read', `select * from onyx.board`],
    ['direct history read', `select * from onyx.doc_history`],
    ['direct crew read', `select * from onyx.crews`],
    ['direct insert', `insert into onyx.docs(user_id,col,id,body) values ('${alice}','meta','z','{}')`],
    ['direct delete', `delete from onyx.docs`],
    ['helper function', `select onyx._crews_json('${alice}')`],
    ['helper uid', `select onyx._uid()`],
    ['photos read', `select * from onyx.photos`],
    ['challenges read', `select * from onyx.challenges`],
    ['records read', `select * from onyx.records`],
    ['join requests read', `select * from onyx.join_requests`],
    ['auth.users read', `select email from auth.users`],
  ];
  for (const role of ['anon', 'authenticated']) {
    for (const [label, sql] of attempts) {
      let blocked = false;
      try {
        await db.transaction(async (tx) => {
          await tx.exec(`set local role ${role}`);
          await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: alice, role })]);
          await tx.query(sql);
        });
      } catch (e) { blocked = /permission denied|must be owner|does not exist/.test(e.message); }
      ok(blocked, `${role}: ${label} is blocked`);
    }
  }
  const pub = (await db.query(`select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_ok, has_function_privilege('authenticated', p.oid, 'execute') as auth_ok
      from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).rows;
  const anonOk = pub.filter((x) => x.anon_ok).map((x) => x.proname);
  ok(anonOk.join() === 'invite_info', 'the only function open to signed-out visitors is invite_info', anonOk);
  ok(pub.filter((x) => x.proname !== 'push_prune').every((x) => x.auth_ok) && pub.find((x) => x.proname === 'push_prune').auth_ok === false, 'every public function is open to signed-in users, except the service-only prune', pub);
  const tabs = (await db.query(`select count(*)::int n from information_schema.tables where table_schema = 'public'`)).rows[0].n;
  ok(tabs === 0, 'no tables in the public schema');
  const rls = (await db.query(`select count(*)::int n from pg_tables where schemaname = 'onyx' and not rowsecurity`)).rows[0].n;
  ok(rls === 0, 'row level security is on for every table');

  section('schema can be run twice');
  const fs = require('fs'), path = require('path');
  let again = true;
  try { await db.exec(fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8')); } catch (e) { again = false; console.log(e.message); }
  ok(again, 'schema.sql re-runs without errors');
  r = await rpc(db, alice, 'get_docs');
  ok(r.status === 200 && r.body.docs.length > 0, 'data survives a re-run');

  console.log(`\n${pass} passed, ${fail} failed`);
  await db.close();
  return fail === 0;
};

if (require.main === module) module.exports().then((okAll) => process.exit(okAll ? 0 : 1)).catch((e) => { console.error(e); process.exit(1); });
