/* ===== utilities ===== */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=(p='')=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const pad=n=>String(n).padStart(2,'0');
const dayKey=d=>{d=new Date(d);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const fromDay=k=>new Date(k+'T12:00:00');
const dowOf=d=>(new Date(d).getDay()+6)%7; // Monday = 0
const weekKey=d=>{const x=new Date(d);x.setHours(12,0,0,0);x.setDate(x.getDate()-dowOf(x));return dayKey(x)};
const addDays=(k,n)=>{const x=fromDay(k);x.setDate(x.getDate()+n);return dayKey(x)};
const fmtDate=k=>fromDay(k).toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short'});
const fmtDateShort=k=>fromDay(k).toLocaleDateString('en-AU',{day:'numeric',month:'short'});
const fmtDateYear=k=>fromDay(k).toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'});
const fmtMonth=k=>fromDay(k.length===7?k+'-01':k).toLocaleDateString('en-AU',{month:'long',year:'numeric'});
const fmtTime=iso=>new Date(iso).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
const fmtNum=(n,d=1)=>Number(n||0).toLocaleString('en-AU',{maximumFractionDigits:d});
const kg=n=>fmtNum(n,2);
const fmtVol=n=>fmtNum(Math.round(n||0),0);
const fmtDur=s=>{s=Math.max(0,Math.round(s||0));const h=Math.floor(s/3600),m=Math.round((s%3600)/60);return h?`${h}h ${pad(m)}m`:`${m}m`};
const fmtClock=s=>{s=Math.max(0,Math.round(s||0));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),x=s%60;return h?`${h}:${pad(m)}:${pad(x)}`:`${m}:${pad(x)}`};
const e1rm=(w,r)=>(w>0&&r>0&&r<=15)?(r===1?w:w*(1+r/30)):0;
const r1=n=>Math.round(n*10)/10;
const clone=o=>JSON.parse(JSON.stringify(o));
const ls={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const debounce=(fn,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms)}};

/* ===== state and storage ===== */
const COLS=['workouts','exercises','programs','pbs','meta'];
const DEF_SETTINGS={rest:90,step:2.5,weeklyTarget:null,activeProgram:null};
const S={ready:false,mode:'local',uid:null,workouts:{},exercises:{},programs:{},pbs:{},meta:{},ver:0,sync:'saved',route:'home',ui:{},finished:new Set()};
const settings=()=>({...DEF_SETTINGS,...(S.meta.settings||{})});
const Store={clientId:Math.random().toString(36).slice(2,12),pending:new Map(),failed:new Set(),pool:0,queue:[],activeSaving:0,timer:null};
S.user=null;S.crews=[];S.online=true;

/* ---- server access: see backend.js ---- */
Store.init=async function(){
  if(!SB.sess)return 'signedout';
  try{const me=await api('GET','/api/me');S.user=me.user;S.uid=me.user.id;S.crews=me.crews;S.mode='cloud';ls.set('onyx:lastuser',JSON.stringify({id:me.user.id,name:me.user.name}));return 'ok'}
  catch(e){if(e.status===401){sbSave(null);return 'signedout'}return 'offline'}
};
/* local copy so the app opens in a basement gym with no signal; unsynced edits are kept and sent later */
const cacheKey=()=>'onyx:cache:'+S.uid, dirtyKey=()=>'onyx:dirty:'+S.uid;
Store.saveCache=debounce(()=>{if(!S.uid||!S.ready)return;ls.set(cacheKey(),JSON.stringify({user:S.user,crews:S.crews,workouts:S.workouts,exercises:S.exercises,programs:S.programs,pbs:S.pbs,meta:S.meta}))},1500);
Store.saveDirty=()=>{if(S.uid)ls.set(dirtyKey(),JSON.stringify([...Store.failed]))};
Store.loadCache=function(){
  try{
    const last=JSON.parse(ls.get('onyx:lastuser')||'null');if(!last)return false;
    S.uid=last.id;const c=JSON.parse(ls.get(cacheKey())||'null');if(!c)return false;
    S.user=c.user;S.crews=c.crews||[];COLS.forEach(k=>{S[k]=c[k]||{}});S.ver++;
    JSON.parse(ls.get(dirtyKey())||'[]').forEach(k=>Store.failed.add(k));
    return true;
  }catch(e){return false}
};
Store.dirtyKey=k=>Store.failed.has(k)||Store.pending.has(k)||Store.queue.some(x=>x.k===k);
/* first load: replace everything with what the server has, keeping edits that have not been saved yet */
Store.applyAll=function(data){
  COLS.forEach(c=>{
    const map=data[c]||{};
    if(c==='meta'){
      const inc=map.active;
      if(inc&&S.finished.has(inc.wid))delete map.active;
      if(Store.activeSaving>0||Store.pending.has('meta/active')){if(S.meta.active)map.active=S.meta.active;else delete map.active}
      else if(S.meta.active&&inc&&(inc.rev||0)<(S.meta.active.rev||0))map.active=S.meta.active;
    }
    S[c]=map;
  });
  if(Store.localCopy)Object.entries(Store.localCopy).forEach(([k,local])=>{const[c,i]=k.split('/');if(!S[c])return;if(local)S[c][i]=local;else delete S[c][i]});
  S.ver++;Store.saveCache();
};
/* later loads: merge only what changed. Removals arrive as {_del:true} markers. Returns true if anything changed. */
Store.applyDelta=function(docs){
  let changed=false;
  docs.forEach(d=>{
    if(!S[d.col])return;
    const k=d.col+'/'+d.id,gone=!!(d.body&&d.body._del);
    if(Store.dirtyKey(k))return; // an edit of mine is still on its way up: mine wins
    if(d.col==='meta'&&d.id==='active'){
      if(!gone&&S.finished.has(d.body.wid))return;
      if(!gone&&S.meta.active&&(d.body.rev||0)<(S.meta.active.rev||0))return;
    }
    if(gone){if(d.id in S[d.col]){delete S[d.col][d.id];changed=true}}
    else if(JSON.stringify(S[d.col][d.id])!==JSON.stringify(d.body)){S[d.col][d.id]=d.body;changed=true}
  });
  if(changed){S.ver++;Store.saveCache()}
  return changed;
};
Store.cursor=null;
Store.refresh=async function(){
  if(Store.cursor===null){
    Store.localCopy={};
    [...Store.failed,...Store.queue.map(x=>x.k),...Store.pending.keys()].forEach(k=>{const[c,i]=k.split('/');Store.localCopy[k]=S[c]?S[c][i]:undefined});
    const r=await dbPull(null);
    const data={};COLS.forEach(c=>data[c]={});
    r.docs.forEach(d=>{if(data[d.col]&&!(d.body&&d.body._del))data[d.col][d.id]=d.body});
    S.online=true;Store.applyAll(data);Store.localCopy=null;
    Store.cursor=r.cursor||'';
    return true;
  }
  const r=await dbPull(Store.cursor||null);
  S.online=true;
  if(r.cursor&&r.cursor>(Store.cursor||''))Store.cursor=r.cursor;
  return Store.applyDelta(r.docs);
};
Store.subscribe=function(onFirst,onChange){
  const kick=debounce(async()=>{try{if(await Store.refresh())onChange('data')}catch(e){}},450);
  Store.kick=kick;
  Store.refresh().then(()=>{onFirst();Store.connect(kick)}).catch(e=>{
    if(e.status===0&&Store.loadCache()){S.online=false;onFirst();Store.offlineLoop()}
    else if(e.status===401)return;
    else{toast('Could not load your data. Retrying…');setTimeout(()=>Store.subscribe(onFirst,onChange),5000)}
  });
};
Store.offlineLoop=function(){
  const t=setInterval(async()=>{
    try{
      await api('GET','/api/me');clearInterval(t);
      Store.cursor=null;await Store.refresh();Store.connect(Store.kick||(()=>{}));
      [...Store.failed].forEach(k=>{const[c,i]=k.split('/');persist(c,i)});
      requestRender();if(typeof crewLoad==='function')crewLoad();setSync(S.sync);
    }catch(e){if(e.status===401)clearInterval(t)}
  },8000);
};
/* "live": while the app is open, check for your own changes now and then, and the crew more often */
Store.connect=function(kick){
  if(Store.timer)return;
  let n=0;
  Store.timer=setInterval(()=>{
    if(document.hidden||S.mode!=='cloud')return;
    n++;
    if((S.route==='crew'||S.route==='home')&&S.crews.length&&n%2===0&&typeof crewLoad==='function')crewLoad();
    if(n%3===0&&S.crews&&S.crews.length&&S.route!=='crew'&&S.route!=='home'&&typeof activityLoad==='function')activityLoad();
    if(n%10===0)kick();
  },4000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.mode==='cloud'){kick();if(typeof crewLoad==='function')crewLoad()}});
  window.addEventListener('online',()=>{S.online=true;setSync(S.sync);kick();[...Store.failed].forEach(k=>{const[c,i]=k.split('/');persist(c,i)});if(typeof crewLoad==='function')crewLoad()});
  window.addEventListener('offline',()=>{S.online=false;setSync(S.sync)});
};
function setSync(st){S.sync=st;const el=$('#sync');if(el){const off=S.online===false||st==='error';el.className='sync '+(off?'error':st);$('#sync span').textContent=S.online===false?'Offline':st==='saving'?'Saving':st==='error'?'Retrying':'Synced'}}

function put(col,obj){S[col][obj.id]=obj;S.ver++;persist(col,obj.id);boardDirty();return obj}
function putQuiet(col,obj,delay=700){S[col][obj.id]=obj;S.ver++;persistSoon(col,obj.id,delay);boardDirty()}
function remove(col,id){delete S[col][id];S.ver++;persist(col,id);boardDirty()}
const timers={};
function persistSoon(col,id,ms){const k=col+'/'+id;Store.pending.set(k,true);clearTimeout(timers[k]);timers[k]=setTimeout(()=>{Store.pending.delete(k);persist(col,id)},ms)}
function persist(col,id){
  Store.saveCache();
  const k=col+'/'+id;
  let e=Store.queue.find(x=>x.k===k);
  if(e){e.dirty=true;return}
  Store.queue.push({k,col,id,dirty:true,running:false});
  pump();
}
function pump(){
  if(Store.pool>=3)return;
  const e=Store.queue.find(x=>!x.running);
  if(!e){if(Store.pool===0&&!Store.failed.size)setSync('saved');return}
  e.running=true;Store.pool++;setSync('saving');
  if(e.k==='meta/active')Store.activeSaving++;
  (async()=>{
    try{
      while(e.dirty){
        e.dirty=false;
        const data=S[e.col][e.id];
        await dbPut(e.col,e.id,data?clone(data):null);
      }
      Store.failed.delete(e.k);Store.saveDirty();
    }catch(err){console.warn('save failed',e.k,err);Store.failed.add(e.k);Store.saveDirty();setSync('error');
      if(err&&err.status===413)toast('That entry is too large to save.');}
    Store.queue=Store.queue.filter(x=>x!==e);Store.pool--;
    if(e.k==='meta/active')Store.activeSaving--;
    pump();
  })();
  pump();
}
setInterval(()=>{if(S.mode==='cloud'&&Store.failed.size){[...Store.failed].forEach(k=>{const[c,i]=k.split('/');persist(c,i)})}},15000);

/* ===== catalogue ===== */
function allExercises(){
  const out={...BUILTIN};
  Object.values(S.exercises).forEach(e=>{if(!e.archived)out[e.id]={...e,custom:true}});
  return out;
}
function exInfo(id,fallback){
  const a=BUILTIN[id]||S.exercises[id];
  if(a)return a;
  return {id,name:(fallback&&fallback.name)||id,muscle:(fallback&&fallback.muscle)||'chest',equipment:(fallback&&fallback.equipment)||'Other',instructions:''};
}

/* ===== derived data ===== */
let _D={ver:-1};
function cleanSets(sets){return (sets||[]).filter(s=>s.done&&(+s.r||0)>0).map(s=>({w:+s.w||0,r:+s.r||0,rest:s.restSec||null,pb:s.pb||null,ts:s.ts}))}
function entryStats(sets){
  let topW=0,topWReps=0,e1=0,e1w=0,e1r=0,vol=0,maxReps=0,reps=0;const repsAt={};
  sets.forEach(s=>{
    const w=s.w,r=s.r;vol+=w*r;reps+=r;maxReps=Math.max(maxReps,r);
    if(w>topW||(w===topW&&r>topWReps)){topW=w;topWReps=r}
    const est=e1rm(w,r);if(est>e1){e1=est;e1w=w;e1r=r}
    const k=String(w);repsAt[k]=Math.max(repsAt[k]||0,r);
  });
  return {topW,topWReps,e1:r1(e1),e1w,e1r,vol,maxReps,reps,repsAt,n:sets.length};
}
function replay(exId,entries){
  const events=[],cur={weight:null,e1rm:null,volume:null,reps:{}};
  entries.forEach((en,i)=>{
    const st=en.st,first=i===0;
    const ev=(type,value,extra)=>events.push({exId,type,value,date:en.day,ts:en.ts,wid:en.wid,baseline:first,...extra});
    const upd=(type,value,extra)=>{ev(type,value,{...extra,prev:cur[type]?cur[type].value:null});cur[type]={value,date:en.day,wid:en.wid,...extra}};
    if(st.topW>0&&(!cur.weight||st.topW>cur.weight.value))upd('weight',st.topW,{reps:st.topWReps});
    if(st.e1>0&&(!cur.e1rm||st.e1>cur.e1rm.value))upd('e1rm',st.e1,{weight:st.e1w,reps:st.e1r});
    if(st.vol>0&&(!cur.volume||st.vol>cur.volume.value))upd('volume',Math.round(st.vol));
    Object.entries(st.repsAt).forEach(([w,r])=>{
      const c=cur.reps[w];
      if(!c)cur.reps[w]={value:r,date:en.day,wid:en.wid};
      else if(r>c.value){ev('reps',r,{weight:+w,prev:c.value});cur.reps[w]={value:r,date:en.day,wid:en.wid}}
    });
  });
  return {events,cur};
}
function D(){
  if(_D.ver===S.ver)return _D;
  const sessions=Object.values(S.workouts).filter(w=>!w.deleted).sort((a,b)=>a.startedAt<b.startedAt?-1:a.startedAt>b.startedAt?1:0);
  const byEx={};
  sessions.forEach(w=>{
    (w.exercises||[]).forEach(ex=>{
      const sets=cleanSets(ex.sets);if(!sets.length)return;
      (byEx[ex.exId]=byEx[ex.exId]||[]).push({w,wid:w.id,day:w.day,ts:w.startedAt,ex,sets,st:entryStats(sets)});
    });
  });
  const pb={},events=[];
  Object.keys(byEx).forEach(id=>{const r=replay(id,byEx[id]);pb[id]=r;events.push(...r.events)});
  events.sort((a,b)=>a.ts<b.ts?1:a.ts>b.ts?-1:0);
  _D={ver:S.ver,sessions,byEx,pb,events};
  return _D;
}
const lastEntry=(exId,beforeTs)=>{const a=D().byEx[exId]||[];for(let i=a.length-1;i>=0;i--){if(!beforeTs||a[i].ts<beforeTs)return a[i]}return null};
const prevEntry=(exId,wid)=>{const a=D().byEx[exId]||[];const i=a.findIndex(e=>e.wid===wid);return i>0?a[i-1]:null};

function sessionStats(w){
  let sets=0,vol=0,reps=0;
  (w.exercises||[]).forEach(ex=>cleanSets(ex.sets).forEach(s=>{sets++;vol+=s.w*s.r;reps+=s.r}));
  return {sets,vol,reps,exs:(w.exercises||[]).filter(ex=>cleanSets(ex.sets).length).length};
}
function pbsForWorkout(wid){return D().events.filter(e=>e.wid===wid&&!e.baseline)}

function activeProgram(){const p=S.programs[settings().activeProgram];return p&&!p.archived?p:null}
function weeklyTarget(){const s=settings();if(s.weeklyTarget)return s.weeklyTarget;const p=activeProgram();const n=p?p.days.filter(d=>d.dow!=null).length:0;return n||3}
function weekSessions(wk){return D().sessions.filter(w=>weekKey(w.day)===wk)}
function weekStrip(){
  const today=dayKey(new Date()),wk=weekKey(new Date()),p=activeProgram(),target=weeklyTarget();
  const ses=weekSessions(wk);
  const days=[0,1,2,3,4,5,6].map(i=>{
    const k=addDays(wk,i);
    const done=ses.filter(w=>w.day===k);
    const planned=p?p.days.find(d=>d.dow===i):null;
    let st='rest';
    if(done.length)st='done';else if(planned)st=k<today?'missed':k===today?'today':'plan';else if(k===today)st='today';
    return {i,k,done,planned,st,isToday:k===today};
  });
  return {wk,days,count:ses.length,target};
}
function todayPlan(){
  const p=activeProgram();if(!p)return null;
  const i=dowOf(new Date());
  const day=p.days.find(d=>d.dow===i);
  const doneToday=D().sessions.filter(w=>w.day===dayKey(new Date())&&w.type!=='cardio');
  let next=null;
  for(let n=1;n<=7&&!day;n++){const d=p.days.find(x=>x.dow===(i+n)%7);if(d){next={day:d,inDays:n};break}}
  if(day&&doneToday.length){for(let n=1;n<=7;n++){const d=p.days.find(x=>x.dow===(i+n)%7);if(d&&d.id!==day.id){next={day:d,inDays:n};break}}}
  return {program:p,day,doneToday,next};
}
function streakWeeks(){
  const target=weeklyTarget(),counts={};
  D().sessions.forEach(w=>{const k=weekKey(w.day);counts[k]=(counts[k]||0)+1});
  let k=weekKey(new Date()),streak=0;
  if((counts[k]||0)>=target)streak++;
  k=addDays(k,-7);
  while((counts[k]||0)>=target){streak++;k=addDays(k,-7)}
  return streak;
}
function strengthSeries(){
  const d=D(),pts=[];
  const ids=Object.keys(d.byEx).filter(id=>d.byEx[id].length>=2&&d.byEx[id].some(e=>e.st.e1>0)).sort((a,b)=>d.byEx[b].length-d.byEx[a].length).slice(0,8);
  if(!ids.length)return pts;
  const base={},run={};
  d.sessions.forEach(w=>{
    let touched=false;
    (w.exercises||[]).forEach(ex=>{
      if(!ids.includes(ex.exId))return;
      const e=entryStats(cleanSets(ex.sets)).e1;if(!e)return;
      if(!base[ex.exId])base[ex.exId]=e;
      run[ex.exId]=Math.max(run[ex.exId]||0,e);touched=true;
    });
    if(!touched)return;
    const ks=Object.keys(run);
    const idx=ks.reduce((a,k)=>a+run[k]/base[k],0)/ks.length*100;
    pts.push({t:new Date(w.startedAt).getTime(),y:r1(idx),label:fmtDateYear(w.day)});
  });
  return pts;
}
function volumeBuckets(kind,muscle){
  const map={};
  D().sessions.forEach(w=>{
    const k=kind==='week'?weekKey(w.day):w.day.slice(0,7);
    let v=0;
    (w.exercises||[]).forEach(ex=>{if(muscle&&muscle!=='all'&&ex.muscle!==muscle)return;cleanSets(ex.sets).forEach(s=>{v+=s.w*s.r})});
    map[k]=(map[k]||0)+v;
  });
  const out=[];
  if(kind==='week'){let k=weekKey(new Date());for(let i=0;i<12;i++){out.unshift({key:k,v:map[k]||0,label:fmtDateShort(k)});k=addDays(k,-7)}}
  else{const n=new Date();n.setDate(1);for(let i=0;i<12;i++){const k=n.getFullYear()+'-'+pad(n.getMonth()+1);out.unshift({key:k,v:map[k]||0,label:fromDay(k+'-01').toLocaleDateString('en-AU',{month:'short'})});n.setMonth(n.getMonth()-1)}}
  return out;
}
function muscleFreq(days=28){
  const since=addDays(dayKey(new Date()),-days+1),out={};
  MUSCLES.forEach(m=>out[m]={m,days:new Set(),sets:0});
  D().sessions.forEach(w=>{if(w.day<since)return;(w.exercises||[]).forEach(ex=>{const n=cleanSets(ex.sets).length;if(!n||!out[ex.muscle])return;out[ex.muscle].days.add(w.day);out[ex.muscle].sets+=n})});
  return MUSCLES.map(m=>({m,days:out[m].days.size,sets:out[m].sets}));
}

/* ===== PB persistence (immutable trail in the database) ===== */
function syncPBDocs(exIds){
  const d=D();
  exIds.forEach(id=>{
    const r=d.pb[id];if(!r)return;
    const info=exInfo(id,(d.byEx[id][0]||{}).ex);
    const events=[...r.events].sort((a,b)=>a.ts<b.ts?-1:1);
    const old=S.pbs[id];
    if(old&&JSON.stringify(old.events)===JSON.stringify(events))return;
    put('pbs',{id,name:info.name,events,updatedAt:new Date().toISOString()});
  });
}
function lastFor(exId){const a=S.meta.active;return lastEntry(exId,a&&a.past?a.startedAt:null)}
function livePB(ex,idx){
  const act=S.meta.active;
  const hist=(D().byEx[ex.exId]||[]).filter(h=>!(act&&act.past)||h.ts<act.startedAt);
  if(!hist.length)return [];
  const cur=replay(ex.exId,hist).cur;
  let bw=cur.weight?cur.weight.value:0,be=cur.e1rm?cur.e1rm.value:0;const br={};Object.entries(cur.reps).forEach(([k,v])=>br[k]=v.value);
  let hit=[];
  for(let i=0;i<=idx;i++){
    const s=ex.sets[i];if(!s.done)continue;
    const w=+s.w||0,r=+s.r||0;if(r<=0)continue;
    const h=[];
    if(w>0&&w>bw){h.push('weight');bw=w}
    const e=r1(e1rm(w,r));if(e>0&&e>be){h.push('e1rm');be=e}
    const k=String(w);if(br[k]!=null&&r>br[k]){h.push('reps')}
    br[k]=Math.max(br[k]||0,r);
    if(i===idx)hit=h;
  }
  return hit;
}

/* ===== workout actions ===== */
function prefillSets(exId,target){
  const last=lastFor(exId);const n=Math.max(1,(target&&target.sets)||(last?last.sets.length:3));
  const sets=[];
  for(let i=0;i<n;i++){
    const src=last?(last.sets[i]||last.sets[last.sets.length-1]):null;
    sets.push({w:src?src.w:null,r:src?src.r:(target&&target.repMin)||8,done:false});
  }
  return sets;
}
function newExerciseEntry(exId,target){
  const info=exInfo(exId);
  return {key:uid('k'),exId,name:info.name,muscle:info.muscle,equipment:info.equipment,notes:'',sets:prefillSets(exId,target),target:target||null};
}
function startWorkout(opts){
  if(S.meta.active){S.ui.toastActive=1;go('workout');return}
  if(typeof phActClear==='function')phActClear();
  const now=new Date();
  const a={id:'active',wid:uid('w_'),name:opts.name||'Workout',programId:opts.programId||null,dayId:opts.dayId||null,startedAt:now.toISOString(),day:dayKey(now),
    exercises:(opts.exercises||[]).map(e=>newExerciseEntry(e.exId,e)),rest:null,rev:1,from:opts.from||null};
  if(opts.past&&/^\d{4}-\d{2}-\d{2}$/.test(opts.past)){a.past=true;a.day=opts.past;a.startedAt=new Date(opts.past+'T12:00:00').toISOString()}
  if(opts.copy){a.exercises=opts.copy.map(ex=>({key:uid('k'),exId:ex.exId,name:ex.name,muscle:ex.muscle,equipment:ex.equipment,notes:'',target:null,
    sets:ex.sets.filter(s=>(+s.r||0)>0).map(s=>({w:s.w,r:s.r,done:false}))}))}
  put('meta',a);go('workout');
}
function saveActive(soon=true){const a=S.meta.active;if(!a)return;a.rev=(a.rev||0)+1;soon?putQuiet('meta',a,500):put('meta',a)}
function discardActive(){const a=S.meta.active;if(a)S.finished.add(a.wid);remove('meta','active')}
function buildWorkoutFromActive(a,over){
  const exs=a.exercises.map(ex=>({exId:ex.exId,name:ex.name,muscle:ex.muscle,equipment:ex.equipment,notes:ex.notes||'',
    sets:ex.sets.filter(s=>s.done&&(+s.r||0)>0).map(s=>({w:+s.w||0,r:+s.r,done:true,ts:s.ts||null,restSec:s.restSec||null,pb:s.pb&&s.pb.length?s.pb:null}))}))
    .filter(ex=>ex.sets.length);
  const startedAt=over.startedAt||a.startedAt;
  return {id:a.wid,name:over.name||a.name,programId:a.programId,dayId:a.dayId,startedAt,endedAt:new Date(new Date(startedAt).getTime()+over.durationSec*1000).toISOString(),
    day:over.day||a.day,durationSec:over.durationSec,notes:over.notes||'',exercises:exs,createdAt:new Date().toISOString(),sample:false,private:!!over.private,...(a.with&&a.with.length?{with:a.with}:{})};
}
function finishWorkout(over){
  const a=S.meta.active;if(!a)return null;
  const w=buildWorkoutFromActive(a,over);
  if(!w.exercises.length)return null;
  put('workouts',w);
  const evs=pbsForWorkout(w.id);
  syncPBDocs(w.exercises.map(e=>e.exId));
  S.finished.add(a.wid);remove('meta','active');
  return {w,evs};
}
function afterWorkoutEdit(w,oldIds){
  const ids=new Set([...(oldIds||[]),...w.exercises.map(e=>e.exId)]);
  syncPBDocs([...ids]);
}
function softDelete(id,flag){const w=clone(S.workouts[id]);w.deleted=flag;w.deletedAt=flag?new Date().toISOString():null;put('workouts',w);syncPBDocs(w.exercises.map(e=>e.exId))}

/* ===== programs ===== */
function newProgram(name,tplKey){
  const tpl=TEMPLATES.find(t=>t.key===tplKey);
  const p={id:uid('p_'),name:name||(tpl?tpl.name:'My program'),createdAt:new Date().toISOString(),archived:false,
    days:tpl?tpl.days.map(d=>({id:uid('d_'),name:d.name,dow:d.dow,exercises:d.ex.map(([n,s,a,b])=>({exId:X(n),sets:s,repMin:a,repMax:b}))})):[{id:uid('d_'),name:'Day 1',dow:null,exercises:[]}]};
  put('programs',p);
  if(!settings().activeProgram)setSetting({activeProgram:p.id});
  return p;
}
function setSetting(patch){const s={...(S.meta.settings||{}),...patch,id:'settings'};put('meta',s)}
function saveProgram(p){putQuiet('programs',p,600)}

/* ===== custom exercises ===== */
function createExercise({name,muscle,equipment,instructions}){
  const id='c_'+slug(name)+'_'+Date.now().toString(36).slice(-4);
  return put('exercises',{id,name:name.trim(),muscle,equipment:equipment||'Other',instructions:(instructions||'').trim(),createdAt:new Date().toISOString(),archived:false});
}

/* ===== export / import ===== */
function exportJSON(){
  return JSON.stringify({app:'ONYX',version:1,exportedAt:new Date().toISOString(),
    settings:S.meta.settings||{},workouts:Object.values(S.workouts),exercises:Object.values(S.exercises),programs:Object.values(S.programs),pbs:Object.values(S.pbs)},null,1);
}
function exportCSV(){
  const rows=[['date','start_time','workout','exercise','muscle','set','weight_kg','reps','est_1rm_kg','rest_seconds','pb','exercise_note']];
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  D().sessions.forEach(w=>(w.exercises||[]).forEach(ex=>cleanSets(ex.sets).forEach((s,i)=>rows.push([w.day,fmtTime(w.startedAt),w.name,ex.name,ex.muscle,i+1,s.w,s.r,r1(e1rm(s.w,s.r)),s.rest||'',(s.pb||[]).join('+'),ex.notes||''].map(q)))));
  return rows.map(r=>r.join(',')).join('\n');
}
function importJSON(text){
  const j=JSON.parse(text);let added=0;
  if(j.app!=='ONYX')throw new Error('This is not an ONYX backup file.');
  [['workouts','workouts'],['exercises','exercises'],['programs','programs']].forEach(([key,col])=>{
    (j[key]||[]).forEach(o=>{if(o&&o.id&&!S[col][o.id]){put(col,o);added++}});
  });
  if(j.settings&&!S.meta.settings)put('meta',{...j.settings,id:'settings'});
  syncPBDocs(Object.keys(D().byEx));
  return added;
}

/* ===== sample data ===== */
function seedSample(){
  const tpl=TEMPLATES.find(t=>t.key==='ul');
  const base={'Barbell Bench Press':80,'Barbell Row':70,'Overhead Press':50,'Lat Pulldown':60,'Barbell Curl':30,'Triceps Pushdown':32,'Barbell Back Squat':105,'Romanian Deadlift':90,'Leg Press':190,'Seated Leg Curl':45,'Standing Calf Raise':85,
    'Incline Dumbbell Press':28,'Chest-Supported Row':55,'Seated Dumbbell Press':24,'Pull-Up':0,'Hammer Curl':14,'Overhead Triceps Extension':24,'Deadlift':125,'Front Squat':80,'Bulgarian Split Squat':22,'Hip Thrust':100,'Seated Calf Raise':50,'Cable Crunch':40};
  let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  const prog={id:'p_sample',name:'Upper / Lower (sample)',createdAt:new Date().toISOString(),archived:false,sample:true,
    days:tpl.days.map((d,i)=>({id:'d_sample_'+i,name:d.name,dow:d.dow,exercises:d.ex.map(([n,s,a,b])=>({exId:X(n),sets:s,repMin:a,repMax:b}))}))};
  put('programs',prog);
  const today=dayKey(new Date());const wks=12;const start=addDays(weekKey(new Date()),-7*(wks-1));
  let count=0;
  for(let w=0;w<wks;w++)for(const d of prog.days){
    const day=addDays(start,w*7+d.dow);if(day>=today)continue;
    if(rnd()<0.08)continue;
    const hour=17+Math.floor(rnd()*2),min=Math.floor(rnd()*50);
    const st=new Date(day+'T'+pad(hour)+':'+pad(min)+':00');
    let t=st.getTime();
    const tplDay=tpl.days.find(x=>x.name===d.name);
    const exs=d.exercises.map((e,ei)=>{
      const name=tplDay.ex[ei][0],info=exInfo(e.exId);
      const prog_=1+0.11*(w/(wks-1))+(rnd()-.5)*0.02;
      let wt=base[name]!==undefined?base[name]*prog_:0;
      const gran=wt>=40?2.5:wt>=10?1:0.5;wt=wt>0?Math.max(gran,Math.round(wt/gran)*gran):0;
      const sets=[];
      for(let i=0;i<e.sets;i++){
        let reps=Math.round(e.repMax-(i*0.7)-(rnd()*1.6)+(name==='Pull-Up'?w*0.2:0));
        reps=Math.max(e.repMin-1,Math.min(e.repMax+1,reps));
        const rest=i?Math.round(75+rnd()*80):null;t+=(rest||60)*1000+40000;
        sets.push({w:wt,r:reps,done:true,ts:new Date(t).toISOString(),restSec:rest,pb:null});
      }
      t+=90000;
      return {exId:e.exId,name:info.name,muscle:info.muscle,equipment:info.equipment,notes:'',sets};
    });
    const dur=Math.round((t-st.getTime())/1000);
    S.workouts['w_s'+count]={id:'w_s'+count,name:d.name,programId:prog.id,dayId:d.id,startedAt:st.toISOString(),endedAt:new Date(t).toISOString(),day,durationSec:dur,notes:'',exercises:exs,sample:true,createdAt:st.toISOString()};
    count++;
  }
  S.ver++;
  Object.values(S.workouts).filter(w=>w.sample).forEach(w=>persist('workouts',w.id));
  syncPBDocs(Object.keys(D().byEx));
  if(!settings().activeProgram)setSetting({activeProgram:prog.id});
  return count;
}
function removeSample(){
  const ids=Object.values(S.workouts).filter(w=>w.sample).map(w=>w.id);
  const exs=new Set();ids.forEach(id=>{S.workouts[id].exercises.forEach(e=>exs.add(e.exId));remove('workouts',id)});
  Object.values(S.programs).filter(p=>p.sample).forEach(p=>{if(settings().activeProgram===p.id)setSetting({activeProgram:null});remove('programs',p.id)});
  exs.forEach(id=>{if(!(D().byEx[id]||[]).length&&S.pbs[id])remove('pbs',id)});
  syncPBDocs([...exs].filter(id=>(D().byEx[id]||[]).length));
  return ids.length;
}
