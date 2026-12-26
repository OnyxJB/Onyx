/* ===== phase 3: crew admin, challenges, hall of fame, milestones, weekly recap, member profiles, notification choices ===== */
const jget=(k,d)=>{try{const v=ls.get(k);return v?JSON.parse(v):d}catch(e){return d}};
const NOTIFY=[['nComments','Comments','Someone comments on one of your sessions'],['nReactions','Reactions','Someone reacts to one of your sessions'],
  ['nChallenges','Challenges','A new challenge starts or one finishes'],['nRecap','Weekly recap','The Sunday recap card on Home'],['nTags','Train with tags','A crew mate adds you to their workout'],['nSessions','Crew sessions','A crew mate logs a session (phone alerts only)']];
const wants=k=>settings()[k]!==false;

/* ---------- pictures ---------- */
function imgFromFile(file){
  return new Promise((ok,bad)=>{
    if(!file||!/^image\//.test(file.type)){bad(new Error('Choose a photo'));return}
    const fr=new FileReader();
    fr.onerror=()=>bad(new Error('That photo could not be read'));
    fr.onload=()=>{
      const img=new Image();
      img.onerror=()=>bad(new Error('That photo could not be read'));
      img.onload=()=>{
        const c=document.createElement('canvas');c.width=c.height=128;
        const g=c.getContext('2d'),m=Math.min(img.width,img.height);
        g.fillStyle='#111';g.fillRect(0,0,128,128);g.drawImage(img,(img.width-m)/2,(img.height-m)/2,m,m,0,0,128,128);
        let q=0.85,d=c.toDataURL('image/jpeg',q);
        while(d.length>26000&&q>0.4){q-=0.1;d=c.toDataURL('image/jpeg',q)}
        ok(d);
      };
      img.src=fr.result;
    };
    fr.readAsDataURL(file);
  });
}
const CImg=jget('onyx:cimg',{});
function crewImgHTML(c,size){
  const x=c&&CImg[c.id];
  return `<span class="av" style="--s:${size}px">${x&&x.img?`<img src="${esc(x.img)}" alt="">`:esc(((c&&c.name)||'?').slice(0,1).toUpperCase())}</span>`;
}
async function crewAfterLoad(d){
  const c=d.crew;
  if(!c.imgv){if(CImg[c.id]){delete CImg[c.id];ls.set('onyx:cimg',JSON.stringify(CImg))}return}
  if(CImg[c.id]&&CImg[c.id].v===c.imgv)return;
  try{const r=await api('GET','/api/crewimg/'+c.id);if(r.img){CImg[c.id]={v:r.imgv,img:r.img};ls.set('onyx:cimg',JSON.stringify(CImg));requestRender()}}catch(e){}
}

/* ---------- joining with approval ---------- */
function notePending(name){
  ls.set('onyx:pending',name||'the crew');
  toast('Request sent. The crew admin needs to approve you.',{ms:6000});
}
function pendingCard(){
  const n=ls.get('onyx:pending');
  if(S.crews.length){if(n)ls.del('onyx:pending');return ''}
  if(!n)return '';
  return `<div class="card gold"><h3 style="margin-bottom:6px">Waiting for approval</h3><div class="muted" style="font-size:13.5px">Your request to join ${esc(n)} has been sent. The crew admin approves new members. You will see the crew here once you are in.</div>
   <button class="link" style="margin-top:10px" data-a="pendingClear">Dismiss</button></div>`;
}

/* ---------- pinned announcement and admin banner ---------- */
function announceHTML(){
  const c=curCrew();if(!c)return '';
  let h='';
  if(c.owner&&c.pending>0)h+=`<button class="card gold" style="text-align:left;width:100%" data-a="manageOpen"><div class="row sb"><div><div class="label">Join requests</div><div style="margin-top:4px;font-weight:700">${c.pending} ${c.pending===1?'person wants':'people want'} to join</div></div><span class="chip gold">Review</span></div></button>`;
  if(c.announcement)h+=`<div class="card gold"><div class="label" style="margin-bottom:6px">Pinned by the admin</div><div style="white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.45">${esc(c.announcement)}</div></div>`;
  return h;
}

/* ---------- manage crew (admin) ---------- */
function openManage(){
  const c=curCrew();if(!c||!c.owner)return;
  S.ui.mgAppr=!!c.approval;S.ui.regenAsk=false;
  const members=((S.crewData&&S.crewData.members)||[]).filter(m=>m.id!==S.uid);
  openSheet(`<h2>Manage crew</h2><div class="stack">
   <div class="row" style="gap:14px">${crewImgHTML(c,60)}<div class="grow"><label class="btn dark sm" style="display:inline-flex;cursor:pointer">Change picture<input type="file" id="cimgfile" accept="image/*" hidden></label>
    ${CImg[c.id]&&CImg[c.id].img?`<button class="link" style="margin-left:12px" data-a="mgImgRemove">Remove</button>`:''}</div></div>
   <label class="stack" style="gap:6px"><span class="label">Crew name</span><input class="field" id="mgName" maxlength="32" value="${esc(c.name)}"></label>
   <label class="stack" style="gap:6px"><span class="label">Pinned announcement</span><textarea class="field" id="mgAnn" maxlength="280" placeholder="Shown at the top of the leaderboard for everyone">${esc(c.announcement||'')}</textarea></label>
   <div class="stack" style="gap:6px"><span class="label">New members need your approval</span><div class="row" style="gap:6px"><button class="pill" data-a="mgAppr" data-v="1" aria-pressed="${!!c.approval}">On</button><button class="pill" data-a="mgAppr" data-v="0" aria-pressed="${!c.approval}">Off</button></div></div>
   <button class="btn" data-a="crewSave">Save</button>
   <div class="card" id="reqbox" style="padding:12px 16px"><div class="label">Join requests</div><div class="muted" style="font-size:13px;margin-top:6px">Loading…</div></div>
   <div class="card" style="padding:12px 16px"><div class="label" style="margin-bottom:6px">Members</div>${members.length?`<div class="list">${members.map(m=>`<div class="li" style="padding:8px 2px">${avHTML(m.id,m.name,32)}<div class="grow t ell">${esc(m.name)}</div><button class="btn danger sm" data-a="removeMember" data-id="${esc(m.id)}">Remove</button></div>`).join('')}</div>`:`<div class="muted" style="font-size:13px">Just you so far.</div>`}</div>
   <div class="card" style="padding:12px 16px"><div class="label">Invite code</div><div class="num" style="font-size:26px;margin:6px 0">${esc(c.code)}</div>
    <div class="muted" style="font-size:12.5px;margin-bottom:10px">Making a new code stops the old code and link from working. People already in the crew stay in.</div>
    <button class="btn ${'dark'} sm" data-a="regenGo" id="regenBtn">New invite code</button></div>
   </div><div class="foot"><button class="btn ghost" data-a="closeSheet">Close</button></div>`,sh=>{
    const f=$('#cimgfile',sh);if(f)f.onchange=async e=>{
      const file=e.target.files&&e.target.files[0];e.target.value='';
      try{const img=await imgFromFile(file);const r=await api('POST','/api/crewadmin/'+c.id+'/image',{img});CImg[c.id]={v:r.imgv,img};ls.set('onyx:cimg',JSON.stringify(CImg));toast('Crew picture updated');await crewLoad();openManage()}
      catch(err){toast(err.message||'Could not save the picture')}
    };
  });
  paintReqs();
}
async function paintReqs(){
  const c=curCrew(),box=$('#reqbox');if(!c||!box)return;
  try{
    const r=await api('GET','/api/crewadmin/'+c.id+'/requests');const b=$('#reqbox');if(!b)return;
    b.innerHTML=`<div class="label">Join requests</div>${r.requests.length?`<div class="list" style="margin-top:6px">${r.requests.map(x=>`<div class="li" style="padding:8px 2px"><div class="grow t ell">${esc(x.name)}</div><button class="btn sm" data-a="reqYes" data-id="${esc(x.id)}">Approve</button><button class="btn dark sm" data-a="reqNo" data-id="${esc(x.id)}">Decline</button></div>`).join('')}</div>`:`<div class="muted" style="font-size:13px;margin-top:6px">No one is waiting.</div>`}`;
  }catch(e){const b=$('#reqbox');if(b)b.innerHTML=`<div class="label">Join requests</div><div class="muted" style="font-size:13px;margin-top:6px">Could not load requests.</div>`}
}
async function decideReq(id,ok){
  const c=curCrew();if(!c)return;
  try{await api('POST','/api/crewadmin/'+c.id+'/decide',{user:id,ok});toast(ok?'Approved. They are in.':'Declined');await crewLoad(true);paintReqs()}
  catch(e){toast(e.message||'Could not update the request')}
}

/* ---------- challenges ---------- */
const CH_M={sessions:{l:'Sessions',u:'sessions',f:v=>String(v)},volume:{l:'Volume',u:'kg lifted',f:v=>fmtVol(v)},sets:{l:'Sets',u:'sets',f:v=>String(v)},
  minutes:{l:'Training time',u:'',f:v=>fmtMins(Math.round(v))},pbs:{l:'Personal bests',u:'PBs',f:v=>String(v)}};
S.chal={crew:'',list:[],owner:false,ts:0,busy:false};
let chalSeq=0;
async function chalLoad(force,maxAge){
  if(S.mode!=='cloud'||!S.crewId)return;
  if(!force&&(S.chal.busy||(S.chal.crew===S.crewId&&Date.now()-S.chal.ts<(maxAge||30000))))return;
  S.chal.busy=true;const id=S.crewId,my=++chalSeq;
  try{
    const r=await api('GET','/api/challenges/'+id);
    if(S.crewId===id&&my===chalSeq){S.chal={crew:id,list:r.challenges||[],owner:!!r.owner,ts:Date.now(),busy:false};chalNotify();requestRender();return}
  }catch(e){if(my===chalSeq)S.chal.ts=Date.now()}
  if(my===chalSeq)S.chal.busy=false;
}
function chalNotify(){
  const key='onyx:chalseen:'+S.uid+':'+S.crewId,seen=jget(key,null),ids=S.chal.list.map(c=>c.id+(c.final?'f':''));
  if(seen===null){ls.set(key,JSON.stringify(ids));return}
  const fresh=S.chal.list.filter(c=>!c.mine&&!seen.includes(c.id+(c.final?'f':'')));
  if(fresh.length&&wants('nChallenges')){
    const c=fresh[0];
    toast(null,{ms:7000,html:`<button class="link" style="text-align:left;display:block;width:100%" data-a="chalGo"><div style="font-weight:700">${c.final?esc(c.name)+' has finished':'New challenge: '+esc(c.name)}</div><div class="muted" style="font-weight:500;font-size:13px;margin-top:2px">${c.final&&c.winner?esc(c.winner.name)+' won':esc(CH_M[c.metric].l)+' · tap to see'}</div></button>`});
  }
  ls.set(key,JSON.stringify(ids));
}
function chalStatus(c){
  const t=dnum(dayKey(new Date())),s=dnum(c.starts),e=dnum(c.ends);
  if(t<s)return {k:'soon',txt:`Starts in ${s-t} day${s-t===1?'':'s'}`};
  if(t>e)return {k:'done',txt:c.final?'Finished':'Finished, final scores soon'};
  const left=e-t+1;return {k:'live',txt:left===1?'Last day':`${left} days left`};
}
function chalRange(c){return fmtDateShort(c.starts)+' to '+fmtDateShort(c.ends)}
function chalCard(c,compact){
  const m=CH_M[c.metric],st=chalStatus(c),sc=c.scores||[],me=sc.find(x=>x.id===S.uid);
  const rows=(compact?sc.slice(0,3):sc).map((x,i)=>`<div class="li" style="padding:8px 2px;${x.id===S.uid?'background:rgba(212,175,55,.06);border-radius:10px;padding-left:8px;padding-right:8px':''}"><div class="rank r${i<3?i+1:'x'}" style="width:28px;height:28px;font-size:13px">${i+1}</div>${avHTML(x.id,x.name,30)}<div class="grow t ell">${esc(x.name)}${x.id===S.uid?' (you)':''}</div><div class="r num" style="font-size:19px">${m.f(x.v)}<span class="muted" style="font-size:11px"> ${m.u}</span></div></div>`).join('');
  const prog=c.target&&me?`<div style="margin:10px 0 4px"><div class="row sb" style="font-size:12px;color:var(--muted);margin-bottom:5px"><span>Your progress</span><span>${m.f(me.v)} of ${m.f(c.target)}${me.v>=c.target?' · Done':''}</span></div><div class="bar"><i style="width:${Math.min(100,Math.round(me.v/c.target*100))}%"></i></div></div>`:'';
  const win=c.final&&c.winner?`<div class="row" style="gap:8px;margin:10px 0 2px;color:var(--gold)">${ic('trophy')}<b>Winner: ${esc(c.winner.name)}</b><span class="muted">${m.f(c.winner.v)} ${m.u}</span></div>`:c.final?`<div class="muted" style="font-size:13px;margin-top:10px">No one scored.</div>`:'';
  const del=!compact&&(c.mine||S.chal.owner)?`<button class="link" style="margin-top:8px;font-size:13px" data-a="chalDel" data-id="${esc(c.id)}">${S.ui.chalAsk===c.id?'Tap again to delete':'Delete'}</button>`:'';
  return `<div class="card${st.k==='live'?' gold':''}"><div class="row sb" style="align-items:flex-start"><div><h3 style="font-size:22px">${esc(c.name)}</h3><div class="muted" style="font-size:12.5px;margin-top:2px">${m.l} · ${chalRange(c)}${c.byName?' · by '+esc(c.byName):''}</div></div><span class="chip${st.k==='live'?' gold':''}">${st.txt}</span></div>
   ${c.target?`<div class="muted" style="font-size:12.5px;margin-top:6px">Target ${m.f(c.target)} ${m.u}</div>`:''}${prog}${win}
   <div class="list" style="margin-top:8px">${rows||'<div class="muted" style="font-size:13px">No scores yet.</div>'}</div>${del}</div>`;
}
function chalView(){
  const loaded=S.chal.crew===S.crewId,list=loaded?S.chal.list:[];
  const live=list.filter(c=>chalStatus(c).k!=='done'),done=list.filter(c=>chalStatus(c).k==='done');
  let h=`<div class="row sb"><div class="muted" style="font-size:13px">Compete with your crew. Scores update on their own as everyone trains.</div><button class="btn sm" data-a="chalNew" style="flex:none">${ic('plus')}New</button></div>`;
  if(!loaded)h+=`<div class="card empty"><div>Loading challenges…</div></div>`;
  else if(!list.length)h+=`<div class="card empty"><h3>No challenges yet</h3><div>Start one: most sessions this week, most volume this month, or a target the whole crew chases.</div></div>`;
  else h+=live.map(c=>chalCard(c)).join('')+(done.length?`<div class="label" style="margin-top:6px">Finished</div>`+done.slice(0,5).map(c=>chalCard(c)).join(''):'');
  return h;
}
function homeChal(){
  if(S.chal.crew!==S.crewId)return '';
  const live=S.chal.list.filter(c=>chalStatus(c).k==='live').slice(0,2);
  if(!live.length)return '';
  return live.map(c=>`<button class="card gold" style="text-align:left;width:100%" data-a="chalGo"><div class="row sb"><div class="label">Challenge</div><span class="chip gold">${chalStatus(c).txt}</span></div><div class="row sb" style="margin-top:6px;align-items:flex-end"><h3 style="font-size:22px">${esc(c.name)}</h3><div class="muted" style="font-size:13px;text-align:right">${esc((c.scores[0]&&c.scores[0].v>0)?'Leading: '+c.scores[0].name:CH_M[c.metric].l)}</div></div></button>`).join('');
}
const CH_RANGES=[['week','This week'],['month','This month'],['d7','Next 7 days'],['d14','Next 14 days'],['d30','Next 30 days']];
function chalDates(k){
  const t=dayKey(new Date());
  if(k==='week'){const s=weekKey(new Date());return [s,addDays(s,6)]}
  if(k==='month'){const y=+t.slice(0,4),m=+t.slice(5,7),last=new Date(y,m,0).getDate();return [t.slice(0,8)+'01',t.slice(0,8)+pad(last)]}
  const n={d7:7,d14:14,d30:30}[k]||7;return [t,addDays(t,n-1)];
}
function openChalSheet(){
  const d=S.ui.chd||(S.ui.chd={m:'sessions',r:'week'});
  openSheet(`<h2>New challenge</h2><div class="stack">
   <label class="stack" style="gap:6px"><span class="label">Name</span><input class="field" id="chName" maxlength="40" placeholder="e.g. Most sessions" value="${esc(d.name||'')}"></label>
   <div class="stack" style="gap:6px"><span class="label">What counts</span><div class="chips" style="flex-wrap:wrap;overflow:visible">${Object.entries(CH_M).map(([k,m])=>`<button class="pill" data-a="chM" data-k="${k}" aria-pressed="${d.m===k}">${m.l}</button>`).join('')}</div></div>
   <div class="stack" style="gap:6px"><span class="label">How long</span><div class="chips" style="flex-wrap:wrap;overflow:visible">${CH_RANGES.map(([k,l])=>`<button class="pill" data-a="chR" data-k="${k}" aria-pressed="${d.r===k}">${l}</button>`).join('')}</div></div>
   <label class="stack" style="gap:6px"><span class="label">Target (optional)</span><input class="field" id="chTarget" inputmode="decimal" placeholder="e.g. 10" value="${esc(d.t||'')}"><span class="muted" style="font-size:12px">${d.m==='volume'?'In kg.':d.m==='minutes'?'In minutes.':'A number to chase. Leave empty to just see who wins.'}</span></label>
   </div><div class="foot"><div class="row" style="gap:8px"><button class="btn ghost grow" data-a="closeSheet">Cancel</button><button class="btn grow" data-a="chalMake">Start challenge</button></div></div>`);
}
function chalKeep(){const d=S.ui.chd||(S.ui.chd={m:'sessions',r:'week'});const n=$('#chName'),t=$('#chTarget');if(n)d.name=n.value;if(t)d.t=t.value}

/* ---------- hall of fame ---------- */
const HOF_K=[['squat','Squat','kg est. 1RM',v=>fmtNum(v,1)],['bench','Bench press','kg est. 1RM',v=>fmtNum(v,1)],['deadlift','Deadlift','kg est. 1RM',v=>fmtNum(v,1)],
  ['ohp','Overhead press','kg est. 1RM',v=>fmtNum(v,1)],['streak','Longest streak','weeks in a row',v=>String(v)],['day_volume','Biggest training day','kg in one day',v=>fmtVol(v)],
  ['total_volume','Most lifted ever','kg in total',v=>fmtVol(v)],['workouts','Most workouts','workouts logged',v=>String(v)]];
S.hof={crew:'',data:null,ts:0,busy:false};
async function hofLoad(force){
  if(S.mode!=='cloud'||!S.crewId||S.hof.busy)return;
  if(!force&&S.hof.crew===S.crewId&&Date.now()-S.hof.ts<45000)return;
  S.hof.busy=true;const id=S.crewId;
  try{const r=await api('GET','/api/hof/'+id);if(S.crewId===id){S.hof={crew:id,data:r,ts:Date.now(),busy:false};requestRender();return}}
  catch(e){S.hof.ts=Date.now()}
  S.hof.busy=false;
}
function hofView(){
  if(S.hof.crew!==S.crewId||!S.hof.data)return `<div class="card empty"><div>Loading the hall of fame…</div></div>`;
  const rec=S.hof.data.records||{},wins=S.hof.data.winners||[];
  const cards=HOF_K.filter(([k])=>rec[k]&&rec[k].length).map(([k,l,u,f])=>{
    const h=rec[k],top=h[0],prev=h.slice(1,4);
    return `<div class="card"><div class="row" style="gap:12px;align-items:center"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="label">${l}</div><div class="row" style="gap:8px;margin-top:4px">${avHTML(top.id,top.name,26)}<b>${esc(top.name)}${top.id===S.uid?' (you)':''}</b></div></div><div class="r"><div class="num" style="font-size:26px">${f(top.v)}</div><div class="s muted" style="font-size:11px">${u}</div></div></div>
     <div class="muted" style="font-size:12px;margin-top:8px">Set ${fmtDateShort(top.at)}</div>
     ${prev.length?`<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px">${prev.map(p=>`<div class="row sb" style="font-size:12.5px;color:var(--muted);padding:2px 0"><span>${esc(p.name)} · ${fmtDateShort(p.at)}</span><span>${f(p.v)}</span></div>`).join('')}</div>`:''}</div>`;
  }).join('');
  const w=wins.length?`<div class="card"><div class="label" style="margin-bottom:6px">Challenge winners</div><div class="list">${wins.map(x=>`<div class="li" style="padding:10px 2px"><div class="pbmark">${ic('star')}</div><div class="grow"><div class="t ell">${esc(x.name)}</div><div class="s">${x.winner?esc(x.winner.name)+' · '+CH_M[x.metric].f(x.winner.v)+' '+CH_M[x.metric].u:'No winner'}</div></div><div class="s muted">${fmtDateShort(x.ends)}</div></div>`).join('')}</div></div>`:'';
  if(!cards&&!w)return `<div class="card empty"><h3>No records yet</h3><div>Records appear once people log lifts. They are kept for good, even after they are beaten.</div></div>`;
  return `<div class="muted" style="font-size:13px">The crew's best ever. When a record is beaten, the old holder stays in the history.</div>${cards}${w}`;
}

/* ---------- milestones ---------- */
const ACH_DEFS=[['w10','10 workouts','workouts',10],['w50','50 workouts','workouts',50],['w100','100 workouts','workouts',100],
  ['b100','100 kg bench press','bench',100],['s150','150 kg squat','squat',150],['d200','200 kg deadlift','deadlift',200],['p10','10 personal bests','pbs',10]];
let _ach={ver:-1,list:[]};
function achievements(){
  if(_ach.ver===S.ver)return _ach.list;
  const d=D(),ses=d.sessions.filter(w=>!w.sample),got={},best={squat:0,bench:0,deadlift:0},cur={};
  const mark=(id,w)=>{if(!got[id])got[id]={day:w.day,wid:w.id}};
  const lift={'barbell-back-squat':'squat','barbell-bench-press':'bench','deadlift':'deadlift'};
  ses.forEach((w,i)=>{
    if(i+1===10)mark('w10',w);if(i+1===50)mark('w50',w);if(i+1===100)mark('w100',w);
    (w.exercises||[]).forEach(ex=>{const k=lift[ex.exId];if(!k)return;cleanSets(ex.sets).forEach(s=>{if(s.r>=1&&s.w>best[k])best[k]=s.w});});
    if(best.bench>=100)mark('b100',w);if(best.squat>=150)mark('s150',w);if(best.deadlift>=200)mark('d200',w);
  });
  const evs=d.events.filter(e=>{if(e.baseline)return false;const w=S.workouts[e.wid];return w&&!w.sample&&!w.deleted}).sort((a,b)=>a.ts<b.ts?-1:a.ts>b.ts?1:0);
  if(evs.length>=10)got.p10={day:evs[9].date,wid:evs[9].wid};
  cur.workouts=ses.length;cur.bench=best.bench;cur.squat=best.squat;cur.deadlift=best.deadlift;cur.pbs=evs.length;
  const list=ACH_DEFS.map(([id,label,key,target])=>({id,label,target,now:Math.min(cur[key]||0,target),...(got[id]||{})}));
  _ach={ver:S.ver,list};return list;
}
const achLabel=id=>{const x=ACH_DEFS.find(a=>a[0]===id);return x?x[1]:''};
function achCard(){
  const list=achievements(),n=list.filter(a=>a.day).length;
  return `<div class="card"><div class="sec-h" style="margin:0 0 8px"><h2 style="font-size:22px">Milestones</h2><span class="muted" style="font-size:12px">${n} of ${list.length}</span></div>
   <div class="achgrid">${list.map(a=>`<div class="ach${a.day?' on':''}"><div class="achi">${ic(a.day?'trophy':'flame')}</div><div class="achl">${esc(a.label)}</div><div class="achs">${a.day?fmtDateShort(a.day):fmtNum(a.now,0)+' / '+a.target}</div></div>`).join('')}</div></div>`;
}
function newMilestones(wid){return achievements().filter(a=>a.wid===wid)}

/* ---------- weekly recap ---------- */
function recapData(offset){
  const ws=addDays(weekKey(new Date()),-7*offset),s=dnum(ws),e=s+6,ps=s-7,pe=s-1;
  const rows=Object.entries(S.board).filter(([id,d])=>d&&d.name).map(([id,d0])=>{
    const me=id===S.uid,d=me?{...d0,...boardSummary()}:d0;let ses=0,vol=0,pbs=0,mins=0,pv=0;
    (d.days||[]).forEach(r=>{if(r[0]>=s&&r[0]<=e){ses+=r[1];vol+=r[2];mins+=r[4]}else if(r[0]>=ps&&r[0]<=pe)pv+=r[2]});
    (d.pbd||[]).forEach(n=>{if(n>=s&&n<=e)pbs++});
    return {id,me,name:d0.name,ses,vol,pbs,mins,pv};
  });
  return {ws,we:addDays(ws,6),rows};
}
function recapHTML(offset){
  const r=recapData(offset),rows=r.rows,top=(k)=>{const m=Math.max(0,...rows.map(x=>x[k]));return m>0?rows.filter(x=>x[k]===m):[]};
  const sum=k=>rows.reduce((t,x)=>t+x[k],0),me=rows.find(x=>x.me);
  const hl=(label,k,fmt)=>{const w=top(k);return w.length?`<div class="li" style="padding:10px 2px"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="label">${label}</div><div class="t ell">${w.map(x=>esc(x.name)).join(', ')}</div></div><div class="r num" style="font-size:22px">${fmt(w[0][k])}</div></div>`:''};
  const ch=(S.chal.crew===S.crewId?S.chal.list:[]).filter(c=>c.winner&&c.ends>=r.ws&&c.ends<=r.we);
  const delta=me&&me.pv>0?Math.round((me.vol-me.pv)/me.pv*100):null;
  return `<h2>Weekly recap</h2><div class="muted" style="margin:-6px 0 14px">${fmtDateShort(r.ws)} to ${fmtDateShort(r.we)}${offset===0?' (this week so far)':''}</div>
   <div class="stats" style="grid-template-columns:repeat(3,1fr)"><div class="card stat" style="background:#0f0f0f"><div class="num" style="font-size:26px">${sum('ses')}</div><div class="label">Crew sessions</div></div><div class="card stat" style="background:#0f0f0f"><div class="num" style="font-size:26px">${fmtVol(sum('vol'))}</div><div class="label">kg lifted</div></div><div class="card stat" style="background:#0f0f0f"><div class="num" style="font-size:26px">${sum('pbs')}</div><div class="label">New PBs</div></div></div>
   <div class="list" style="margin-top:12px">${hl('Most volume','vol',v=>fmtVol(v)+' kg')}${hl('Most sessions','ses',v=>String(v))}${hl('Most personal bests','pbs',v=>String(v))}</div>
   ${ch.length?`<div class="card" style="margin-top:12px"><div class="label" style="margin-bottom:6px">Challenge winners</div>${ch.map(c=>`<div class="row sb" style="padding:4px 0"><span>${esc(c.name)}</span><b>${esc(c.winner.name)}</b></div>`).join('')}</div>`:''}
   ${me?`<div class="card gold" style="margin-top:12px"><div class="label">Your week</div><div class="row" style="gap:18px;margin-top:8px;flex-wrap:wrap"><div><span class="num" style="font-size:28px">${me.ses}</span> <span class="muted">sessions</span></div><div><span class="num" style="font-size:28px">${fmtVol(me.vol)}</span> <span class="muted">kg</span></div><div><span class="num" style="font-size:28px">${me.pbs}</span> <span class="muted">PBs</span></div></div>
    ${delta!=null?`<div class="muted" style="font-size:13px;margin-top:8px">${delta===0?'The same volume as the week before.':(delta>0?'Up ':'Down ')+Math.abs(delta)+'% on volume from the week before.'}</div>`:''}</div>`:''}
   ${!sum('ses')?`<div class="muted" style="text-align:center;margin-top:12px">No sessions in this week yet.</div>`:''}
   <div class="foot"><button class="btn ghost" data-a="closeSheet">Close</button></div>`;
}
function recapOffset(){const d=new Date().getDay();return d===0?0:d===1?1:null} // Sunday: this week. Monday: the week just finished.
function recapCard(){
  if(!S.crews.length||!wants('nRecap'))return '';
  const o=recapOffset();if(o==null)return '';
  const key='onyx:recap:'+S.uid+':'+addDays(weekKey(new Date()),-7*o);
  if(ls.get(key))return '';
  const r=recapData(o),tot=r.rows.reduce((t,x)=>t+x.ses,0);
  if(!tot)return '';
  return `<div class="card gold"><div class="row sb"><div class="label">Weekly recap</div><button class="link" style="font-size:12px" data-a="recapHide" data-k="${key}">Hide</button></div>
   <div style="margin:6px 0 12px;font-size:15px">${o===0?'Your crew has done':'Last week your crew did'} <b>${tot}</b> session${tot===1?'':'s'} ${o===0?'this week':''}. See who led.</div><button class="btn sm" data-a="recapOpen" data-o="${o}">Open the recap</button></div>`;
}

/* ---------- member profile ---------- */
function openMemberProfile(id){
  const r=crewRows().find(x=>x.id===id),d0=S.board[id];if(!r||!d0)return;
  const ctx=lbCtx(),d=id===S.uid?{...d0,...boardSummary()}:d0,wk=lbAgg(d,'week',ctx),mo=lbAgg(d,'month',ctx),al=lbAgg(d,'all',ctx);
  const l=r.lifts,lifts=Object.keys(BIG).filter(k=>l[k]),owner=S.crewData&&S.crewData.crew.owner;
  const ach=(d.ach||[]).filter(a=>achLabel(a[0]));
  const sess=(S.feed.id===S.crewId?S.feed.items:[]).filter(i=>i.owner===id).slice(0,4);
  const tile=(n,lab)=>`<div class="card stat" style="background:#0f0f0f"><div class="num" style="font-size:26px">${n}</div><div class="label">${lab}</div></div>`;
  openSheet(`<div class="row" style="gap:14px;margin-bottom:14px">${avHTML(id,r.name,64,true)}<div class="grow"><h2 style="margin:0;font-size:28px">${esc(r.name)}</h2><div class="muted" style="font-size:12.5px">${r.live?`<span class="live"><i></i>Training now</span> · ${esc(r.live.name)}${r.live.ex?' · '+esc(r.live.ex):''}`:r.lastDay?`Last trained ${fmtDate(r.lastDay)}`:'No workouts yet'}</div></div></div>
   <div class="stats">${tile(wk.ses,'This week')}${tile(mo.ses,'This month')}${tile(al.ses,'All time')}</div>
   <div class="stats" style="margin-top:8px">${tile(fmtVol(wk.vol),'kg this week')}${tile(r.streak,'Week streak')}${tile(al.pbs,'PBs')}</div>
   <div class="card" style="margin-top:12px"><div class="label" style="margin-bottom:8px">Best estimated 1RM</div>${lifts.length?`<div class="list">${lifts.map(k=>`<div class="li" style="padding:10px 2px"><div class="grow t">${BIG_LABEL[k]}</div><div class="r num" style="font-size:20px">${fmtNum(l[k],1)} kg</div></div>`).join('')}</div>`:`<div class="muted" style="font-size:13px">No squat, bench, deadlift or press logged yet.</div>`}</div>
   ${ach.length?`<div class="card" style="margin-top:12px"><div class="label" style="margin-bottom:8px">Milestones</div><div class="row wrap" style="gap:6px">${ach.map(a=>`<span class="chip gold">${ic('trophy')}${esc(achLabel(a[0]))}</span>`).join('')}</div></div>`:''}
   ${r.pbs.length?`<div class="card" style="margin-top:12px"><div class="label" style="margin-bottom:8px">Recent personal bests</div><div class="list">${r.pbs.map(b=>`<div class="li" style="padding:10px 2px"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="t ell">${esc(b.n)}</div><div class="s">${esc(b.t)} · ${fmtDateShort(b.d)}</div></div></div>`).join('')}</div></div>`:''}
   ${sess.length?`<div class="card" style="margin-top:12px"><div class="label" style="margin-bottom:8px">Recent sessions</div><div class="list">${sess.map(i=>`<button class="li" data-a="openShared" data-o="${esc(i.owner)}" data-w="${esc(i.wid)}"><div class="grow"><div class="t ell">${esc((i.body||{}).name||'Workout')}</div><div class="s">${esc(i.day?fmtDate(i.day):'')}</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>`).join('')}</div></div>`:''}
   <div class="foot"><div class="row" style="gap:8px"><button class="btn ghost grow" data-a="closeSheet">Close</button>${owner&&id!==S.uid?`<button class="btn danger grow" data-a="removeMember" data-id="${esc(id)}">Remove from crew</button>`:''}</div></div>`);
}

/* ---------- notification choices ---------- */
function notifyCard(){
  return `<div class="card"><h3 style="margin-bottom:6px">Notifications</h3><div class="muted" style="font-size:13px;margin-bottom:12px">Choose what ONYX tells you about.</div>${typeof pushRow==='function'?pushRow():''}
   <div class="list">${NOTIFY.map(([k,l,s])=>`<div class="li" style="padding:10px 2px"><div class="grow"><div class="t">${l}</div><div class="s">${s}</div></div><div class="row" style="gap:6px"><button class="pill" data-a="notifySet" data-k="${k}" data-v="1" aria-pressed="${wants(k)}">On</button><button class="pill" data-a="notifySet" data-k="${k}" data-v="0" aria-pressed="${!wants(k)}">Off</button></div></div>`).join('')}</div></div>`;
}

/* ---------- leaderboard tabs ---------- */
function lbTabs(){
  const v=S.ui.lbv||'board';
  return `<div class="seg" role="tablist">${[['board','Board'],['chal','Challenges'],['hof','Hall of Fame']].map(([k,l])=>`<button role="tab" data-a="lbv" data-k="${k}" aria-pressed="${v===k}">${l}</button>`).join('')}</div>`;
}
function lbBody(feedCard){
  const v=S.ui.lbv||'board';
  if(v==='chal')return chalView();
  if(v==='hof')return hofView();
  const rc=`<div class="row" style="gap:8px;align-items:center"><span class="label grow">Weekly recap</span><button class="pill" data-a="recapOpen" data-o="0">This week</button><button class="pill" data-a="recapOpen" data-o="1">Last week</button></div>`;
  return lbView()+rc+feedCard;
}
function p3After(){
  if(S.mode!=='cloud'||!S.crewId||S.ui.shared)return;
  if(S.route==='crew'&&S.ui.lbv==='chal')chalLoad(false,9000);
  else if(S.route==='crew'&&S.ui.lbv==='hof')hofLoad();
  else if(S.route==='home'||S.route==='crew')chalLoad();
}

Object.assign(EXTRA_A,{
  lbv(el){S.ui.lbv=el.dataset.k;if(S.ui.lbv==='chal')chalLoad(true);if(S.ui.lbv==='hof')hofLoad(true);render()},
  pendingClear(){ls.del('onyx:pending');render()},
  manageOpen(){openManage()},
  mgAppr(el){S.ui.mgAppr=el.dataset.v==='1';$$('[data-a=mgAppr]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.v==='1')===S.ui.mgAppr)))},
  async crewSave(){
    const c=curCrew();if(!c)return;
    const name=cleanName($('#mgName').value),ann=($('#mgAnn').value||'').trim();
    if(!name){toast('Give the crew a name');return}
    try{
      await api('POST','/api/crewadmin/'+c.id+'/settings',{name,approval:!!S.ui.mgAppr});
      if(ann!==(c.announcement||''))await api('POST','/api/crewadmin/'+c.id+'/announce',{text:ann});
      closeSheet();toast('Crew saved');await crewLoad(true);render();
    }catch(e){toast(e.message||'Could not save')}
  },
  async mgImgRemove(){
    const c=curCrew();if(!c)return;
    try{await api('POST','/api/crewadmin/'+c.id+'/image',{img:''});delete CImg[c.id];ls.set('onyx:cimg',JSON.stringify(CImg));toast('Picture removed');await crewLoad();openManage()}catch(e){toast(e.message||'Could not remove')}
  },
  async regenGo(){
    const c=curCrew();if(!c)return;
    if(!S.ui.regenAsk){S.ui.regenAsk=true;const b=$('#regenBtn');if(b){b.textContent='Tap again to confirm';b.className='btn danger sm'}return}
    try{const r=await api('POST','/api/crewadmin/'+c.id+'/code');S.crews=r.crews;toast('New invite code made');await crewLoad();openManage()}catch(e){toast(e.message||'Could not make a new code')}
  },
  reqYes(el){decideReq(el.dataset.id,true)},
  reqNo(el){decideReq(el.dataset.id,false)},
  chalGo(){S.ui.lbv='chal';S.ui.shared=null;go('crew');render()},
  chalNew(){openChalSheet()},
  chM(el){chalKeep();S.ui.chd.m=el.dataset.k;openChalSheet()},
  chR(el){chalKeep();S.ui.chd.r=el.dataset.k;openChalSheet()},
  async chalMake(){
    chalKeep();const d=S.ui.chd,name=cleanName(d.name);
    if(!name){toast('Name your challenge');return}
    const [starts,ends]=chalDates(d.r),t=String(d.t||'').trim().replace(',','.'),target=t===''?null:parseFloat(t);
    if(t!==''&&!(target>0)){toast('The target must be a number above 0');return}
    try{await api('POST','/api/challenges/'+S.crewId,{name,metric:d.m,starts,ends,target});S.ui.chd=null;closeSheet();toast('Challenge started');await chalLoad(true)}
    catch(e){toast(e.status===400?'Too many running challenges. Delete one first.':(e.message||'Could not start the challenge'))}
  },
  async chalDel(el){
    if(S.ui.chalAsk!==el.dataset.id){S.ui.chalAsk=el.dataset.id;render();return}
    S.ui.chalAsk=null;
    try{await api('POST','/api/challenge/'+el.dataset.id);toast('Challenge deleted');await chalLoad(true)}catch(e){toast(e.message||'Could not delete')}
  },
  recapOpen(el){openSheet(recapHTML(+el.dataset.o))},
  recapHide(el){ls.set(el.dataset.k,'1');render()},
  notifySet(el){setSetting({[el.dataset.k]:el.dataset.v==='1'});if(typeof pushUpdate==='function')pushUpdate();render()}
});
