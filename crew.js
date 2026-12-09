/* ===== crew: crews with invite links, a small shared summary and the live leaderboard =====
   Each person's workouts stay private on the server. The only thing shared with a crew is one small summary:
   name, totals, best estimated 1RMs, last few PBs and whether they are training right now. */
const BIG={squat:'barbell-back-squat',bench:'barbell-bench-press',deadlift:'deadlift',ohp:'overhead-press'};
const BIG_LABEL={squat:'Squat',bench:'Bench',deadlift:'Deadlift',ohp:'Press'};
const profile=()=>({name:(S.user&&S.user.name)||'',email:(S.user&&S.user.email)||''});
const cleanName=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,24);
S.board={};S.boardState='idle';S.crewData=null;S.crewId=null;
const Board={last:'',busy:false,dirty:false,timer:null};

function boardSummary(){
  const sessions=D().sessions.filter(w=>!w.sample);
  const wk=weekKey(new Date()),target=weeklyTarget(),counts={},best={};
  let total=0,weekVol=0,weekN=0,lastDay=null;
  sessions.forEach(w=>{
    const k=weekKey(w.day);counts[k]=(counts[k]||0)+1;
    const st=sessionStats(w);total+=st.vol;
    if(k===wk){weekVol+=st.vol;weekN++}
    if(!lastDay||w.day>lastDay)lastDay=w.day;
    (w.exercises||[]).forEach(ex=>{
      const e=entryStats(cleanSets(ex.sets));
      if(e.e1>(best[ex.exId]?best[ex.exId].e1:0))best[ex.exId]={e1:e.e1};
    });
  });
  let k=wk,streak=0;
  if((counts[k]||0)>=target)streak++;
  k=addDays(k,-7);
  while((counts[k]||0)>=target){streak++;k=addDays(k,-7)}
  const lifts={};
  Object.entries(BIG).forEach(([key,id])=>{if(best[id])lifts[key]=Math.round(best[id].e1*10)/10});
  const pbs=D().events.filter(e=>{if(e.baseline)return false;const w=S.workouts[e.wid];return w&&!w.sample&&!w.deleted}).slice(0,4)
    .map(e=>({n:exInfo(e.exId).name,t:pbText(e),d:e.date}));
  const a=S.meta.active;let live=null;
  if(a){
    let sets=0,cur=null;
    (a.exercises||[]).forEach(ex=>{const n=(ex.sets||[]).filter(s=>s.done).length;sets+=n;if(n)cur=ex.name});
    if(!cur&&a.exercises&&a.exercises[0])cur=a.exercises[0].name;
    live={name:a.name,ex:cur||'',sets,ts:Date.now()};
  }
  return {v:1,wk,target,workouts:sessions.length,weekN,weekVol:Math.round(weekVol),total:Math.round(total),streak,lastDay,lifts,pbs,live};
}
function boardDirty(){
  if(typeof shareDirty==='function')shareDirty();
  if(S.mode!=='cloud'||!S.ready)return;
  clearTimeout(Board.timer);Board.timer=setTimeout(()=>boardPush(),2200);
}
function boardNow(){if(S.mode!=='cloud'||!S.ready)return;clearTimeout(Board.timer);boardPush()}
async function boardPush(){
  if(S.mode!=='cloud'||!S.ready||S.online===false)return;
  if(Board.busy){Board.dirty=true;return}
  Board.busy=true;
  try{
    const doc=boardSummary();
    const sig=JSON.stringify({...doc,live:doc.live?{...doc.live,ts:0}:null});
    if(sig!==Board.last){await api('PUT','/api/board',doc);Board.last=sig}
  }catch(e){if(e.status!==0&&e.status!==401)console.warn('crew sync failed',e)}
  Board.busy=false;
  if(Board.dirty){Board.dirty=false;boardDirty()}
}
async function crewLoad(full){
  if(S.mode!=='cloud')return;
  if(full||!S.crewId||!S.crews.length){try{S.crews=(await api('GET','/api/crews')).crews}catch(e){}}
  if(!S.crews.length){S.board={};S.crewData=null;S.crewId=null;S.boardState='ok'}
  else{
    if(!S.crewId||!S.crews.some(c=>c.id===S.crewId)){const saved=ls.get('onyx:crew');S.crewId=S.crews.some(c=>c.id===saved)?saved:S.crews[0].id}
    try{
      const d=await api('GET','/api/crews/'+S.crewId);
      S.crewData=d;const m={};
      d.members.forEach(x=>{m[x.id]={...(x.summary||{}),name:x.name,wk:(x.summary&&x.summary.wk)||''}});
      S.board=m;S.boardState='ok';
      const i=S.crews.findIndex(c=>c.id===S.crewId);if(i>=0)S.crews[i]=d.crew;
    }catch(e){
      if(e.status===404&&!full){return crewLoad(true)} // removed from the crew, or it was deleted
      S.boardState=e.status===0?'offline':'error';
    }
  }
  if(typeof extraPoll==='function')extraPoll();
  if(S.ready&&!S.ui.shared&&(S.route==='crew'||S.route==='home'))requestRender();
}
/* ----- ranking ----- */
const CMET={
  vol:{l:'Volume',u:'kg this week',v:r=>r.weekVol,f:v=>fmtVol(v)},
  ses:{l:'Sessions',u:'this week',v:r=>r.weekN,f:v=>String(v)},
  str:{l:'Streak',u:'weeks',v:r=>r.streak,f:v=>String(v)},
  pwr:{l:'Strength',u:'kg total',v:r=>r.total,f:v=>fmtVol(v)}
};
function crewRows(){
  const wk=weekKey(new Date()),prev=addDays(wk,-7);
  return Object.entries(S.board).filter(([id,d])=>d&&d.name).map(([id,d])=>{
    const cur=d.wk===wk,l=d.lifts||{};
    const live=d.live&&d.live.ts&&Date.now()-d.live.ts<4*3600e3?d.live:null;
    return {id,me:id===S.uid,name:d.name,weekVol:cur?(d.weekVol||0):0,weekN:cur?(d.weekN||0):0,target:d.target||3,
      streak:(cur||d.wk===prev)?(d.streak||0):0,workouts:d.workouts||0,total:(l.squat||0)+(l.bench||0)+(l.deadlift||0),lifts:l,pbs:d.pbs||[],live,lastDay:d.lastDay,total_all:d.total||0};
  });
}
function rankRows(rows,tab){
  const m=CMET[tab];
  return rows.filter(r=>tab!=='pwr'||r.total>0).sort((a,b)=>m.v(b)-m.v(a)||a.name.localeCompare(b.name));
}
function crewSub(r,tab){
  if(r.live)return `<span class="live"><i></i>Training now</span> · ${esc(r.live.ex||r.live.name)}${r.live.sets?` · ${r.live.sets} set${r.live.sets===1?'':'s'}`:''}`;
  if(tab==='vol')return `${r.weekN} session${r.weekN===1?'':'s'} this week · ${r.workouts} total`;
  if(tab==='ses')return `${fmtVol(r.weekVol)} kg lifted · goal ${r.target}`;
  if(tab==='str')return `Goal ${r.target} sessions a week`;
  const bits=['squat','bench','deadlift'].filter(k=>r.lifts[k]).map(k=>`${BIG_LABEL[k]} ${fmtNum(r.lifts[k],0)}`);
  return bits.join(' · ')||'No big three lifts yet';
}
function crewRowHTML(r,i,tab){
  const m=CMET[tab],val=m.v(r);
  return `<button class="li crew-li${r.me?' me':''}" data-a="crewOpen" data-id="${esc(r.id)}"><div class="rank r${i<3?i+1:'x'}">${i+1}</div>
   <div class="grow"><div class="t ell">${esc(r.name)}${r.me?' <span class="chip gold" style="height:20px;font-size:10.5px;margin-left:4px">You</span>':''}</div><div class="s ell">${crewSub(r,tab)}</div></div>
   <div class="r"><div class="num" style="font-size:22px">${m.f(val)}</div><div class="s">${m.u}</div></div></button>`;
}

/* ----- views ----- */
const inviteURL=c=>location.origin+location.pathname.replace(/index\.html$/,'')+'?join='+c.code;
function curCrew(){return S.crews.find(c=>c.id===S.crewId)||null}
function vCrew(){
  if(S.ui.shared)return vShared();
  const tab=S.ui.ctab||'vol',crew=curCrew();
  if(!S.crews.length){
    return `<div class="wrap"><div class="sec-h"><h2>Crew</h2></div><div class="stack">
     <div class="card gold"><h3 style="margin-bottom:6px">Start a crew</h3><div class="muted" style="font-size:13px;margin-bottom:12px">Make a crew, send the invite link to your friends and see each other's weekly volume, streaks and lifts live.</div>
      <div class="row" style="gap:8px"><input class="field" id="crewNewName" maxlength="32" placeholder="Crew name" aria-label="Crew name"><button class="btn sm" data-a="createCrew">Create</button></div></div>
     <div class="card"><h3 style="margin-bottom:6px">Join a crew</h3><div class="muted" style="font-size:13px;margin-bottom:12px">Open the invite link a friend sent you, or enter their code.</div>
      <div class="row" style="gap:8px"><input class="field" id="crewJoinCode" maxlength="12" placeholder="Invite code" autocapitalize="characters" autocomplete="off" aria-label="Invite code"><button class="btn sm" data-a="joinCrew">Join</button></div></div></div></div>`;
  }
  const rows=crewRows(),ranked=rankRows(rows,tab);
  const pills=S.crews.length>1?`<div class="chips">${S.crews.map(c=>`<button class="pill" data-a="selectCrew" data-id="${esc(c.id)}" aria-pressed="${c.id===S.crewId}">${esc(c.name)}</button>`).join('')}</div>`:'';
  const canShare=!!navigator.share;
  const invite=`<div class="card gold"><div class="row sb" style="align-items:flex-start"><div><div class="label">Invite friends to</div><h3 style="margin-top:4px">${esc(crew.name)}</h3></div><span class="chip">${crew.members} member${crew.members===1?'':'s'}</span></div>
   <div class="row" style="gap:8px;margin-top:12px"><div class="field invite-url"><span class="ell">${esc(inviteURL(crew).replace(/^https?:\/\//,''))}</span></div><button class="btn sm" data-a="copyInvite">Copy</button>${canShare?`<button class="btn ghost sm" data-a="shareInvite">Share</button>`:''}</div>
   <div class="muted" style="font-size:12px;margin-top:8px">Anyone with this link can sign up or sign in and join. Code ${esc(crew.code)}</div></div>`;
  const seg=`<div class="seg" role="tablist">${Object.entries(CMET).map(([k,m])=>`<button role="tab" data-a="ctab" data-t="${k}" aria-pressed="${tab===k}">${m.l}</button>`).join('')}</div>`;
  let list='';
  if(S.boardState==='loading'&&!rows.length)list=`<div class="card empty"><div>Connecting to the crew…</div></div>`;
  else if(S.boardState==='error'||S.boardState==='offline')list=`<div class="card empty"><div>${S.boardState==='offline'?'You are offline. The crew updates when you are back online.':'The leaderboard could not be reached. Your own data is safe. Try again in a moment.'}</div></div>`;
  else if(!ranked.length)list=`<div class="card empty"><h3>${rows.length>1?'No one has posted a lift yet':'Be the first on the board'}</h3><div>${tab==='pwr'?'Log squat, bench press or deadlift and your estimated 1RMs are added up here.':'Finish a workout and your numbers appear here for the crew to see, live.'}</div></div>`;
  else list=`<div class="card"><div class="list">${ranked.map((r,i)=>crewRowHTML(r,i,tab)).join('')}</div></div>`;
  const feed=[];
  rows.forEach(r=>r.pbs.forEach(b=>feed.push({name:r.name,me:r.me,...b})));
  feed.sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:0);
  const feedCard=feed.length?`<div class="card"><div class="sec-h" style="margin:0 0 4px"><h2 style="font-size:22px">Latest crew PBs</h2></div><div class="list">${feed.slice(0,6).map(b=>`<div class="li"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="t ell">${esc(b.name)}${b.me?' (you)':''} · ${esc(b.n)}</div><div class="s">${esc(b.t)} · ${fmtDateShort(b.d)}</div></div></div>`).join('')}</div></div>`:'';
  const nowN=rows.filter(r=>r.live).length;
  const leave=S.ui.leaveAsk?`<div class="card inline-confirm"><span class="muted grow">Leave ${esc(crew.name)}? You can rejoin with the invite link.</span><button class="btn danger sm" data-a="leaveCrew">Leave</button><button class="btn dark sm" data-a="leaveNo">Stay</button></div>`
    :`<div class="row" style="justify-content:center;gap:18px"><button class="link" data-a="crewMore">Create or join another crew</button><button class="link" data-a="leaveAsk">Leave this crew</button></div>`;
  const cv=S.ui.cview==='feed'?'feed':'board';
  const viewSeg=`<div class="seg" role="tablist"><button role="tab" data-a="cview" data-v="board" aria-pressed="${cv==='board'}">Leaderboard</button><button role="tab" data-a="cview" data-v="feed" aria-pressed="${cv==='feed'}">Sessions${S.act&&S.act.count>0?` <span class="chip gold" style="height:18px;padding:0 6px;font-size:10.5px">${S.act.count>9?'9+':S.act.count}</span>`:''}</button></div>`;
  const note=shareOn()?'Your name and training totals are shared with this crew, plus the sessions you chose to share (exercises, sets and weights, never your notes). Crew members can comment on them. Turn this off in Account.'
    :'Only your name and training totals are shared with this crew. Your sessions stay private until you choose to share them. Updates appear live.';
  return `<div class="wrap"><div class="sec-h"><h2>Crew</h2>${nowN?`<span class="live"><i></i>${nowN} training now</span>`:`<span class="muted" style="font-size:12px">${rows.length} on the board</span>`}</div>
   <div class="stack">${pills}${invite}${viewSeg}${cv==='feed'?feedView():seg+list+feedCard}
   <div class="muted" style="font-size:12px;text-align:center;padding:4px 8px">${note}</div>${leave}</div></div>`;
}
function crewCard(){
  if(S.mode!=='cloud'||!S.crews.length)return '';
  const rows=rankRows(crewRows(),'vol');
  if(rows.length<2)return '';
  return `<div class="card"><div class="sec-h" style="margin:0 0 4px"><h2 style="font-size:22px">${esc((curCrew()||{name:'Crew'}).name)} this week</h2><button data-a="nav" data-r="crew">Leaderboard</button></div>
   <div class="list">${rows.slice(0,3).map((r,i)=>crewRowHTML(r,i,'vol')).join('')}</div></div>`;
}
function openCrewMember(id){
  const r=crewRows().find(x=>x.id===id);if(!r)return;
  const l=r.lifts,lifts=Object.keys(BIG).filter(k=>l[k]),owner=S.crewData&&S.crewData.crew.owner;
  openSheet(`<div class="row" style="margin-bottom:12px"><div class="rank r1" style="flex:none">${esc(r.name.slice(0,1).toUpperCase())}</div><div class="grow"><h2 style="margin:0;font-size:28px">${esc(r.name)}</h2><div class="muted" style="font-size:12.5px">${r.live?`<span class="live"><i></i>Training now</span> · ${esc(r.live.name)}${r.live.ex?' · '+esc(r.live.ex):''}`:r.lastDay?`Last trained ${fmtDate(r.lastDay)}`:'No workouts yet'}</div></div></div>
   <div class="stats"><div class="card stat" style="background:#0f0f0f"><div class="num" style="font-size:26px">${r.weekN}</div><div class="label">Sessions this week</div></div><div class="card stat" style="background:#0f0f0f"><div class="num" style="font-size:26px">${fmtVol(r.weekVol)}</div><div class="label">kg this week</div></div><div class="card stat" style="background:#0f0f0f"><div class="num" style="font-size:26px">${r.streak}</div><div class="label">Week streak</div></div></div>
   <div class="card" style="margin-top:12px"><div class="label" style="margin-bottom:8px">Best estimated 1RM</div>${lifts.length?`<div class="list">${lifts.map(k=>`<div class="li" style="padding:10px 2px"><div class="grow t">${BIG_LABEL[k]}</div><div class="r num" style="font-size:20px">${fmtNum(l[k],1)} kg</div></div>`).join('')}</div>`:`<div class="muted" style="font-size:13px">No squat, bench, deadlift or press logged yet.</div>`}</div>
   ${r.pbs.length?`<div class="card" style="margin-top:12px"><div class="label" style="margin-bottom:8px">Recent personal bests</div><div class="list">${r.pbs.map(b=>`<div class="li" style="padding:10px 2px"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="t ell">${esc(b.n)}</div><div class="s">${esc(b.t)} · ${fmtDateShort(b.d)}</div></div></div>`).join('')}</div></div>`:''}
   <div class="foot"><div class="row" style="gap:8px"><button class="btn ghost grow" data-a="closeSheet">Close</button>${owner&&!r.me?`<button class="btn danger grow" data-a="removeMember" data-id="${esc(r.id)}">Remove from crew</button>`:''}</div></div>`);
}
function openCrewMore(){
  openSheet(`<h2>Crews</h2><div class="stack">
   <div class="card"><h3 style="margin-bottom:8px">Create a crew</h3><div class="row" style="gap:8px"><input class="field" id="crewNewName" maxlength="32" placeholder="Crew name" aria-label="Crew name"><button class="btn sm" data-a="createCrew">Create</button></div></div>
   <div class="card"><h3 style="margin-bottom:8px">Join with a code</h3><div class="row" style="gap:8px"><input class="field" id="crewJoinCode" maxlength="12" placeholder="Invite code" autocapitalize="characters" autocomplete="off" aria-label="Invite code"><button class="btn sm" data-a="joinCrew">Join</button></div></div></div>
   <div class="foot"><button class="btn ghost" data-a="closeSheet">Close</button></div>`);
}

/* ----- actions ----- */
const CREW_A={
 async createCrew(){
  const n=$('#crewNewName'),v=n&&n.value.trim();if(!v){toast('Give your crew a name');return}
  try{const r=await api('POST','/api/crews',{name:v});S.crews=r.crews;S.crewId=r.id;ls.set('onyx:crew',r.id);closeSheet();toast('Crew created. Share the invite link.');await crewLoad();boardNow();go('crew');render()}
  catch(e){toast(e.message||'Could not create the crew')}
 },
 async joinCrew(){
  const n=$('#crewJoinCode'),v=n&&n.value.trim();if(!v){toast('Enter the invite code');return}
  try{const r=await api('POST','/api/crews/join',{code:v});S.crews=r.crews;S.crewId=r.id;ls.set('onyx:crew',r.id);closeSheet();toast('You joined the crew');await crewLoad();boardNow();go('crew');render()}
  catch(e){toast(e.message||'Could not join')}
 },
 selectCrew(el){S.ui.shared=null;S.crewId=el.dataset.id;ls.set('onyx:crew',S.crewId);S.board={};S.boardState='loading';render();crewLoad()},
 leaveAsk(){S.ui.leaveAsk=true;render()},
 leaveNo(){S.ui.leaveAsk=false;render()},
 async leaveCrew(){
  const id=S.crewId;S.ui.leaveAsk=false;
  try{const r=await api('POST','/api/crews/'+id+'/leave');S.crews=r.crews;S.crewId=null;toast('You left the crew');await crewLoad();render()}catch(e){toast(e.message||'Could not leave')}
 },
 crewMore(){openCrewMore()},
 async copyInvite(){
  const c=curCrew();if(!c)return;const url=inviteURL(c);
  try{await navigator.clipboard.writeText(url);toast('Invite link copied')}catch(e){toast(url,{ms:7000})}
 },
 async shareInvite(){
  const c=curCrew();if(!c)return;
  try{await navigator.share({title:'Join my ONYX crew',text:'Join '+c.name+' on ONYX and train with me.',url:inviteURL(c)})}catch(e){}
 },
 async removeMember(el){
  try{await api('POST','/api/crews/'+S.crewId+'/remove',{user:el.dataset.id});closeSheet();toast('Removed from the crew');await crewLoad()}catch(e){toast(e.message||'Could not remove')}
 },
 ctab(el){S.ui.ctab=el.dataset.t;render()},
 crewOpen(el){openCrewMember(el.dataset.id)},
 async renameMe(){
  const v=cleanName($('#acctName').value);if(!v){toast('Name cannot be empty');return}
  try{await api('PATCH','/api/me',{name:v});S.user.name=v;Store.saveCache();toast('Name saved');boardNow();crewLoad();render()}catch(e){toast(e.message||'Could not save')}
 },
 async changePw(){
  const cur=$('#pwCur').value,nw=$('#pwNew').value;
  try{await api('POST','/api/password',{current:cur,password:nw});$('#pwCur').value='';$('#pwNew').value='';toast('Password changed. Other devices were signed out.')}catch(e){toast(e.message||'Could not change password')}
 }
};
