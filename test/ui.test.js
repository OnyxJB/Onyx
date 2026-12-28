'use strict';
/* Drives the real app in a real browser against the local Supabase stand-in:
   two people, an invite link, live updates, privacy, a second device, token refresh, offline saving,
   removals, sign-out, the setup screen, the Content-Security-Policy, and offline start from the service worker.
   Run with: NODE_PATH=$(npm root -g) node test/ui.test.js */
const { chromium } = require('playwright');
const { startShim, startSite } = require('./servers');
const { rpc } = require('./pg');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m, x === undefined ? '' : JSON.stringify(x)); } };
const section = (s) => console.log('\n' + s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOTS = process.env.SHOTS || '';

(async () => {
  const shim = await startShim();
  const site = await startSite(shim, { base: '/onyx-test/' });   // served under a sub-path on purpose
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (vp, sw) => {
    const c = await browser.newContext({ viewport: vp, serviceWorkers: sw ? 'allow' : 'block' });
    const p = await c.newPage();
    await p.addInitScript(() => { window.__notices = 0; setInterval(() => { const b = document.querySelector('#shok'); if (b) { window.__notices++; b.click(); } }, 250); });
    p.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_NAME|ERR_CONNECTION|Failed to load resource|fonts\.g/.test(m.text())) errors.push(m.text()); });
    p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    return p;
  };
  const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); };
  const signup = async (p, name, email, pw) => {
    await p.waitForSelector('#authForm');
    await p.fill('#authName', name); await p.fill('#authEmail', email); await p.fill('#authPw', pw); await p.click('#authGo');
  };

  section('setup screen when config.js is still a placeholder');
  {
    const bare = await startSite(shim, { base: '/', placeholder: true });
    const p = await mk({ width: 390, height: 844 });
    await p.goto(bare.url); await p.waitForSelector('.gate p');
    ok(/config\.js/.test(await p.textContent('.gate p')), 'placeholder config shows the setup message');
    await p.context().close(); await bare.close();
  }

  section('Alice signs up and starts a crew');
  const A = await mk({ width: 390, height: 844 });
  await A.goto(site.url);
  await signup(A, 'Alice', 'alice@example.com', 'alice-password-1');
  await A.waitForSelector('.nav', { state: 'visible' }); await A.waitForTimeout(500);
  ok(await A.evaluate(() => S.user && S.user.name) === 'Alice', 'Alice is signed in with her name');
  ok(await A.evaluate(() => S.mode) === 'cloud', 'cloud mode');
  await shot(A, '01-home');
  await A.evaluate(() => { location.hash = '#crew'; }); await A.waitForTimeout(300);
  await A.fill('#crewNewName', 'Iron Club'); await A.click('[data-a=createCrew]');
  await A.waitForSelector('.invite-url'); await A.waitForTimeout(400);
  const inviteUrl = await A.evaluate(() => inviteURL(curCrew()));
  const code = await A.evaluate(() => S.crews[0].code);
  ok(inviteUrl === site.url + '?join=' + code, 'invite link keeps the sub-path and uses ?join=', inviteUrl);
  await shot(A, '02-crew');

  section('Bob opens the invite link');
  const B = await mk({ width: 1280, height: 850 });
  await B.goto(inviteUrl);
  await B.waitForSelector('#authForm'); await B.waitForSelector('#invbox b');
  const inv = await B.textContent('#invbox');
  ok(/Alice/.test(inv) && /Iron Club/.test(inv), 'invite card names the inviter and the crew', inv);
  await shot(B, '03-invite');
  await signup(B, 'Bob', 'bob@example.com', 'bob-password-22');
  await B.waitForSelector('.crew-li', { timeout: 10000 });
  ok(await B.evaluate(() => S.route) === 'crew', 'Bob lands on the crew screen');
  ok(await B.evaluate(() => Object.keys(S.board).length) === 2, 'Bob sees two people on the board');
  ok(!/join=/.test(B.url()), 'invite code is removed from the address bar', B.url());
  await A.waitForFunction(() => Object.keys(S.board).length === 2, null, { timeout: 16000 });
  ok(true, 'Alice sees Bob appear without reloading');

  section('live training status');
  await A.evaluate(() => { location.hash = '#home'; }); await A.waitForTimeout(300);
  await A.locator('[data-a=startSheet]:visible').first().click(); await A.click('[data-a=startEmpty]'); await A.waitForTimeout(300);
  await A.locator('.pick').first().click(); await A.click('#pkdone'); await A.waitForTimeout(300);
  const row = A.locator('.set').first();
  await row.locator('[data-f=w][data-d="1"]').click(); await row.locator('[data-f=r][data-d="1"]').click(); await row.locator('.tick').click();
  await B.waitForFunction(() => Object.values(S.board).some((d) => d.live && d.live.sets >= 1), null, { timeout: 20000 });
  ok(true, 'Bob sees "Training now" for Alice');
  await shot(B, '04-live');
  await A.click('[data-a=finish]'); await A.click('#fsave'); await A.waitForTimeout(3000);
  await B.waitForFunction(() => Object.values(S.board).some((d) => d.workouts >= 1 && !d.live), null, { timeout: 20000 });
  await B.waitForTimeout(500);
  ok(await B.locator('.crew-li .live').count() === 0, 'the "Training now" badge is gone after she finishes');
  ok(true, 'Bob sees Alice finish and her totals update');
  await shot(B, '05-after');

  section('privacy');
  ok(await B.evaluate(() => Object.keys(S.workouts).length) === 0, 'Bob has none of Alice\'s workouts in his app');
  const uidA = await A.evaluate(() => S.uid), uidB = await B.evaluate(() => S.uid);
  const bobDocs = await rpc(shim.db, uidB, 'get_docs');
  ok(bobDocs.body.docs.every((d) => d.col !== 'workouts'), 'the database returns Bob no workouts', bobDocs.body.docs.map((d) => d.col));
  const board = await rpc(shim.db, uidB, 'crew_board', { p_id: await A.evaluate(() => S.crewId) });
  ok(JSON.stringify(board.body).indexOf('alice@example.com') < 0, 'the crew board has no email addresses');
  const bobView = await B.evaluate(() => JSON.stringify(S.board));
  ok(!/"exercises"|"notes"|"sets":\[/.test(bobView), 'Bob\'s board data holds totals only', bobView.slice(0, 200));

  section('past workout, cardio, sharing and comments');
  {
    const tag = await A.evaluate(() => { renderGate('loading'); return document.querySelector('.tag').textContent; });
    ok(tag === 'Stay Massive.', 'tagline reads Stay Massive.', tag);
    await A.evaluate(() => { location.hash = '#home'; render(); });
    const ta = await A.evaluate(() => ({ body: getComputedStyle(document.body).touchAction, btn: getComputedStyle(document.querySelector('button')).touchAction, fs: parseFloat(getComputedStyle(document.querySelector('.field') || document.body).fontSize) }));
    ok(ta.body === 'manipulation' && ta.btn === 'manipulation', 'double-tap zoom is off (touch-action: manipulation)', ta);
    ok(!(await A.evaluate(() => /user-scalable|maximum-scale/.test(document.querySelector('meta[name=viewport]').content))), 'pinch zoom is still allowed');

    // nothing is shared until she turns it on
    const crewId = await A.evaluate(() => S.crewId);
    let f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId });
    for (let i = 0; i < 20 && !f.body.items.length; i++) { await A.waitForTimeout(500); f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId }); }
    ok(f.body.items.length >= 1, 'finished workouts are shared with the crew by default', f.body.items.length);
    ok(await A.evaluate(() => window.__notices) >= 1, 'a one-time sharing notice was shown');

    // past workout
    await A.evaluate(() => { location.hash = '#home'; });
    await A.waitForSelector('[data-a=pastSheet]');
    await A.locator('[data-a=pastSheet]:visible').first().click();
    const yesterday = await A.evaluate(() => addDays(dayKey(new Date()), -1));
    await A.fill('#pdate', yesterday); await A.fill('#pname', 'Leg day'); await A.click('[data-a=pastGo]');
    await A.waitForSelector('.pick'); await A.locator('.pick').first().click(); await A.click('#pkdone'); await A.waitForTimeout(300);
    ok(await A.evaluate(() => S.meta.active.past === true && S.meta.active.day), 'past workout is flagged with its date');
    ok(await A.locator('#clock').count() === 0, 'no running clock on a past workout');
    const r0 = A.locator('.set').first();
    await r0.locator('[data-f=w][data-d="1"]').click(); await r0.locator('[data-f=w][data-d="1"]').click(); await r0.locator('[data-f=r][data-d="1"]').click(); await r0.locator('.tick').click();
    await A.waitForTimeout(200);
    ok(await A.evaluate(() => !S.meta.active.rest), 'no rest timer starts on a past workout');
    ok(await A.locator('#restbar:visible').count() === 0, 'rest bar stays hidden');
    await A.click('[data-a=finish]');
    ok(await A.inputValue('#fdate') === yesterday, 'finish sheet keeps the chosen date');
    ok(await A.inputValue('#fdur') === '60', 'duration defaults to 60 minutes');
    await A.fill('#fdur', '45'); await A.click('#fsave'); await A.waitForTimeout(600);
    const pw = await A.evaluate(() => Object.values(S.workouts).find((w) => w.name === 'Leg day'));
    ok(pw && pw.day === yesterday && pw.durationSec === 2700 && pw.exercises.length === 1 && pw.exercises[0].sets[0].r > 0, 'past workout saved on the chosen day', pw && { d: pw.day, s: pw.durationSec });
    ok(pw && new Date(pw.startedAt) < new Date(Date.now() - 6 * 3600e3), 'past workout is dated in the past (records use that date)');
    ok(await A.evaluate(() => !S.meta.active), 'no active workout left over');

    // cardio
    await A.evaluate(() => { location.hash = '#home'; render(); });
    await A.locator('[data-a=cardioSheet]:visible').first().click();
    await A.click('[data-a=cdKind][data-k=row]');
    await A.fill('#cd_mins', '20'); await A.fill('#cd_dist', '4.2'); await A.fill('#cd_level', '5'); await A.fill('#cd_hr', '150');
    await A.waitForTimeout(500); await shot(A, '06-cardio-sheet');
    await A.click('[data-a=cdSave]'); await A.waitForTimeout(600);
    const cw = await A.evaluate(() => Object.values(S.workouts).find((w) => w.type === 'cardio'));
    ok(cw && cw.cardio.kind === 'row' && cw.durationSec === 1200 && cw.cardio.dist === 4.2 && cw.cardio.level === 5 && cw.cardio.hr === 150 && cw.exercises.length === 0, 'cardio session saved', cw);
    const view = await A.textContent('#view');
    ok(/Rowing machine/.test(view) && /2:23/.test(view) && /per 500 m/i.test(view) && /4\.2 km/.test(view), 'cardio session shows time, distance and calculated pace', view.slice(0, 200));
    await shot(A, '07-cardio-session');
    await A.click('[data-a=cardioEdit]'); await A.fill('#cd_mins', '25'); await A.click('[data-a=cdSave]'); await A.waitForTimeout(300);
    ok(await A.evaluate((id) => S.workouts[id].durationSec, cw.id) === 1500, 'cardio can be edited');
    await A.click('[data-a=backHist]');
    ok(/Cardio/.test(await A.textContent('#view')), 'cardio appears in History');
    await A.evaluate(() => { location.hash = '#home'; render(); });
    ok(await A.evaluate(() => D().sessions.filter((w) => w.type === 'cardio').length) === 1 && await A.evaluate(() => D().events.filter((e) => e.exId === undefined).length) === 0, 'cardio does not create strength records');
    await A.fill; // (noop)

    // sharing
    await A.evaluate(() => { location.hash = '#account'; }); await A.waitForSelector('[data-a=shareSet]');
    await A.click('[data-a=shareSet][data-v="0"]'); await A.waitForTimeout(900);
    f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId });
    ok(f.body.items.length === 0, 'turning sharing off removes everything from the crew');
    await A.click('[data-a=shareSet][data-v="1"]');
    await A.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('onyx:shared:' + S.uid) || '{}')).length >= 3, null, { timeout: 15000 });
    f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId });
    ok(f.body.items.length >= 3, 'after switching sharing on, Bob can see her sessions', f.body.items.length);
    const raw = JSON.stringify(f.body);
    ok(!/felt|notes/.test(raw), 'shared data carries no session notes');

    // Bob browses the feed and comments
    await B.evaluate(() => { location.hash = '#home'; });
    await B.waitForSelector('[data-a=openShared]', { timeout: 12000 });
    const feedTxt = await B.textContent('#view');
    ok(/Leg day/.test(feedTxt) && /Rowing machine/.test(feedTxt), 'Bob sees Alice\'s sessions in the crew feed', feedTxt.slice(0, 300));
    await shot(B, '08-feed');
    await B.locator('.post', { hasText: 'Leg day' }).locator('[data-a=openShared]').first().click();
    await B.waitForSelector('#cmText', { timeout: 12000 });
    const st = await B.textContent('#view');
    ok(/kg/.test(st) && /Leg day/.test(st) && /Set/.test(st), 'Bob can open the session and see sets and weights', st.slice(0, 200));
    await B.fill('#cmText', 'Strong session!'); await B.click('[data-a=cmPost]');
    await B.waitForFunction(() => /Strong session!/.test(document.querySelector('#cmwrap').textContent));
    ok(true, 'Bob\'s comment appears');
    await shot(B, '09-shared-session');

    // Alice sees it on her own session and in her feed
    await A.evaluate(() => { location.hash = '#account'; });
    await A.waitForFunction(() => S.act && S.act.count >= 1, null, { timeout: 25000 }).catch(() => {});
    ok(/Bob commented on your Leg day/.test(await A.textContent('#toasts')), 'Alice gets a notification banner when Bob comments', await A.textContent('#toasts'));
    ok(await A.evaluate(() => S.act.count) >= 1, 'Alice gets a new-comment count', await A.evaluate(() => S.act));
    await A.evaluate(() => { location.hash = '#history'; render(); });
    await A.locator('[data-a=openSession]', { hasText: 'Leg day' }).click();
    await A.waitForFunction(() => /Strong session!/.test((document.querySelector('#cmwrap') || {}).textContent || ''), null, { timeout: 12000 });
    ok(true, 'Alice sees Bob\'s comment on her session');
    await A.fill('#cmText', 'Thanks Bob'); await A.press('#cmText', 'Enter');
    await A.waitForFunction(() => /Thanks Bob/.test(document.querySelector('#cmwrap').textContent));
    ok(true, 'Alice can reply with Enter');
    await shot(A, '10-own-comments');
    // Alice removes Bob's comment
    await A.locator('#cmwrap .li', { hasText: 'Strong session!' }).locator('[data-a=cmDel]').click();
    await A.waitForFunction(() => !/Strong session!/.test(document.querySelector('#cmwrap').textContent));
    ok(true, 'the session owner can remove a comment');
    // ---- phase 1: navigation, feed cards, reactions, pictures, private workouts ----
    await B.click('[data-a=sharedBack]'); await B.waitForSelector('.post');
    const uidA = await A.evaluate(() => S.uid);
    const navs = await B.$$eval('#nav [data-nv]', (els) => els.map((e) => e.textContent.trim()));
    ok(navs.join(',') === 'Home,Workouts,Leaderboard,Profile', 'navigation has four main tabs', navs);
    const card = B.locator('.post', { hasText: 'Leg day' }).first();
    const ct = await card.textContent();
    ok(/Completed Leg day/.test(ct) && /45m/.test(ct) && /1 exercise/.test(ct) && /1 set/.test(ct), 'feed card shows workout name, time, exercises and sets', ct.slice(0, 200));
    ok(await card.locator('.hl').count() >= 1, 'feed card shows highlighted lifts');
    ok(await card.locator('[data-a=openShared]', { hasText: 'View session' }).count() === 1, 'feed card has a View session button');
    ok(/Logged Rowing machine/.test(await B.locator('.post', { hasText: 'Rowing machine' }).first().textContent()), 'cardio posts read as logged');
    ok(await B.locator('.strip .who.on').count() >= 1, 'trained today strip marks members who have trained');
    await card.locator('.rx[data-k=fire]').click();
    await B.waitForFunction(() => /Leg day/.test(document.body.textContent) && document.querySelector('.rx[data-k=fire].on'));
    await B.waitForTimeout(400);
    const rx = await rpc(shim.db, uidB, 'get_shared', { p_owner: uidA, p_wid: await B.evaluate(() => S.feed.items.find((i) => /Leg day/.test(i.body.name)).wid) });
    ok(rx.body.reactions.fire && rx.body.reactions.fire.n === 1 && rx.body.reactions.fire.mine, 'a reaction is saved for the post', rx.body.reactions);
    await shot(B, '11-feed-reacted');
    // profile picture
    await B.evaluate(() => { location.hash = '#profile'; }); await B.waitForSelector('#avfile', { state: 'attached' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
    await B.setInputFiles('#avfile', { name: 'me.png', mimeType: 'image/png', buffer: png });
    await B.waitForFunction(() => S.user.av > 0, null, { timeout: 8000 });
    ok(await B.locator('.prof .av img').count() === 1, 'profile picture shows on the profile');
    await A.evaluate(() => { location.hash = '#home'; });
    await A.waitForFunction((id) => Av.cache[id] && Av.cache[id].img, uidB, { timeout: 20000 });
    ok(true, 'Alice receives Bob\'s picture');
    await shot(B, '12-profile');
    const prof = await B.textContent('#view');
    ok(/This week/.test(prof) && /Personal bests/.test(prof) && /Recent sessions/.test(prof), 'profile shows consistency, records and recent sessions');
    ok(await B.locator('.seg button', { hasText: 'Settings' }).count() === 1, 'profile has Overview, Progress and Settings');
    // workouts hub
    await B.evaluate(() => { location.hash = '#history'; });
    await B.waitForSelector('.seg');
    const hub = await B.textContent('#view');
    ok(/History/.test(hub) && /Routines/.test(hub) && /Exercises/.test(hub) && /Start lift/.test(hub), "Workouts hub has History, Routines, Exercises and Start lift");
    // private workouts never reach the feed
    await A.evaluate(() => { location.hash = '#home'; render(); });
    await A.locator('[data-a=cardioSheet]:visible').first().click();
    await A.click('[data-a=cdKind][data-k=bike]'); await A.fill('#cd_mins', '12'); await A.check('#cd_priv'); await A.click('[data-a=cdSave]'); await A.waitForTimeout(4500);
    f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId });
    ok(!f.body.items.some((i) => i.body.name === 'Bike ride'), 'a private workout is not shared', f.body.items.map((i) => i.body.name));
    await A.click('[data-a=togglePrivate]'); await A.waitForTimeout(4500);
    f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId });
    ok(f.body.items.some((i) => i.body.name === 'Bike ride'), 'making it shareable publishes it', f.body.items.map((i) => i.body.name));
    await A.click('[data-a=togglePrivate]'); await A.waitForTimeout(4500);
    f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId });
    ok(!f.body.items.some((i) => i.body.name === 'Bike ride'), 'making it private again removes it from the feed');
    await B.evaluate(() => { location.hash = '#home'; });

    // leaderboards
    await A.evaluate(() => { location.hash = '#crew'; render(); });
    await A.waitForSelector('[data-a=lbp]');
    ok(await A.locator('[data-a=lbp]').count() === 3 && await A.locator('[data-a=lbc]').count() === 4, 'leaderboard has Week, Month, All time and four categories');
    ok(await A.locator('.crew-li').count() >= 2, 'leaderboard lists the crew');
    await A.click('[data-a=lbp][data-k=all]'); await A.click('[data-a=lbm][data-k=vol]');
    const allVol = await A.textContent('#view');
    ok(/kg lifted/.test(allVol), 'all-time volume board shows kg');
    await A.click('[data-a=lbc][data-k=str]');
    ok(await A.locator('[data-a=lbm][data-k=squat]').count() === 1 && await A.locator('[data-a=lbbw]').count() === 1, 'strength board has lifts and a bodyweight option');
    await A.click('[data-a=lbbw]'); await A.fill('#lbbw', '80'); await A.click('[data-a=lbBwSave]'); await A.waitForTimeout(4500);
    f = await rpc(shim.db, uidB, 'crew_board', { p_id: crewId });
    ok(f.body.members.some((m) => m.summary && m.summary.bw === 80), 'bodyweight reaches the crew summary');
    await A.click('[data-a=lbc][data-k=prog]');
    ok(await A.locator('[data-a=lbm][data-k=growth]').count() === 0, 'volume growth is hidden on the all-time board');
    await A.click('[data-a=lbp][data-k=week]');
    ok(await A.locator('[data-a=lbm][data-k=growth]').count() === 1, 'volume growth shows on the weekly board');
    await A.click('[data-a=lbc][data-k=comm]');
    await A.waitForFunction(() => S.comm.ts > 0 && Object.keys(S.comm.data).length > 0, null, { timeout: 15000 });
    await A.click('[data-a=lbp][data-k=all]');
    ok(/received/.test(await A.textContent('#view')), 'community board shows support given and received');
    await shot(A, '13-leaderboard');
    await A.click('[data-a=lbp][data-k=week]'); await A.click('[data-a=lbc][data-k=train]');

    // phase 3: challenges, hall of fame, admin tools, milestones, recap, notifications
    await A.evaluate(() => { location.hash = '#crew'; render(); });
    await A.waitForSelector('[data-a=lbv]');
    ok(await A.locator('[data-a=lbv]').count() === 3, 'leaderboard has Board, Challenges and Hall of Fame');
    await A.click('[data-a=lbv][data-k=chal]');
    await A.waitForFunction(() => S.chal.crew === S.crewId, null, { timeout: 15000 });
    ok(/No challenges yet/.test(await A.textContent('#view')), 'no challenges to begin with');
    await A.click('[data-a=chalNew]'); await A.fill('#chName', 'Most sessions'); await A.fill('#chTarget', '5');
    await A.click('[data-a=chalMake]');
    await A.waitForFunction(() => S.chal.list.some((c) => c.name === 'Most sessions'), null, { timeout: 15000 });
    await A.waitForFunction(() => /days? left|Last day/.test(document.querySelector('#view').textContent), null, { timeout: 8000 });
    ok(/Most sessions/.test(await A.textContent('#view')), 'a challenge is created and shows its time left');
    ok(/Your progress/.test(await A.textContent('#view')), 'a target shows my progress');
    await B.evaluate(() => { location.hash = '#crew'; render(); });
    await B.waitForSelector('[data-a=lbv]'); await B.click('[data-a=lbv][data-k=chal]');
    await B.waitForFunction(() => S.chal.list.some((c) => c.name === 'Most sessions'), null, { timeout: 15000 });
    ok(true, 'Bob sees the challenge');
    await shot(A, '14-challenge');
    await A.click('[data-a=lbv][data-k=hof]');
    await A.waitForFunction(() => /Most workouts/.test(document.querySelector('#view').textContent), null, { timeout: 15000 });
    ok(true, 'hall of fame holds records');
    await shot(A, '15-hof');
    // milestones, profile and recap
    await A.evaluate(() => { location.hash = '#profile'; render(); });
    ok(/Milestones/.test(await A.textContent('#view')) && await A.locator('.ach').count() === 7, 'profile shows the milestones');
    await A.evaluate(() => { location.hash = '#crew'; render(); }); await A.click('[data-a=lbv][data-k=board]');
    await A.click('[data-a=recapOpen][data-o="0"]');
    ok(/Weekly recap/.test(await A.textContent('.sheet')) && /Your week/.test(await A.textContent('.sheet')), 'the weekly recap opens');
    await A.click('[data-a=closeSheet]');
    await A.click('.crew-li:not(.me)'); await A.waitForSelector('.sheet');
    ok(/This week/.test(await A.textContent('.sheet')) && /All time/.test(await A.textContent('.sheet')), 'a member profile shows their stats');
    await A.click('[data-a=closeSheet]');
    // notification choices
    await A.evaluate(() => { location.hash = '#account'; render(); }); await A.waitForSelector('[data-a=notifySet]');
    await A.click('[data-a=notifySet][data-k=nRecap][data-v="0"]');
    ok(await A.evaluate(() => settings().nRecap === false), 'a notification choice is saved');
    await A.click('[data-a=notifySet][data-k=nRecap][data-v="1"]');
    // admin tools: pinned announcement, approval and a join request
    await A.evaluate(() => { location.hash = '#crew'; render(); }); await A.click('[data-a=manageOpen]');
    await A.fill('#mgAnn', 'Leg day Friday'); await A.click('[data-a=mgAppr][data-v="1"]'); await A.click('[data-a=crewSave]');
    await B.evaluate(() => { location.hash = '#crew'; render(); }); await B.click('[data-a=lbv][data-k=board]').catch(() => {});
    await B.waitForFunction(() => /Leg day Friday/.test(document.querySelector('#view').textContent), null, { timeout: 20000 });
    ok(true, 'the pinned announcement reaches the crew');
    const C = await mk({ width: 390, height: 800 });
    await C.goto(inviteUrl); await C.waitForSelector('#authForm');
    await signup(C, 'Carol', 'carol@example.com', 'carol-password-33');
    await C.waitForFunction(() => /Waiting for approval/.test(document.querySelector('#view').textContent), null, { timeout: 15000 });
    ok(true, 'with approval on, Carol waits for the admin');
    await A.waitForFunction(() => curCrew() && curCrew().pending === 1, null, { timeout: 20000 });
    await A.waitForFunction(() => /Join requests/.test(document.querySelector('#view').textContent), null, { timeout: 8000 });
    ok(true, 'the admin sees the request');
    await A.click('[data-a=manageOpen]'); await A.waitForSelector('[data-a=reqNo]');
    await A.waitForTimeout(700); await shot(A, '16-manage');
    await A.click('[data-a=reqNo]'); await A.waitForFunction(() => curCrew().pending === 0, null, { timeout: 15000 });
    ok(true, 'the admin declines the request');
    await A.click('[data-a=mgAppr][data-v="0"]'); await A.click('[data-a=crewSave]'); await A.waitForTimeout(800);
    await C.context().close();

    // pilates
    await A.evaluate(() => { location.hash = '#home'; render(); });
    await A.locator('[data-a=pilatesSheet]:visible').first().click();
    await A.click('[data-a=pilSet][data-f=style][data-v=Reformer]'); await A.click('[data-a=pilSet][data-f=inten][data-v=Hard]');
    await A.click('[data-a=pilMus][data-v=Core]'); await A.click('[data-a=pilMus][data-v=Glutes]');
    await A.fill('#cd_mins', '45'); await A.fill('#cd_cal', '260');
    const png1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await A.setInputFiles('#phfile', { name: 'gym.png', mimeType: 'image/png', buffer: png1 });
    await A.waitForSelector('#phbox img', { timeout: 8000 });
    ok(true, 'a photo can be added while logging');
    await A.click('[data-a=cdSave]'); await A.waitForTimeout(500);
    const pil = await A.evaluate(() => D().sessions.find((w) => w.cardio && w.cardio.kind === 'pilates'));
    ok(pil && pil.name === 'Reformer pilates' && pil.durationSec === 2700 && pil.cardio.cal === 260 && pil.cardio.muscles.join() === 'Core,Glutes' && pil.cardio.inten === 'Hard', 'a pilates session saves its details', pil);
    const pt = await A.textContent('#view');
    ok(/Muscles worked/.test(pt) && /Core/.test(pt) && /Reformer/.test(pt) && /Calories/.test(pt), 'pilates shows time, calories, style and muscles');
    ok(pil.photo === true && await A.locator('.phimg img').count() === 1, 'the session shows its photo');
    await B.evaluate(() => { location.hash = '#home'; render(); });
    await B.waitForSelector('.post .phimg img', { timeout: 30000 });
    ok(true, 'a crew mate sees the photo on the feed post');
    f = await rpc(shim.db, uidB, 'get_photo', { p_owner: uidA, p_wid: pil.id });
    ok(f.status === 200, 'the photo is stored for the crew');
    await A.evaluate((id) => { remove('workouts', id); S.ui.sid = null; location.hash = '#history'; render(); }, pil.id);

    // start lift label, mid-workout photo, train with, and try this workout
    await A.evaluate(() => { location.hash = '#home'; render(); });
    ok(/Start lift/.test(await A.textContent('#view')) && !/Start (push|pull|leg|arm|chest|back|shoulder)/i.test(await A.textContent('#view')), 'the main button just says Start lift');
    await A.evaluate(() => {
      const id = Object.keys(BUILTIN)[0], e = BUILTIN[id];
      startWorkout({ name: 'Mate session', copy: [{ exId: id, name: e.name, muscle: e.muscle, equipment: e.equipment, sets: [{ w: 60, r: 8 }, { w: 60, r: 8 }] }] });
    });
    await A.waitForSelector('#phbox', { timeout: 8000 });
    await A.setInputFiles('#phfile', { name: 'mid.png', mimeType: 'image/png', buffer: png1 });
    await A.waitForSelector('#phbox img', { timeout: 8000 });
    ok(await A.evaluate(() => !!localStorage.getItem('onyx:phact:' + S.uid)), 'a photo can be added in the middle of a workout and is kept');
    await A.evaluate(() => { render(); });
    await A.waitForSelector('#phbox img', { timeout: 8000 });
    ok(true, 'the mid-workout photo survives a redraw');
    await A.click('[data-a=withSheet]');
    await A.waitForSelector(`input[data-wid="${uidB}"]`, { timeout: 15000 });
    await A.check(`input[data-wid="${uidB}"]`); await A.click('#wsave'); await A.waitForTimeout(300);
    ok(/Trained with/.test(await A.textContent('#view')), 'a crew mate can be tagged in the live workout');
    await A.evaluate(() => { const a = S.meta.active; a.exercises[0].sets.forEach((x) => { x.done = true; x.ts = new Date().toISOString(); }); saveActive(false); render(); });
    await A.click('[data-a=finish]'); await A.waitForSelector('#fsave');
    ok(await A.locator('.sheet #phbox img').count() === 1, 'the mid-workout photo is waiting in the finish sheet');
    await A.click('#fsave'); await A.waitForTimeout(800);
    const mate = await A.evaluate(() => D().sessions.find((w) => w.name === 'Mate session'));
    ok(mate && mate.photo === true && mate.with && mate.with.length === 1 && mate.with[0].id === uidB, 'the saved session has the photo and the tag', mate);
    ok(await A.evaluate(() => !localStorage.getItem('onyx:phact:' + S.uid)), 'the stored mid-workout photo is cleared after saving');
    await B.waitForTimeout(500);
    await B.waitForFunction(async ([w]) => { try { const r = await api('GET', '/api/activity'); return (r.tags || []).some((t) => t.wid === w); } catch (e) { return false; } }, [mate.id], { timeout: 30000 });
    await B.evaluate(() => activityLoad());
    await B.waitForSelector('.toast', { timeout: 8000 });
    ok(/added you to a workout/.test(await B.textContent('#toasts')), 'the tagged crew mate gets a note');
    await B.evaluate(([o, w]) => { go('home'); EXTRA_A.openShared({ dataset: { o, w } }); }, [uidA, mate.id]);
    await B.waitForSelector('[data-a=tryWorkout]', { timeout: 20000 });
    ok(/Trained with/.test(await B.textContent('#view')), 'the shared session shows who trained together');
    await B.click('[data-a=tryWorkout]'); await B.waitForSelector('.wk-head', { timeout: 8000 });
    const copied = await B.evaluate(() => S.meta.active && { n: S.meta.active.name, sets: S.meta.active.exercises.map((e) => e.sets.map((s) => s.w + 'x' + s.r)) });
    ok(copied && copied.n === 'Mate session' && copied.sets.length === 1 && copied.sets[0].join() === '60x8,60x8', 'Try this workout starts an editable copy', copied);
    await B.evaluate(() => { discardActive(); go('home'); });
    await A.evaluate((id) => { remove('workouts', id); S.ui.sid = null; location.hash = '#history'; render(); }, mate.id);

    await A.evaluate(() => { location.hash = '#account'; render(); }); await A.waitForSelector('[data-a=notifySet]');
    const acct = await A.textContent('#view');
    ok(/Phone alerts/.test(acct) && /Train with tags/.test(acct), 'the notifications card offers phone alerts and tag alerts');
    ok(await A.locator('[data-a=pushOn]').count() === 1 || /blocked|cannot send/.test(acct), 'phone alerts offer a turn on button, or explain why not');
    // naming a lift: at the start, during, and when finishing
    await A.evaluate(() => { location.hash = '#home'; render(); openStartSheet(); });
    await A.fill('#sname', 'Make it up day'); await A.click('[data-a=startEmpty]'); await A.waitForSelector('.wk-head', { timeout: 8000 });
    ok(/Make it up day/.test(await A.textContent('.wk-head')), 'a lift can be named when it is started');
    await A.evaluate(() => closeSheet());
    await A.click('[data-a=renameLift]'); await A.fill('#rnn', 'Renamed mid lift'); await A.click('#rnsave'); await A.waitForTimeout(300);
    ok(/Renamed mid lift/.test(await A.textContent('.wk-head')), 'a lift can be renamed during the workout');
    await A.evaluate(() => {
      const id = Object.keys(BUILTIN)[0], e = BUILTIN[id], a = S.meta.active;
      a.exercises = [{ exId: id, name: e.name, muscle: e.muscle, equipment: e.equipment, notes: '', sets: [{ w: 50, r: 5, done: true, ts: new Date().toISOString() }] }];
      saveActive(false); render();
    });
    await A.click('[data-a=finish]'); await A.waitForSelector('#fname');
    ok(await A.inputValue('#fname') === 'Renamed mid lift', 'the finish sheet shows the name');
    await A.fill('#fname', 'Final chosen name'); await A.click('#fsave'); await A.waitForTimeout(800);
    ok(await A.evaluate(() => D().sessions.some((w) => w.name === 'Final chosen name')), 'the name can be changed when finishing');
    await A.evaluate(() => { const w = D().sessions.find((x) => x.name === 'Final chosen name'); if (w) remove('workouts', w.id); closeSheet(); S.ui.sid = null; location.hash = '#history'; render(); });

    // turning sharing off clears it
    await A.evaluate(() => { location.hash = '#account'; render(); }); await A.waitForSelector('[data-a=shareSet]');
    await A.click('[data-a=shareSet][data-v="0"]'); await A.waitForTimeout(800);
    f = await rpc(shim.db, uidB, 'crew_feed', { p_crew: crewId });
    ok(f.body.items.length === 0, 'turning sharing off removes the sessions from the crew');
    await B.evaluate(() => { location.hash = '#home'; render(); });
  }

  section('second device and full history');
  const A2 = await mk({ width: 1280, height: 800 });
  await A2.goto(site.url); await A2.waitForSelector('#authForm');
  await A2.click('[data-a=authMode][data-m=login]');
  await A2.fill('#authEmail', 'alice@example.com'); await A2.fill('#authPw', 'wrong-password'); await A2.click('#authGo');
  await A2.waitForFunction(() => document.querySelector('#autherr').textContent.length > 0);
  ok(/incorrect/i.test(await A2.textContent('#autherr')), 'wrong password gives a clear message', await A2.textContent('#autherr'));
  await A2.fill('#authPw', 'alice-password-1'); await A2.click('#authGo');
  await A2.waitForSelector('.rail', { state: 'visible' }); await A2.waitForTimeout(600);
  ok(await A2.evaluate(() => Object.keys(S.workouts).length) === 4, 'Alice\'s second device has her workouts (strength, past and cardio)');

  section('duplicate sign-up and short password');
  {
    const p = await mk({ width: 390, height: 844 });
    await p.goto(site.url);
    await signup(p, 'Alice Two', 'ALICE@example.com', 'another-password');
    await p.waitForFunction(() => document.querySelector('#autherr').textContent.length > 0);
    ok(/already has an account/i.test(await p.textContent('#autherr')), 'existing email is explained, case-insensitively', await p.textContent('#autherr'));
    await p.fill('#authEmail', 'new@example.com'); await p.fill('#authPw', 'short'); await p.click('#authGo');
    await p.waitForFunction(() => /8 or more|at least 8/.test(document.querySelector('#autherr').textContent));
    ok(true, 'short password is rejected before it is sent');
    await p.context().close();
  }

  section('edits sync between devices, removals too');
  await A.evaluate(() => { put('exercises', { id: 'cx1', name: 'Zercher squat', custom: true, muscle: 'quads', equipment: 'barbell', instructions: 'x' }); });
  await A.waitForFunction(() => Store.queue.length === 0 && Store.pool === 0);
  await A2.evaluate(() => Store.kick());
  await A2.waitForFunction(() => S.exercises.cx1, null, { timeout: 6000 });
  ok(true, 'new custom exercise reaches the other device');
  await A.evaluate(() => { remove('exercises', 'cx1'); });
  await A.waitForFunction(() => Store.queue.length === 0 && Store.pool === 0);
  await A2.evaluate(() => Store.kick());
  await A2.waitForFunction(() => !S.exercises.cx1, null, { timeout: 6000 });
  ok(true, 'a removal reaches the other device');
  const stored = (await shim.db.query(`select body from onyx.docs where user_id = $1 and col = 'exercises' and id = 'cx1'`, [uidA])).rows[0];
  ok(stored && stored.body._del === true, 'the removal is stored as a marker, not erased', stored);
  const wh = (await shim.db.query(`select count(*)::int n from onyx.doc_history where user_id = $1 and col = 'exercises' and id = 'cx1'`, [uidA])).rows[0].n;
  ok(wh === 1, 'the removed exercise is kept in history', wh);
  // a local edit that has not saved yet must not be overwritten by an incoming sync
  await A2.evaluate(() => { put('exercises', { id: 'cx2', name: 'First name', custom: true, muscle: 'quads', equipment: 'barbell', instructions: 'x' }); });
  await A2.waitForFunction(() => Store.queue.length === 0 && Store.pool === 0);
  await A.evaluate(() => Store.kick()); await A.waitForFunction(() => S.exercises.cx2, null, { timeout: 6000 });
  await A.context().setOffline(true);
  await A.evaluate(() => { put('exercises', { ...S.exercises.cx2, name: 'Edited offline' }); });
  await A.waitForTimeout(500);
  ok(await A.evaluate(() => Store.failed.size) === 1, 'an offline edit is kept in the retry list');
  await A2.evaluate(() => { put('exercises', { ...S.exercises.cx2, name: 'Edited elsewhere' }); });
  await A2.waitForFunction(() => Store.queue.length === 0 && Store.pool === 0);
  await A.context().setOffline(false);
  await A.evaluate(() => Store.kick());
  await A.waitForFunction(() => Store.failed.size === 0, null, { timeout: 25000 });
  const final = (await shim.db.query(`select body from onyx.docs where user_id = $1 and id = 'cx2'`, [uidA])).rows[0].body.name;
  ok(final === 'Edited offline', 'the offline edit was sent when the signal came back', final);
  const keep = (await shim.db.query(`select body->>'name' n from onyx.doc_history where user_id = $1 and id = 'cx2' order by n`, [uidA])).rows.map((r) => r.n);
  ok(keep.includes('Edited elsewhere') || keep.includes('First name'), 'the version that was overwritten is still in history', keep);

  section('crew polling is light');
  let aCrew = 0;
  A.on('request', (r) => { if (/rpc\/crew_board/.test(r.url())) aCrew++; });
  await A.evaluate(() => { location.hash = '#crew'; });
  await A.waitForTimeout(17000);
  ok(aCrew >= 1 && aCrew <= 4, 'crew screen refreshes every ~8 seconds, one call each', aCrew);
  await A.evaluate(() => { location.hash = '#history'; });
  await A.waitForTimeout(500);
  aCrew = 0;
  await A.waitForTimeout(10000);
  ok(aCrew === 0, 'no crew polling on other screens', aCrew);

  section('owner tools');
  await A.evaluate(() => { location.hash = '#crew'; }); await A.waitForTimeout(500);
  await A.evaluate(() => openCrewMember(Object.keys(S.board).find((id) => id !== S.uid)));
  await A.waitForSelector('[data-a=removeMember]');
  await A.click('[data-a=removeMember]');
  await A.waitForFunction(() => Object.keys(S.board).length === 1, null, { timeout: 8000 });
  ok(true, 'Alice removes Bob from the crew');
  await B.waitForFunction(() => S.crews.length === 0, null, { timeout: 20000 });
  ok(true, 'Bob\'s app notices he was removed');
  await B.evaluate(() => { location.hash = '#crew'; });
  await B.fill('#crewJoinCode', code.slice(0, 4) + ' ' + code.slice(4).toLowerCase()); await B.click('[data-a=joinCrew]');
  await B.waitForFunction(() => S.crews.length === 1, null, { timeout: 8000 });
  ok(true, 'Bob rejoins with the code typed by hand');

  section('token expiry');
  {
    shim.opts.ttl = 15;
    const C = await mk({ width: 390, height: 844 });
    await C.goto(site.url);
    await signup(C, 'Cara', 'cara@example.com', 'cara-password-1');
    await C.waitForSelector('.nav', { state: 'visible' });
    const r0 = shim.stats.auth['token:refresh_token'] || 0;
    await C.waitForTimeout(20000);
    await C.evaluate(() => { put('exercises', { id: 'cz', name: 'After expiry', custom: true, muscle: 'quads', equipment: 'barbell', instructions: 'x' }); });
    await C.waitForFunction(() => Store.queue.length === 0 && Store.pool === 0 && Store.failed.size === 0, null, { timeout: 10000 });
    ok((shim.stats.auth['token:refresh_token'] || 0) > r0, 'an expired token is refreshed automatically');
    // the stored expiry claims the token is fine, but the server says it is expired: retry once after refreshing
    await C.waitForTimeout(16000);
    await C.evaluate(() => { SB.sess.expires_at = Math.floor(Date.now() / 1000) + 3600; });
    const r1 = shim.stats.auth['token:refresh_token'] || 0;
    await C.evaluate(() => { put('exercises', { id: 'cz2', name: 'After rejection', custom: true, muscle: 'quads', equipment: 'barbell', instructions: 'x' }); });
    await C.waitForFunction(() => Store.queue.length === 0 && Store.pool === 0 && Store.failed.size === 0, null, { timeout: 10000 });
    ok((shim.stats.auth['token:refresh_token'] || 0) > r1, 'a token the server rejects is refreshed and the save is retried');
    ok(await C.evaluate(() => S.authShown) !== true, 'the person stays signed in');
    const uidC = await C.evaluate(() => S.uid);
    ok((await shim.db.query(`select count(*)::int n from onyx.docs where user_id = $1 and id in ('cz','cz2')`, [uidC])).rows[0].n === 2, 'both saves arrived');
    // a refresh token the server no longer knows signs this device out
    await C.evaluate(() => { SB.sess.refresh_token = 'bogus'; SB.sess.expires_at = 1; });
    await C.evaluate(() => { put('exercises', { id: 'cz3', name: 'No session', custom: true, muscle: 'quads', equipment: 'barbell', instructions: 'x' }); });
    await C.waitForSelector('#authForm', { timeout: 10000 });
    ok(/session ended/i.test(await C.textContent('#autherr')), 'a dead session shows the sign-in screen with an explanation');
    shim.opts.ttl = 3600;
    await C.context().close();
  }

  section('changing the password');
  await A.evaluate(() => { location.hash = '#account'; }); await A.waitForSelector('#pwCur');
  await A.fill('#pwCur', 'nope-nope-nope'); await A.fill('#pwNew', 'alice-new-password'); await A.click('[data-a=changePw]');
  await A.waitForTimeout(800);
  ok(/incorrect/i.test(await A.textContent('#toasts')), 'wrong current password is refused', await A.textContent('#toasts'));
  await A.fill('#pwCur', 'alice-password-1'); await A.fill('#pwNew', 'alice-new-password'); await A.click('[data-a=changePw]');
  await A.waitForFunction(() => /Password changed/.test(document.querySelector('#toasts').textContent), null, { timeout: 5000 });
  ok(true, 'password changes with the right current password');
  ok(await A.evaluate(() => S.mode) === 'cloud', 'still signed in after the change');

  section('name change reaches the crew');
  await A.fill('#acctName', 'Alice K'); await A.click('[data-a=renameMe]');
  await B.waitForFunction(() => Object.values(S.board).some((d) => d.name === 'Alice K'), null, { timeout: 20000 });
  ok(true, 'Bob sees the new name');

  section('sign out');
  await A2.evaluate(() => { location.hash = '#account'; }); await A2.waitForSelector('[data-a=logout]');
  const uidA2 = await A2.evaluate(() => S.uid);
  await A2.click('[data-a=logout]');
  await A2.waitForSelector('#authForm', { timeout: 8000 });
  ok(await A2.evaluate((u) => localStorage.getItem('onyx:sb') === null && localStorage.getItem('onyx:cache:' + u) === null, uidA2), 'sign-out removes the session and the saved copy from the device');
  ok(shim.stats.auth['logout:local'] === 1, 'sign-out only ends this device (scope=local)', shim.stats.auth);
  await A2.fill('#authName', 'x').catch(() => {});
  await A2.click('[data-a=authMode][data-m=login]');
  await A2.fill('#authEmail', 'alice@example.com'); await A2.fill('#authPw', 'alice-new-password'); await A2.click('#authGo');
  await A2.waitForSelector('.rail', { state: 'visible' });
  ok(await A2.evaluate(() => Object.keys(S.workouts).length) === 4, 'signing back in with the new password restores everything');

  section('email confirmation switched on by mistake');
  {
    const s2 = await startShim({ confirmEmail: true });
    const st2 = await startSite(s2, { base: '/' });
    const p = await mk({ width: 390, height: 844 });
    await p.goto(st2.url); await signup(p, 'Dee', 'dee@example.com', 'dee-password-1');
    await p.waitForFunction(() => /Confirm email/.test(document.querySelector('#autherr').textContent), null, { timeout: 5000 });
    ok(true, 'explains how to fix it instead of failing silently');
    await p.context().close(); await st2.close(); await s2.close();
  }

  section('the host is down');
  {
    const s3 = await startShim({});
    const st3 = await startSite(s3, { base: '/' });
    const p = await mk({ width: 390, height: 844 });
    await p.goto(st3.url); await signup(p, 'Eli', 'eli@example.com', 'eli-password-1');
    await p.waitForSelector('.nav', { state: 'visible' });
    s3.opts.down = true;
    await p.evaluate(() => { put('exercises', { id: 'e1', name: 'While down', custom: true, muscle: 'quads', equipment: 'barbell', instructions: 'x' }); });
    await p.waitForFunction(() => Store.failed.size === 1, null, { timeout: 8000 });
    ok(true, 'a failed save is kept and retried (server errors, not just no signal)');
    s3.opts.down = false;
    await p.waitForFunction(() => Store.failed.size === 0, null, { timeout: 25000 });
    ok(true, 'it saves once the server is back');
    await p.context().close(); await st3.close(); await s3.close();
  }

  section('installable and opens with no signal');
  {
    const p = await mk({ width: 390, height: 844 }, true);
    await p.goto(site.url); await p.waitForSelector('#authForm');
    await p.click('[data-a=authMode][data-m=login]');
    await p.fill('#authEmail', 'bob@example.com'); await p.fill('#authPw', 'bob-password-22'); await p.click('#authGo');
    await p.waitForSelector('.nav', { state: 'visible' });
    const reg = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return r.scope; });
    ok(reg === site.url, 'service worker covers the sub-path', reg);
    await p.waitForTimeout(1500);
    const mf = await (await fetch(site.url + 'manifest.webmanifest')).json();
    ok(new URL(mf.start_url, site.url + 'manifest.webmanifest').href === site.url, 'manifest start_url is the app folder', mf.start_url);
    for (const i of mf.icons) ok((await fetch(new URL(i.src, site.url))).ok, 'icon ' + i.src + ' exists');
    ok((await fetch(site.url + 'supabase/schema.sql')).status === 404 && (await fetch(site.url + 'test/db.test.js')).status === 404, 'database file and tests are not published');
    await p.context().setOffline(true);
    await p.reload(); await p.waitForSelector('.nav', { state: 'visible', timeout: 10000 });
    ok(await p.evaluate(() => S.user && S.user.name) === 'Bob', 'reopens offline with the saved copy');
    ok(await p.evaluate(() => S.online) === false, 'shows as offline');
    await p.context().setOffline(false);
    await p.context().close();
  }

  section('console');
  ok(errors.length === 0, 'no console errors or CSP violations', errors.slice(0, 5));
  const csp = await (await fetch(site.url)).headers.get('content-security-policy');
  ok(/script-src 'self'/.test(csp) && !/unsafe-eval/.test(csp), 'a strict content security policy was in force', csp);
  ok(site.hits.every((h) => h.startsWith('/onyx-test/')), 'every file was requested from under the sub-path', site.hits.filter((h) => !h.startsWith('/onyx-test/')));

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); await site.close(); await shim.close(); await shim.db.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
