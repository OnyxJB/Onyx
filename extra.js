/* ===== extra: past workouts, cardio sessions, sharing sessions with a crew, and comments ===== */

/* ---------- cardio ---------- */
const CARDIO={
  bike:{n:'Bike ride',pace:'speed',f:['dist']},
  spin:{n:'Exercise bike',pace:'speed',f:['dist','level']},
  row:{n:'Rowing machine',pace:'500',f:['dist','level','spm']},
  tread:{n:'Treadmill',pace:'km',f:['dist','incline']},
  run:{n:'Run',pace:'km',f:['dist']},
  walk:{n:'Walk',pace:'km',f:['dist','incline']},
  stairs:{n:'Stair stepper',pace:null,f:['level','floors']},
  ellip:{n:'Cross trainer',pace:null,f:['dist','level']},
  other:{n:'Other cardio',pace:null,f:['dist','level']}
};
const CF={dist:['Distance (km)','decimal','0.0'],level:['Level','decimal','0'],incline:['Incline (%)','decimal','0'],floors:['Floors climbed','numeric','0'],spm:['Strokes per minute','numeric','0']};
const cdNum=v=>{const n=parseFloat(String(v==null?'':v).replace(',','.'));return isFinite(n)&&n>=0?Math.round(n*100)/100:null};
const fmtMS=s=>{const t=Math.round(s),m=Math.floor(t/60);return m+':'+pad(t%60)};
function parsePace(v,mode){
  v=String(v||'').trim();if(!v||!mode)return null;
  if(mode==='speed')return cdNum(v);
  const m=v.match(/^(\d{1,3}):(\d{1,2})$/);
  if(m)return +m[1]*60+Math.min(59,+m[2]);
  const n=cdNum(v);return n==null?null:(n<30?Math.round(n*60):Math.round(n));
}
function paceStr(mode,v){return !(v>0)?'':mode==='speed'?String(v):fmtMS(v)}
function cardioPace(w){
  const c=w.cardio||{},k=CARDIO[c.kind]||CARDIO.other,mode=k.pace;if(!mode)return null;
  let v=c.pace;const dur=w.durationSec||0;
  if(!(v>0)&&c.dist>0&&dur>0)v=mode==='speed'?c.dist/(dur/3600):mode==='km'?dur/c.dist:dur/(c.dist*2);
  if(!(v>0))return null;
  return {mode,v,label:mode==='speed'?'Avg speed':'Avg pace',val:mode==='speed'?fmtNum(v,1):fmtMS(v),unit:mode==='speed'?'km/h':mode==='km'?'per km':'per 500 m',text:mode==='speed'?fmtNum(v,1)+' km/h':fmtMS(v)+(mode==='km'?' /km':' /500 m')};
}
function cardioLine(w){
  const c=w.cardio||{},p=cardioPace(w),b=[fmtDur(w.durationSec)];
  if(c.dist>0)b.push(fmtNum(c.dist,2)+' km');
  if(p)b.push(p.text);
  if(c.level>0)b.push('Level '+fmtNum(c.level,1));
  if(c.floors>0)b.push(fmtNum(c.floors,0)+' floors');
  return b.join(' · ');
}
function cardioRow(w){
  const c=w.cardio||{};
  return `<button class="li" data-a="openSession" data-id="${esc(w.id)}"><div class="grow"><div class="t ell">${esc(w.name)} <span class="chip" style="margin-left:6px;height:20px;font-size:10.5px">Cardio</span></div>
  <div class="s ell">${fmtDate(w.day)} · ${esc(cardioLine(w))}</div></div><div class="r"><div class="num" style="font-size:20px">${c.dist>0?fmtNum(c.dist,1):fmtDur(w.durationSec)}</div><div class="s">${c.dist>0?'km':'time'}</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>`;
}
function cardioTiles(w){
  const c=w.cardio||{},p=cardioPace(w),t=[['Time',fmtDur(w.durationSec)]];
  if(c.dist>0)t.push(['Distance',fmtNum(c.dist,2)+' km']);
  if(p)t.push([p.label+' '+p.unit,p.val]);
  if(c.level>0)t.push(['Level',fmtNum(c.level,1)]);
  if(c.incline>0)t.push(['Incline',fmtNum(c.incline,1)+'%']);
  if(c.floors>0)t.push(['Floors',fmtNum(c.floors,0)]);
  if(c.spm>0)t.push(['Strokes/min',fmtNum(c.spm,0)]);
  if(c.hr>0)t.push(['Heart rate',fmtNum(c.hr,0)+' bpm']);
  if(c.cal>0)t.push(['Calories',fmtNum(c.cal,0)]);
  return `<div class="stats" style="grid-template-columns:repeat(2,1fr)">${t.map(x=>`<div class="card stat" style="padding:14px 10px"><div class="num" style="font-size:28px">${esc(x[1])}</div><div class="label">${esc(x[0])}</div></div>`).join('')}</div>`;
}
function vCardioSession(w){
  return `<div class="wrap"><div class="row" style="margin:6px 0 8px"><button class="iconbtn" data-a="backHist" aria-label="Back to history" style="margin-left:-10px">${ic('back')}</button><span class="label">Cardio</span></div><div class="stack">
  <div><div class="date label" style="color:var(--champ)">${fromDay(w.day).toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div><h1 style="font-size:38px;margin-top:6px">${esc(w.name)}</h1>${w.notes?`<p class="muted" style="margin:8px 0 0">${esc(w.notes)}</p>`:''}</div>
  ${cardioTiles(w)}
  <div class="row" style="gap:8px"><button class="btn ghost grow sm" data-a="cardioEdit" data-id="${esc(w.id)}">${ic('edit')}Edit</button><button class="btn danger sm" data-a="delAsk" aria-label="Delete session">${ic('trash')}</button></div><div id="delbox"></div>
  ${ownComments(w)}</div></div>`;
}
function cdDraft(id){
  const w=id&&S.workouts[id];
  if(w){
    const c=w.cardio||{},k=CARDIO[c.kind]||CARDIO.other;
    return {id,kind:CARDIO[c.kind]?c.kind:'other',name:w.name,day:w.day,startedAt:w.startedAt,mins:String(Math.round((w.durationSec||0)/60)),dist:c.dist||'',level:c.level||'',incline:c.incline||'',floors:c.floors||'',
      spm:c.spm||'',pace:paceStr(k.pace,c.pace),hr:c.hr||'',cal:c.cal||'',notes:w.notes||''};
  }
  return {id:null,kind:ls.get('onyx:cdkind')&&CARDIO[ls.get('onyx:cdkind')]?ls.get('onyx:cdkind'):'bike',name:'',day:dayKey(new Date()),mins:'',dist:'',level:'',incline:'',floors:'',spm:'',pace:'',hr:'',cal:'',notes:''};
}
const CD_KEYS=['name','day','mins','dist','level','incline','floors','spm','pace','hr','cal','notes'];
function cdRead(){const d=S.ui.cd;if(!d)return;CD_KEYS.forEach(k=>{const el=$('#cd_'+k);if(el)d[k]=el.value})}
function openCardioSheet(){
  const d=S.ui.cd,k=CARDIO[d.kind],fld=(key)=>{const f=CF[key];return `<label class="stack" style="gap:6px"><span class="label">${f[0]}</span><input class="field" id="cd_${key}" inputmode="${f[1]}" autocomplete="off" placeholder="${f[2]}" value="${esc(d[key])}"></label>`};
  const paceLbl=k.pace==='speed'?['Avg speed (km/h)','24.5']:k.pace==='km'?['Avg pace (min per km)','5:30']:k.pace==='500'?['Avg pace (per 500 m)','2:10']:null;
  const sh=openSheet(`<h2>${d.id?'Edit cardio':'Log cardio'}</h2>
   <div class="row wrap" style="gap:6px;margin-bottom:14px">${Object.entries(CARDIO).map(([id,c])=>`<button class="pill" data-a="cdKind" data-k="${id}" aria-pressed="${d.kind===id}">${c.n}</button>`).join('')}</div>
   <div class="stack" style="gap:12px">
   ${d.kind==='other'?`<label class="stack" style="gap:6px"><span class="label">What did you do?</span><input class="field" id="cd_name" maxlength="40" placeholder="Stair climb, boxing, swim…" value="${esc(d.name)}"></label>`:''}
   <div class="row" style="gap:10px"><label class="grow stack" style="gap:6px"><span class="label">Date</span><input class="field" type="date" id="cd_day" max="${dayKey(new Date())}" value="${esc(d.day)}"></label>
    <label class="grow stack" style="gap:6px"><span class="label">Time (min)</span><input class="field" id="cd_mins" inputmode="decimal" autocomplete="off" placeholder="30" value="${esc(d.mins)}"></label></div>
   <div class="row" style="gap:10px">${k.f.slice(0,2).map(fld).map(h=>`<div class="grow">${h}</div>`).join('')}</div>
   ${k.f.length>2?`<div class="row" style="gap:10px">${k.f.slice(2).map(fld).map(h=>`<div class="grow">${h}</div>`).join('')}</div>`:''}
   ${paceLbl?`<label class="stack" style="gap:6px"><span class="label">${paceLbl[0]}</span><input class="field" id="cd_pace" inputmode="${k.pace==='speed'?'decimal':'text'}" autocomplete="off" placeholder="${paceLbl[1]}" value="${esc(d.pace)}"><span class="muted" style="font-size:12px">Leave blank and it is worked out from your distance and time.</span></label>`:''}
   <div class="row" style="gap:10px"><label class="grow stack" style="gap:6px"><span class="label">Avg heart rate</span><input class="field" id="cd_hr" inputmode="numeric" autocomplete="off" placeholder="bpm" value="${esc(d.hr)}"></label>
    <label class="grow stack" style="gap:6px"><span class="label">Calories</span><input class="field" id="cd_cal" inputmode="numeric" autocomplete="off" placeholder="kcal" value="${esc(d.cal)}"></label></div>
   <label class="stack" style="gap:6px"><span class="label">Notes</span><textarea class="field" id="cd_notes" placeholder="Route, how it felt, anything worth remembering">${esc(d.notes)}</textarea></label>
   <button class="btn big" data-a="cdSave">${ic('check')}Save cardio</button><button class="btn dark" data-a="closeSheet">Cancel</button></div>`);
  return sh;
}
function cdSave(){
  cdRead();const d=S.ui.cd,k=CARDIO[d.kind];
  const mins=cdNum(d.mins);
  if(!(mins>0)){toast('Enter how long it took');return}
  const day=d.day&&d.day<=dayKey(new Date())?d.day:dayKey(new Date());
  const dur=Math.round(mins*60),c={kind:d.kind},put1=(key,v)=>{if(v!=null&&v>0)c[key]=v};
  k.f.forEach(key=>put1(key,cdNum(d[key])));
  put1('pace',parsePace(d.pace,k.pace));put1('hr',cdNum(d.hr));put1('cal',cdNum(d.cal));
  const old=d.id&&S.workouts[d.id];
  let startedAt;
  if(old&&old.day===day)startedAt=old.startedAt;
  else if(old)startedAt=new Date(day+'T'+pad(new Date(old.startedAt).getHours())+':'+pad(new Date(old.startedAt).getMinutes())+':00').toISOString();
  else if(day===dayKey(new Date()))startedAt=new Date(Date.now()-dur*1000).toISOString();
  else startedAt=new Date(day+'T12:00:00').toISOString();
  const w={id:d.id||uid('w_'),name:d.kind==='other'?(String(d.name||'').replace(/\s+/g,' ').trim().slice(0,40)||k.n):k.n,type:'cardio',programId:null,dayId:null,
    startedAt,endedAt:new Date(new Date(startedAt).getTime()+dur*1000).toISOString(),day,durationSec:dur,notes:String(d.notes||'').trim(),
    exercises:[],cardio:c,createdAt:old?old.createdAt:new Date().toISOString(),sample:false};
  if(old)w.editedAt=new Date().toISOString();
  put('workouts',w);ls.set('onyx:cdkind',d.kind);
  closeSheet();S.ui.cd=null;S.ui.sid=w.id;S.ui.edit=false;toast(old?'Cardio updated':'Cardio saved. Nice work.');go('history');render();
}

/* ---------- past workouts ---------- */
function openPastSheet(){
  const today=dayKey(new Date());
  openSheet(`<h2>Log a past workout</h2><div class="muted" style="margin:-4px 0 14px;font-size:13.5px">Trained already? Pick the day, add your exercises and fill in the weights. No timer, and your records use the date you choose.</div>
   <div class="stack" style="gap:12px"><label class="stack" style="gap:6px"><span class="label">Date</span><input class="field" type="date" id="pdate" max="${today}" value="${today}"></label>
   <label class="stack" style="gap:6px"><span class="label">Workout name</span><input class="field" id="pname" maxlength="40" placeholder="Push day, Legs, Full body…" autocomplete="off"></label>
   <button class="btn big" data-a="pastGo">Choose exercises</button><button class="btn dark" data-a="closeSheet">Cancel</button></div>`);
}

/* ---------- sharing sessions with a crew ---------- */
const Share={busy:false,dirty:false,timer:null};
const shareOn=()=>S.mode==='cloud'&&!!settings().shareSessions;
const shareKey=()=>'onyx:shared:'+S.uid;
function shareSent(){try{return JSON.parse(ls.get(shareKey())||'{}')||{}}catch(e){return {}}}
function shareSave(m){ls.set(shareKey(),JSON.stringify(m))}
function hash(s){let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return String(h)}
function sharePayload(w){
  const st=sessionStats(w),cardio=w.type==='cardio';
  const b={name:String(w.name||'Workout').slice(0,60),type:cardio?'cardio':'strength',durationSec:w.durationSec||0,startedAt:w.startedAt,
    sum:{exs:st.exs,sets:st.sets,vol:Math.round(st.vol)},
    pbs:cardio?[]:pbsForWorkout(w.id).slice(0,8).map(e=>({n:exInfo(e.exId).name,t:pbText(e)})),
    exercises:(w.exercises||[]).slice(0,40).map(ex=>({name:ex.name,muscle:ex.muscle,sets:cleanSets(ex.sets).slice(0,30).map(s=>({w:s.w,r:s.r,pb:s.pb&&s.pb.length?1:0}))})).filter(e=>e.sets.length)};
  if(cardio)b.cardio=w.cardio||{};
  return b;
}
function shareDirty(){
  if(!shareOn()||!S.ready)return;
  clearTimeout(Share.timer);Share.timer=setTimeout(shareSync,2500);
}
async function shareSync(){
  if(!shareOn()||!S.ready||S.online===false)return;
  if(Share.busy){Share.dirty=true;return}
  Share.busy=true;
  try{
    const sent=shareSent(),cut=addDays(dayKey(new Date()),-120);
    const elig=D().sessions.filter(w=>!w.sample&&w.day>=cut).slice(-150);
    const ids=new Set(elig.map(w=>w.id)),items=[],mark={};
    elig.forEach(w=>{const body=sharePayload(w),sig=hash(JSON.stringify([w.day,body]));if(sent[w.id]!==sig){items.push({wid:w.id,day:w.day,body});mark[w.id]=sig}});
    Object.keys(sent).forEach(id=>{if(!ids.has(id)){items.push({wid:id,remove:true});mark[id]=null}});
    for(let i=0;i<items.length;i+=15){
      const chunk=items.slice(i,i+15);
      await api('POST','/api/share',{items:chunk});
      chunk.forEach(it=>{if(mark[it.wid]===null)delete sent[it.wid];else sent[it.wid]=mark[it.wid]});
      shareSave(sent);
    }
  }catch(e){if(e.status!==0&&e.status!==401)console.warn('share sync failed',e)}
  Share.busy=false;
  if(Share.dirty){Share.dirty=false;shareDirty()}
}
function shareCard(){
  const on=shareOn();
  return `<div class="card"><h3 style="margin-bottom:6px">Share sessions with my crews</h3><div class="muted" style="font-size:13px;margin-bottom:12px">${on
    ?'Your crew members can open your sessions to see what you trained and how heavy you lifted, and can comment on them. Session notes are never shared.'
    :'Off. Your sessions are private. Turn this on and crew members can see what you trained and how heavy you lifted, and comment on it. Session notes are never shared.'}</div>
   <div class="row" style="gap:6px"><button class="pill" data-a="shareSet" data-v="1" aria-pressed="${on}">On</button><button class="pill" data-a="shareSet" data-v="0" aria-pressed="${!on}">Off</button></div>
   <div class="muted" style="font-size:12px;margin-top:10px">Turning it off removes your shared sessions and their comments from the crew straight away.</div></div>`;
}

/* ---------- crew feed, shared session view, comments ---------- */
S.feed={id:null,items:[],state:'idle',sig:''};
S.act={count:0,items:[],seen:null};
S.cm={key:'',list:[],state:'idle',sig:''};
async function feedLoad(force){
  if(S.mode!=='cloud'||!S.crewId)return;
  const id=S.crewId;
  try{
    const r=await api('GET','/api/feed/'+id);
    if(id!==S.crewId)return;
    const sig=JSON.stringify(r.items),changed=S.feed.id!==id||S.feed.sig!==sig||S.feed.state!=='ok';
    S.feed={id,items:r.items,state:'ok',sig};
    if((changed||force)&&S.route==='crew'&&S.ui.cview==='feed'&&!S.ui.shared)requestRender();
  }catch(e){
    S.feed.state=e.status===0?'offline':'error';
    if(S.route==='crew'&&S.ui.cview==='feed'&&!S.ui.shared)requestRender();
  }
}
async function activityLoad(){
  if(S.mode!=='cloud'||!S.uid)return;
  try{
    const seen=ls.get('onyx:seenAct:'+S.uid)||null;
    const r=await api('GET','/api/activity'+(seen?'?since='+encodeURIComponent(seen):''));
    const was=S.act.count;
    S.act={count:r.count||0,items:r.items||[],seen};
    if(was!==S.act.count)updateBadge();
    announce();
  }catch(e){}
}
let annId=0;
function announce(){
  const fresh=S.act.items.filter(x=>x.id>annId&&(!S.act.seen||x.at>S.act.seen));
  const top=S.act.items.reduce((m,x)=>Math.max(m,x.id),annId);
  const viewing=S.route==='crew'&&S.ui.cview==='feed'&&!S.ui.shared;
  annId=top;
  if(!fresh.length||viewing)return;
  const one=fresh[0],many=fresh.length>1;
  toast(null,{ms:8000,html:`<button class="link" style="text-align:left;display:block;width:100%" data-a="openOwn" data-w="${esc(one.wid)}"><div style="font-weight:700">${many?fresh.length+' new comments on your sessions':esc(one.name)+' commented on your '+esc(one.title||'session')}</div><div class="muted" style="font-weight:500;font-size:13px;margin-top:2px;overflow-wrap:anywhere">${many?esc(one.name)+': '+esc(one.text.slice(0,80)):esc(one.text.slice(0,120))}</div><div style="font-size:12px;margin-top:4px;color:var(--champ)">Tap to open</div></button>`});
}
function markSeen(){
  if(!S.act.items.length||!S.uid)return;
  const t=new Date(Date.parse(S.act.items[0].at)+1000).toISOString();
  ls.set('onyx:seenAct:'+S.uid,t);S.act.seen=t;S.act.count=0;updateBadge();
}
function updateBadge(){
  $$('[data-nv="crew"]').forEach(b=>{
    let x=b.querySelector('.bdg');
    if(S.act.count>0){if(!x){x=document.createElement('i');x.className='bdg';b.appendChild(x)}x.textContent=S.act.count>9?'9+':String(S.act.count)}
    else if(x)x.remove();
  });
}
function extraPoll(){
  if(S.mode!=='cloud')return;
  activityLoad();
  if(S.ui.shared)fetchShared(true);
  else if(S.route==='crew'&&S.ui.cview==='feed')feedLoad();
}
function ago(iso){
  const t=Date.parse(iso);if(!t)return '';
  const m=Math.round((Date.now()-t)/60000);
  if(m<1)return 'just now';if(m<60)return m+' min ago';
  const h=Math.round(m/60);if(h<24)return h+' h ago';
  return fmtDateShort(dayKey(new Date(t)));
}
function commentsHTML(owner,wid){
  const key=owner+'/'+wid;
  if(S.cm.key!==key||S.cm.state==='loading')return `<div class="muted" style="font-size:13px">Loading comments…</div>`;
  if(S.cm.state==='none')return `<div class="muted" style="font-size:13px">Comments appear here once this session has been shared with your crew. This can take a few seconds.</div>`;
  if(S.cm.state==='error')return `<div class="muted" style="font-size:13px">Comments could not be loaded. Try again in a moment.</div>`;
  const mine=owner===S.uid;
  return `${S.cm.list.length?`<div class="list" style="margin-bottom:10px">${S.cm.list.map(c=>`<div class="li" style="align-items:flex-start"><div class="grow" style="min-width:0"><div class="t">${esc(c.name)}${c.by===S.uid?' <span class="chip gold" style="height:20px;font-size:10.5px;margin-left:4px">You</span>':''} <span class="muted" style="font-weight:500;font-size:12px;margin-left:6px">${esc(ago(c.at))}</span></div><div style="margin-top:2px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14.5px">${esc(c.text)}</div></div>${c.mine||mine?`<button class="iconbtn" style="width:36px;height:36px;flex:none" data-a="cmDel" data-id="${c.id}" aria-label="Delete comment">${ic('trash')}</button>`:''}</div>`).join('')}</div>`:`<div class="muted" style="font-size:13px;margin-bottom:10px">No comments yet. Be the first.</div>`}
   <div class="row" style="gap:8px"><input class="field" id="cmText" maxlength="500" autocomplete="off" placeholder="Add a comment" aria-label="Add a comment"><button class="btn sm" data-a="cmPost">Post</button></div>`;
}
function paintComments(){
  const w=$('#cmwrap');if(!w||!S.cm.key)return;
  const [o,id]=[S.cm.key.slice(0,S.cm.key.indexOf('/')),S.cm.key.slice(S.cm.key.indexOf('/')+1)];
  const t=$('#cmText'),keep=t?t.value:'',focus=t&&document.activeElement===t;
  w.innerHTML=commentsHTML(o,id);
  const n=$('#cmText');if(n){if(keep)n.value=keep;if(focus)n.focus()}
}
function ownComments(w){
  if(!shareOn())return '';
  return `<div class="card"><div class="sec-h" style="margin:0 0 8px"><h2 style="font-size:22px">Crew comments</h2></div><div id="cmwrap">${commentsHTML(S.uid,w.id)}</div></div>`;
}
async function loadComments(owner,wid,quiet){
  const key=owner+'/'+wid;
  if(S.cm.key!==key){S.cm={key,list:[],state:'loading',sig:''};paintComments()}
  try{
    const r=await api('GET','/api/shared/'+encodeURIComponent(owner)+'/'+encodeURIComponent(wid));
    if(S.cm.key!==key)return null;
    const sig=JSON.stringify(r.comments);
    if(S.cm.state!=='ok'||S.cm.sig!==sig){S.cm={key,list:r.comments,state:'ok',sig};paintComments()}
    return r;
  }catch(e){
    if(S.cm.key!==key)return null;
    S.cm.state=e.status===404?'none':'error';paintComments();return null;
  }
}
async function fetchShared(quiet){
  const sh=S.ui.shared;if(!sh)return;
  const r=await loadComments(sh.owner,sh.wid,quiet);
  if(S.ui.shared!==sh)return;
  if(r&&!sh.data){sh.data=r;sh.state='ok';requestRender()}
  else if(!r&&!sh.data&&S.cm.state!=='loading'){sh.state=S.cm.state==='none'?'gone':'error';requestRender()}
}
function sharedStats(b){
  let sets=0,vol=0;(b.exercises||[]).forEach(ex=>ex.sets.forEach(s=>{sets++;vol+=(+s.w||0)*(+s.r||0)}));
  return {sets,vol,exs:(b.exercises||[]).length};
}
function vShared(){
  const sh=S.ui.shared;
  const back=`<div class="row" style="margin:6px 0 8px"><button class="iconbtn" data-a="sharedBack" aria-label="Back to the crew" style="margin-left:-10px">${ic('back')}</button><span class="label">Crew session</span></div>`;
  if(!sh.data){
    return `<div class="wrap">${back}<div class="card empty"><div>${sh.state==='gone'?'This session is no longer shared.':sh.state==='error'?'This session could not be loaded. Try again in a moment.':'Loading session…'}</div></div></div>`;
  }
  const d=sh.data,b=d.body||{},cardio=b.type==='cardio',st=sharedStats(b);
  const tile=(n,l)=>`<div class="card stat" style="padding:12px 8px"><div class="num" style="font-size:28px">${n}</div><div class="label">${l}</div></div>`;
  const tiles=cardio?cardioTiles({durationSec:b.durationSec,cardio:b.cardio||{}})
    :`<div class="stats" style="grid-template-columns:repeat(4,1fr)">${tile(st.sets,'Sets')}${tile(st.exs,'Exercises')}${tile(fmtVol(st.vol),'Kg')}${tile(fmtDur(b.durationSec),'Time')}</div>`;
  const pbs=(b.pbs||[]).length?`<div class="card gold"><div class="label" style="color:var(--champ)">Personal bests in this session</div><div class="list" style="margin-top:6px">${b.pbs.map(p=>`<div class="li" style="padding:9px 2px"><div class="pbmark" style="width:32px;height:32px">${ic('trophy')}</div><div class="grow"><div class="t">${esc(p.n)}</div><div class="s">${esc(p.t)}</div></div></div>`).join('')}</div></div>`:'';
  const blocks=(b.exercises||[]).map(ex=>`<div class="card"><div class="row sb" style="align-items:flex-start"><div><h3 style="font-size:24px">${esc(ex.name)}</h3><div class="muted" style="font-size:12px;margin-top:2px">${esc(MUSCLE_LABEL[ex.muscle]||'')}</div></div></div>
   <table class="tbl" style="margin-top:8px"><thead><tr><th>Set</th><th>kg</th><th>Reps</th></tr></thead><tbody>${ex.sets.map((s,i)=>`<tr><td>${i+1}</td><td class="n">${kg(s.w)}</td><td class="n">${s.r}${s.pb?` <span class="badge-pb">PB</span>`:''}</td></tr>`).join('')}</tbody></table></div>`).join('');
  return `<div class="wrap">${back}<div class="stack">
   <div><div class="date label" style="color:var(--champ)">${esc(d.mine?'You':d.name)} · ${fromDay(d.day).toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long'})}</div><h1 style="font-size:38px;margin-top:6px">${esc(b.name||'Workout')}</h1></div>
   ${tiles}${pbs}${blocks}
   <div class="card"><div class="sec-h" style="margin:0 0 8px"><h2 style="font-size:22px">Comments</h2></div><div id="cmwrap">${commentsHTML(d.owner,d.wid)}</div></div></div></div>`;
}
function feedView(){
  const crew=curCrew();
  const f=S.feed,items=f.id===S.crewId?f.items:[];
  const prompt=shareOn()?`<div class="row sb" style="align-items:center"><span class="chip gold">Sharing on</span><button class="link" data-a="shareSet" data-v="0">Turn off</button></div>`
    :`<div class="card gold"><h3 style="margin-bottom:6px">Share your sessions</h3><div class="muted" style="font-size:13px;margin-bottom:12px">Let ${esc(crew?crew.name:'your crew')} see what you train and how heavy you lift, and comment on it. Session notes stay private. You can turn this off any time.</div><button class="btn" data-a="shareSet" data-v="1">Share my sessions</button></div>`;
  const newer=S.act.items.filter(x=>!S.act.seen||x.at>S.act.seen);
  const act=S.act.items.length?`<div class="card"><div class="sec-h" style="margin:0 0 4px"><h2 style="font-size:22px">Comments on your sessions</h2></div><div class="list">${S.act.items.slice(0,5).map(x=>`<button class="li" data-a="openOwn" data-w="${esc(x.wid)}"><div class="pbmark">${ic('note')}</div><div class="grow"><div class="t ell">${esc(x.name)} on ${esc(x.title||'your session')}${newer.some(n=>n.id===x.id)?' <span class="chip gold" style="height:20px;font-size:10.5px;margin-left:4px">New</span>':''}</div><div class="s ell">${esc(x.text)}</div></div></button>`).join('')}</div></div>`:'';
  let list;
  if(f.state==='idle'||(f.id!==S.crewId&&f.state!=='error'&&f.state!=='offline'))list=`<div class="card empty"><div>Loading sessions…</div></div>`;
  else if(f.state==='offline')list=`<div class="card empty"><div>You are offline. Sessions load when you are back online.</div></div>`;
  else if(f.state==='error')list=`<div class="card empty"><div>Sessions could not be loaded. Your own data is safe. Try again in a moment.</div></div>`;
  else if(!items.length)list=`<div class="card empty"><h3>No sessions shared yet</h3><div>When crew members share their sessions, you can open them here to see what they trained and how heavy they lifted.</div></div>`;
  else list=`<div class="card"><div class="list">${items.map(it=>{
    const b=it.body||{},cardio=b.type==='cardio';
    const sub=cardio?cardioLine({durationSec:b.durationSec,cardio:b.cardio||{}}):`${it.exercises} exercise${it.exercises===1?'':'s'} · ${(b.sum||{}).sets||0} set${((b.sum||{}).sets||0)===1?'':'s'} · ${fmtVol((b.sum||{}).vol)} kg`;
    return `<button class="li" data-a="openShared" data-o="${esc(it.owner)}" data-w="${esc(it.wid)}"><div class="rank r${it.mine?'1':'x'}" style="flex:none">${esc((it.name||'?').slice(0,1).toUpperCase())}</div>
     <div class="grow"><div class="t ell">${esc(it.name)}${it.mine?' (you)':''} · ${esc(b.name||'Workout')}${cardio?' <span class="chip" style="height:20px;font-size:10.5px;margin-left:4px">Cardio</span>':''}${(b.pbs||[]).length?` <span class="badge-pb" style="margin-left:4px">${ic('trophy')}${b.pbs.length}</span>`:''}</div><div class="s ell">${fmtDate(it.day)} · ${esc(sub)}</div></div>
     <div class="r s" style="display:flex;align-items:center;gap:4px">${it.comments?`${ic('note')}${it.comments}`:''}</div></button>`}).join('')}</div></div>`;
  return `${prompt}${act}${list}`;
}
function afterRender(){
  updateBadge();
  if(S.route==='crew'&&S.ui.cview==='feed'&&!S.ui.shared){
    if(S.feed.id!==S.crewId||S.feed.state==='idle')feedLoad();
    activityLoad().then(()=>{});
    if(S.act.items.length)markSeen();
  }
  if(S.route==='crew'&&S.ui.shared&&!S.ui.shared.data&&!S.ui.shared.fetching){S.ui.shared.fetching=true;fetchShared().finally(()=>{if(S.ui.shared)S.ui.shared.fetching=false})}
  if(S.route==='history'&&S.ui.sid&&!S.ui.edit&&$('#cmwrap')&&shareOn()){
    const k=S.uid+'/'+S.ui.sid;
    if(S.cm.key!==k||S.cm.state==='loading')loadComments(S.uid,S.ui.sid);else paintComments();
  }
}

/* ---------- actions ---------- */
const EXTRA_A={
 pastSheet(){closeSheet();if(S.meta.active){toast('Finish or discard your current workout first');go('workout');return}openPastSheet()},
 pastGo(){
  const day=$('#pdate')&&$('#pdate').value,today=dayKey(new Date());
  if(!day||day>today){toast('Pick today or an earlier date');return}
  const name=(($('#pname')&&$('#pname').value)||'').replace(/\s+/g,' ').trim().slice(0,40)||'Workout';
  closeSheet();startWorkout({name,past:day});setTimeout(openAddEx,60);
 },
 cardioSheet(){closeSheet();S.ui.cd=cdDraft();openCardioSheet()},
 cardioEdit(el){S.ui.cd=cdDraft(el.dataset.id);openCardioSheet()},
 cdKind(el){cdRead();S.ui.cd.kind=el.dataset.k;openCardioSheet()},
 cdSave(){cdSave()},
 shareSet(el){
  const on=el.dataset.v==='1';
  if(on===shareOn())return;
  setSetting({shareSessions:on});
  if(on){toast('Sharing is on. Your crews can now see your sessions.');shareSync();render()}
  else{
    api('POST','/api/unshare').then(()=>{shareSave({});toast('Sharing is off. Your sessions were removed from the crew.');render()})
      .catch(e=>{setSetting({shareSessions:true});toast(e.message||'Could not stop sharing. Try again.');render()});
  }
 },
 cview(el){S.ui.cview=el.dataset.v;S.ui.shared=null;render()},
 openShared(el){S.ui.shared={owner:el.dataset.o,wid:el.dataset.w,data:null,state:'loading'};S.cm={key:'',list:[],state:'idle',sig:''};render()},
 sharedBack(){S.ui.shared=null;S.cm={key:'',list:[],state:'idle',sig:''};render();feedLoad(true)},
 openOwn(el){const id=el.dataset.w;if(!S.workouts[id]||S.workouts[id].deleted){toast('That session is no longer in your history');return}S.ui.shared=null;S.ui.sid=id;S.ui.edit=false;S.ui.draft=null;go('history');render()},
 async cmPost(){
  const t=$('#cmText');if(!t)return;const text=t.value.trim();if(!text)return;
  const [o,id]=[S.cm.key.slice(0,S.cm.key.indexOf('/')),S.cm.key.slice(S.cm.key.indexOf('/')+1)];
  t.disabled=true;
  try{const r=await api('POST','/api/shared/'+encodeURIComponent(o)+'/'+encodeURIComponent(id)+'/comments',{text});S.cm.list=r.comments;S.cm.sig=JSON.stringify(r.comments);S.cm.state='ok';paintComments();const n=$('#cmText');if(n)n.value=''}
  catch(e){t.disabled=false;toast(e.message||'Could not post your comment')}
 },
 async cmDel(el){
  try{const r=await api('DELETE','/api/comments/'+el.dataset.id);S.cm.list=r.comments;S.cm.sig=JSON.stringify(r.comments);paintComments()}
  catch(e){toast(e.message||'Could not delete that comment')}
 }
};
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target&&e.target.id==='cmText'){e.preventDefault();EXTRA_A.cmPost()}});
