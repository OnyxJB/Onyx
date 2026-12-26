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
  other:{n:'Other cardio',pace:null,f:['dist','level']},
  pilates:{n:'Pilates',pace:null,f:[],pil:true}
};
const PIL_STYLES=['Mat','Reformer','Clinical','Barre','Other'],PIL_INTENS=['Light','Moderate','Hard'],
  PIL_MUSCLES=['Core','Glutes','Back','Hips','Legs','Arms','Shoulders','Chest','Full body'];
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
  if(c.style)b.push(c.style);
  if(c.inten)b.push(c.inten);
  if(c.cal>0)b.push(fmtNum(c.cal,0)+' kcal');
  return b.join(' · ');
}
function cardioRow(w){
  const c=w.cardio||{};
  return `<button class="li" data-a="openSession" data-id="${esc(w.id)}"><div class="grow"><div class="t ell">${esc(w.name)} <span class="chip" style="margin-left:6px;height:20px;font-size:10.5px">${c.kind==='pilates'?'Pilates':'Cardio'}</span></div>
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
  if(c.style)t.push(['Style',c.style]);
  if(c.inten)t.push(['Intensity',c.inten]);
  const mus=(c.muscles||[]).filter(m=>PIL_MUSCLES.includes(m));
  return `<div class="stats" style="grid-template-columns:repeat(2,1fr)">${t.map(x=>`<div class="card stat" style="padding:14px 10px"><div class="num" style="font-size:${String(x[1]).length>9?22:28}px">${esc(x[1])}</div><div class="label">${esc(x[0])}</div></div>`).join('')}</div>${mus.length?`<div class="card" style="margin-top:10px"><div class="label" style="margin-bottom:8px">Muscles worked</div><div class="row wrap" style="gap:6px">${mus.map(m=>`<span class="chip gold">${esc(m)}</span>`).join('')}</div></div>`:''}`;
}
const privBtn=w=>S.mode==='cloud'?`<button class="btn ghost grow sm" data-a="togglePrivate" data-id="${esc(w.id)}">${w.private?'Share with crew':'Make private'}</button>`:'';
function vCardioSession(w){
  return `<div class="wrap"><div class="row" style="margin:6px 0 8px"><button class="iconbtn" data-a="backHist" aria-label="Back to history" style="margin-left:-10px">${ic('back')}</button><span class="label">${(w.cardio||{}).kind==='pilates'?'Pilates':'Cardio'}</span></div><div class="stack">
  <div><div class="date label" style="color:var(--champ)">${fromDay(w.day).toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div><h1 style="font-size:38px;margin-top:6px">${esc(w.name)}</h1>${w.notes?`<p class="muted" style="margin:8px 0 0">${esc(w.notes)}</p>`:''}</div>
  ${cardioTiles(w)}
  ${withRow('w:'+w.id,w.with)}${photoBlock(w)}
  <div class="row" style="gap:8px"><button class="btn ghost grow sm" data-a="cardioEdit" data-id="${esc(w.id)}">${ic('edit')}Edit</button>${privBtn(w)}<button class="btn danger sm" data-a="delAsk" aria-label="Delete session">${ic('trash')}</button></div><div id="delbox"></div>
  ${ownComments(w)}</div></div>`;
}
function cdDraft(id){
  const w=id&&S.workouts[id];
  if(w){
    const c=w.cardio||{},k=CARDIO[c.kind]||CARDIO.other;
    return {id,kind:CARDIO[c.kind]?c.kind:'other',name:w.name,day:w.day,startedAt:w.startedAt,mins:String(Math.round((w.durationSec||0)/60)),dist:c.dist||'',level:c.level||'',incline:c.incline||'',floors:c.floors||'',
      spm:c.spm||'',pace:paceStr(k.pace,c.pace),hr:c.hr||'',cal:c.cal||'',notes:w.notes||'',priv:!!w.private,style:c.style||'',inten:c.inten||'',muscles:(c.muscles||[]).slice()};
  }
  const lk=ls.get('onyx:cdkind');
  return {id:null,kind:lk&&CARDIO[lk]&&!CARDIO[lk].pil?lk:'bike',name:'',day:dayKey(new Date()),mins:'',dist:'',level:'',incline:'',floors:'',spm:'',pace:'',hr:'',cal:'',notes:'',priv:false,style:'',inten:'',muscles:[]};
}
const CD_KEYS=['name','day','mins','dist','level','incline','floors','spm','pace','hr','cal','notes'];
function cdRead(){const d=S.ui.cd;if(!d)return;CD_KEYS.forEach(k=>{const el=$('#cd_'+k);if(el)d[k]=el.value});const pv=$('#cd_priv');if(pv)d.priv=pv.checked}
function openCardioSheet(){
  const d=S.ui.cd,k=CARDIO[d.kind],fld=(key)=>{const f=CF[key];return `<label class="stack" style="gap:6px"><span class="label">${f[0]}</span><input class="field" id="cd_${key}" inputmode="${f[1]}" autocomplete="off" placeholder="${f[2]}" value="${esc(d[key])}"></label>`};
  const paceLbl=k.pace==='speed'?['Avg speed (km/h)','24.5']:k.pace==='km'?['Avg pace (min per km)','5:30']:k.pace==='500'?['Avg pace (per 500 m)','2:10']:null;
  const pil=!!k.pil,pilBlock=pil?`<div class="stack" style="gap:6px"><span class="label">Style</span><div class="row wrap" style="gap:6px">${PIL_STYLES.map(x=>`<button class="pill" data-a="pilSet" data-f="style" data-v="${x}" aria-pressed="${d.style===x}">${x}</button>`).join('')}</div></div>
   <div class="stack" style="gap:6px"><span class="label">Intensity</span><div class="row wrap" style="gap:6px">${PIL_INTENS.map(x=>`<button class="pill" data-a="pilSet" data-f="inten" data-v="${x}" aria-pressed="${d.inten===x}">${x}</button>`).join('')}</div></div>
   <div class="stack" style="gap:6px"><span class="label">Muscles worked</span><div class="row wrap" style="gap:6px">${PIL_MUSCLES.map(x=>`<button class="pill" data-a="pilMus" data-v="${x}" aria-pressed="${d.muscles.includes(x)}">${x}</button>`).join('')}</div></div>`:'';
  const sh=openSheet(`<h2>${d.id?'Edit ':'Log '}${pil?'pilates':'cardio'}</h2>
   ${pil?'':`<div class="row wrap" style="gap:6px;margin-bottom:14px">${Object.entries(CARDIO).filter(([id,c])=>!c.pil).map(([id,c])=>`<button class="pill" data-a="cdKind" data-k="${id}" aria-pressed="${d.kind===id}">${c.n}</button>`).join('')}</div>`}
   <div class="stack" style="gap:12px">
   ${d.kind==='other'?`<label class="stack" style="gap:6px"><span class="label">What did you do?</span><input class="field" id="cd_name" maxlength="40" placeholder="Stair climb, boxing, swim…" value="${esc(d.name)}"></label>`:''}${pil?`<label class="stack" style="gap:6px"><span class="label">Class name (optional)</span><input class="field" id="cd_name" maxlength="40" placeholder="Reformer with Sam" value="${esc(d.name)}"></label>`:''}
   <div class="row" style="gap:10px"><label class="grow stack" style="gap:6px"><span class="label">Date</span><input class="field" type="date" id="cd_day" max="${dayKey(new Date())}" value="${esc(d.day)}"></label>
    <label class="grow stack" style="gap:6px"><span class="label">Time (min)</span><input class="field" id="cd_mins" inputmode="decimal" autocomplete="off" placeholder="30" value="${esc(d.mins)}"></label></div>
   ${pilBlock}
   <div class="row" style="gap:10px">${k.f.slice(0,2).map(fld).map(h=>`<div class="grow">${h}</div>`).join('')}</div>
   ${k.f.length>2?`<div class="row" style="gap:10px">${k.f.slice(2).map(fld).map(h=>`<div class="grow">${h}</div>`).join('')}</div>`:''}
   ${paceLbl?`<label class="stack" style="gap:6px"><span class="label">${paceLbl[0]}</span><input class="field" id="cd_pace" inputmode="${k.pace==='speed'?'decimal':'text'}" autocomplete="off" placeholder="${paceLbl[1]}" value="${esc(d.pace)}"><span class="muted" style="font-size:12px">Leave blank and it is worked out from your distance and time.</span></label>`:''}
   <div class="row" style="gap:10px"><label class="grow stack" style="gap:6px"><span class="label">Avg heart rate</span><input class="field" id="cd_hr" inputmode="numeric" autocomplete="off" placeholder="bpm" value="${esc(d.hr)}"></label>
    <label class="grow stack" style="gap:6px"><span class="label">Calories</span><input class="field" id="cd_cal" inputmode="numeric" autocomplete="off" placeholder="kcal" value="${esc(d.cal)}"></label></div>
   <label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" id="cd_priv" ${d.priv?'checked':''} style="width:22px;height:22px;accent-color:#d4af37"><span><b>Keep this private</b><br><span class="muted" style="font-size:12px">Otherwise it is shared with your crew.</span></span></label>
   ${d.id?'':photoField()}
   <label class="stack" style="gap:6px"><span class="label">Notes</span><textarea class="field" id="cd_notes" placeholder="${pil?'Exercises, how it felt, what to work on':'Route, how it felt, anything worth remembering'}">${esc(d.notes)}</textarea></label>
   <button class="btn big" data-a="cdSave">${ic('check')}Save ${pil?'pilates':'cardio'}</button><button class="btn dark" data-a="closeSheet">Cancel</button></div>`);
  photoMount(sh);
  return sh;
}
function cdSave(){
  cdRead();const d=S.ui.cd,k=CARDIO[d.kind];
  const mins=cdNum(d.mins);
  if(!(mins>0)){toast('Enter how long it took');return}
  const day=d.day&&d.day<=dayKey(new Date())?d.day:dayKey(new Date());
  const dur=Math.round(mins*60),c={kind:d.kind},put1=(key,v)=>{if(v!=null&&v>0)c[key]=v};
  k.f.forEach(key=>put1(key,cdNum(d[key])));
  if(k.pil){if(d.style)c.style=d.style;if(d.inten)c.inten=d.inten;if(d.muscles&&d.muscles.length)c.muscles=d.muscles.filter(m=>PIL_MUSCLES.includes(m))}
  put1('pace',parsePace(d.pace,k.pace));put1('hr',cdNum(d.hr));put1('cal',cdNum(d.cal));
  const old=d.id&&S.workouts[d.id];
  let startedAt;
  if(old&&old.day===day)startedAt=old.startedAt;
  else if(old)startedAt=new Date(day+'T'+pad(new Date(old.startedAt).getHours())+':'+pad(new Date(old.startedAt).getMinutes())+':00').toISOString();
  else if(day===dayKey(new Date()))startedAt=new Date(Date.now()-dur*1000).toISOString();
  else startedAt=new Date(day+'T12:00:00').toISOString();
  const w={id:d.id||uid('w_'),name:(d.kind==='other'||k.pil)?(String(d.name||'').replace(/\s+/g,' ').trim().slice(0,40)||(k.pil&&d.style&&d.style!=='Other'?d.style+' pilates':k.n)):k.n,type:'cardio',programId:null,dayId:null,
    startedAt,endedAt:new Date(new Date(startedAt).getTime()+dur*1000).toISOString(),day,durationSec:dur,notes:String(d.notes||'').trim(),
    exercises:[],cardio:c,createdAt:old?old.createdAt:new Date().toISOString(),sample:false,private:!!d.priv};
  if(old)w.editedAt=new Date().toISOString();
  put('workouts',w);if(!k.pil)ls.set('onyx:cdkind',d.kind);if(!old)takePending(w.id);
  closeSheet();S.ui.cd=null;S.ui.sid=w.id;S.ui.edit=false;toast(old?(k.pil?'Pilates updated':'Cardio updated'):(k.pil?'Pilates saved. Nice work.':'Cardio saved. Nice work.'));go('history');render();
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
const shareWanted=()=>settings().shareSessions!==false;
const shareOn=()=>S.mode==='cloud'&&shareWanted()&&S.crews.length>0;
const shareKey=()=>'onyx:shared:'+S.uid;
function shareSent(){try{return JSON.parse(ls.get(shareKey())||'{}')||{}}catch(e){return {}}}
function shareSave(m){ls.set(shareKey(),JSON.stringify(m))}
function hash(s){let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return String(h)}
function sharePayload(w){
  const st=sessionStats(w),cardio=w.type==='cardio';
  const b={name:String(w.name||'Workout').slice(0,60),type:cardio?'cardio':'strength',durationSec:w.durationSec||0,startedAt:w.startedAt,
    sum:{exs:st.exs,sets:st.sets,vol:Math.round(st.vol)},
    top:cardio?[]:(w.exercises||[]).map(ex=>{let b=null;cleanSets(ex.sets).forEach(s=>{if(!b||s.w>b.w||(s.w===b.w&&s.r>b.r))b={w:s.w,r:s.r}});return b&&b.w>0?{n:ex.name,w:b.w,r:b.r}:null}).filter(Boolean).sort((x,y)=>y.w-x.w).slice(0,3),
    pbs:cardio?[]:pbsForWorkout(w.id).slice(0,8).map(e=>({n:exInfo(e.exId).name,t:pbText(e)})),
    exercises:(w.exercises||[]).slice(0,40).map(ex=>({name:ex.name,muscle:ex.muscle,sets:cleanSets(ex.sets).slice(0,30).map(s=>({w:s.w,r:s.r,pb:s.pb&&s.pb.length?1:0}))})).filter(e=>e.sets.length)};
  if(cardio)b.cardio=w.cardio||{};
  if(w.photo)b.ph=1;
  if(w.with&&w.with.length)b.with=w.with.slice(0,8).map(x=>({id:x.id,name:String(x.name||'').slice(0,40)}));
  if(typeof newMilestones==='function'){const ms=newMilestones(w.id).map(a=>a.label);if(ms.length)b.ms=ms}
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
    const elig=D().sessions.filter(w=>!w.sample&&!w.private&&w.day>=cut).slice(-150);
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
  const on=shareWanted();
  return `<div class="card"><h3 style="margin-bottom:6px">Share sessions with my crews</h3><div class="muted" style="font-size:13px;margin-bottom:12px">${on
    ?'Your finished workouts appear in your crew feed. Crew members can open them to see what you trained and how heavy you lifted, react and comment. You can mark any single workout Private. Session notes are never shared.'
    :'Off. None of your workouts are shared. Turn this on and your finished workouts appear in your crew feed. Session notes are never shared.'}</div>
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
    S.feed={id,items:r.items,state:'ok',sig,more:r.items.length>=30};
    if((changed||force)&&S.route==='home'&&!S.ui.shared)requestRender();
    avSync(r.items.map(x=>({id:x.owner,av:x.av})));
  }catch(e){
    S.feed.state=e.status===0?'offline':'error';
    if(S.route==='home'&&!S.ui.shared)requestRender();
  }
}
async function activityLoad(){
  if(S.mode!=='cloud'||!S.uid)return;
  try{
    const seen=ls.get('onyx:seenAct:'+S.uid)||null;
    const r=await api('GET','/api/activity'+(seen?'?since='+encodeURIComponent(seen):''));
    const was=S.act.count,pc=typeof wants==='function'?wants('nComments'):true,pr=typeof wants==='function'?wants('nReactions'):true,pt=typeof wants==='function'?wants('nTags'):true;
    S.act={count:(pc?(r.count||0):0)+(pr?(r.rcount||0):0)+(pt?(r.tcount||0):0),items:pc?(r.items||[]):[],rx:pr?(r.reactions||[]):[],tags:pt?(r.tags||[]):[],seen};
    if(was!==S.act.count)updateBadge();
    announce();
  }catch(e){}
}
let annId=0,rxMark='';
function announceTags(){
  const key='onyx:tagseen:'+S.uid,seenT=jget(key,{}),fresh=(S.act.tags||[]).filter(t=>!seenT[t.owner+':'+t.wid]);
  if(!fresh.length)return;
  (S.act.tags||[]).forEach(t=>{seenT[t.owner+':'+t.wid]=1});
  const ks=Object.keys(seenT);while(ks.length>60)delete seenT[ks.shift()];
  try{ls.set(key,JSON.stringify(seenT))}catch(e){}
  const x=fresh[0];
  toast(null,{ms:7000,html:`<button class="link" style="text-align:left;display:block;width:100%" data-a="openShared" data-o="${esc(x.owner)}" data-w="${esc(x.wid)}"><div style="font-weight:700">${esc(x.name)} added you to a workout${fresh.length>1?` (and ${fresh.length-1} more)`:''}</div><div class="muted" style="font-size:12px">${esc(x.title||'Workout')}. Tap to view.</div></button>`});
}
function announce(){
  announceTags();
  const fresh=S.act.items.filter(x=>x.id>annId&&(!S.act.seen||x.at>S.act.seen));
  const top=S.act.items.reduce((m,x)=>Math.max(m,x.id),annId);
  const viewing=S.route==='home'&&!S.ui.shared;
  annId=top;
  const rxFresh=(S.act.rx||[]).filter(x=>x.at>rxMark&&(!S.act.seen||x.at>S.act.seen));
  rxMark=(S.act.rx||[]).reduce((m,x)=>x.at>m?x.at:m,rxMark);
  if(viewing)return;
  if(!fresh.length&&rxFresh.length){
    const x=rxFresh[0],e=(REACT.find(r=>r[0]===x.kind)||[0,'👍'])[1];
    toast(null,{ms:7000,html:`<button class="link" style="text-align:left;display:block;width:100%" data-a="openOwn" data-w="${esc(x.wid)}"><div style="font-weight:700">${rxFresh.length>1?rxFresh.length+' new reactions on your sessions':esc(x.name)+' reacted '+e+' to your '+esc(x.title||'session')}</div><div style="font-size:12px;margin-top:4px;color:var(--champ)">Tap to open</div></button>`});
    return;
  }
  if(!fresh.length)return;
  const one=fresh[0],many=fresh.length>1;
  toast(null,{ms:8000,html:`<button class="link" style="text-align:left;display:block;width:100%" data-a="openOwn" data-w="${esc(one.wid)}"><div style="font-weight:700">${many?fresh.length+' new comments on your sessions':esc(one.name)+' commented on your '+esc(one.title||'session')}</div><div class="muted" style="font-weight:500;font-size:13px;margin-top:2px;overflow-wrap:anywhere">${many?esc(one.name)+': '+esc(one.text.slice(0,80)):esc(one.text.slice(0,120))}</div><div style="font-size:12px;margin-top:4px;color:var(--champ)">Tap to open</div></button>`});
}
function markSeen(){
  const all=[...S.act.items,...(S.act.rx||[])];
  if(!all.length||!S.uid)return;
  const t=new Date(Date.parse(all.reduce((m,x)=>x.at>m?x.at:m,all[0].at))+1000).toISOString();
  ls.set('onyx:seenAct:'+S.uid,t);S.act.seen=t;S.act.count=0;updateBadge();
}
function updateBadge(){
  $$('[data-nv="home"]').forEach(b=>{
    let x=b.querySelector('.bdg');
    if(S.act.count>0){if(!x){x=document.createElement('i');x.className='bdg';b.appendChild(x)}x.textContent=S.act.count>9?'9+':String(S.act.count)}
    else if(x)x.remove();
  });
}
function extraPoll(){
  if(S.mode!=='cloud')return;
  activityLoad();
  if(S.ui.shared)fetchShared(true);
  else if(S.route==='home')feedLoad();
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
   <div class="row" style="gap:12px;align-items:center">${avHTML(d.owner,d.name,52,true)}<div class="grow"><div class="date label" style="color:var(--champ)">${esc(d.mine?'You':d.name)} · ${esc(postTime(b,d.day))}</div><h1 style="font-size:34px;margin-top:4px">${esc(b.name||'Workout')}</h1></div></div>
   ${b.ph?photoImg(d.owner,d.wid):''}${(b.with||[]).length?`<div class="muted" style="font-size:14px">Trained with <b style="color:var(--text)">${esc(withText(b.with))}</b></div>`:''}${reactBar(d.owner,d.wid,d.reactions)}${!d.mine&&!cardio&&(b.exercises||[]).length?`<button class="btn big" data-a="tryWorkout">${ic('copy')}Try this workout</button>`:''}${tiles}${pbs}${blocks}
   <div class="card"><div class="sec-h" style="margin:0 0 8px"><h2 style="font-size:22px">Comments</h2></div><div id="cmwrap">${commentsHTML(d.owner,d.wid)}</div></div></div></div>`;
}
function afterRender(){
  updateBadge();
  if(typeof lbAfter==='function')lbAfter();
  if(typeof p3After==='function')p3After();
  if(typeof photoBind==='function')photoBind();
  if(typeof pushAfter==='function')pushAfter();
  if(S.route==='home'&&!S.ui.shared){
    if(S.feed.id!==S.crewId||S.feed.state==='idle')feedLoad();
    activityLoad();
    if(S.act.items.length)markSeen();
  }
  if(S.ui.shared&&!S.ui.shared.data&&!S.ui.shared.fetching){S.ui.shared.fetching=true;fetchShared().finally(()=>{if(S.ui.shared)S.ui.shared.fetching=false})}
  if(S.route==='history'&&S.ui.sid&&!S.ui.edit&&$('#cmwrap')&&shareOn()){
    const k=S.uid+'/'+S.ui.sid;
    if(S.cm.key!==k||S.cm.state==='loading')loadComments(S.uid,S.ui.sid);else paintComments();
  }
  const f=$('#avfile');if(f)f.onchange=onAvatarFile;
  shareNotice();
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
 togglePrivate(el){const w=S.workouts[el.dataset.id];if(!w)return;const now=!w.private;put('workouts',{...w,private:now,editedAt:new Date().toISOString()});toast(now?'Now private. Removed from the crew feed.':'Shared with your crew.');render()},
 cardioSheet(){closeSheet();S.ui.pphoto=null;S.ui.cd=cdDraft();openCardioSheet()},
 cardioEdit(el){S.ui.cd=cdDraft(el.dataset.id);openCardioSheet()},
 cdKind(el){cdRead();S.ui.cd.kind=el.dataset.k;openCardioSheet()},
 pilatesSheet(){closeSheet();S.ui.pphoto=null;S.ui.cd=cdDraft();S.ui.cd.kind='pilates';openCardioSheet()},
 pilSet(el){cdRead();const d=S.ui.cd,f=el.dataset.f,v=el.dataset.v;d[f]=d[f]===v?'':v;openCardioSheet()},
 pilMus(el){cdRead();const d=S.ui.cd,v=el.dataset.v,i=d.muscles.indexOf(v);if(i>=0)d.muscles.splice(i,1);else d.muscles.push(v);openCardioSheet()},
 cdSave(){cdSave()},
 shareSet(el){
  const on=el.dataset.v==='1';
  if(on===shareWanted())return;
  setSetting({shareSessions:on});
  if(on){toast('Sharing is on. Your crews can now see your workouts.');shareSync();render()}
  else{
    api('POST','/api/unshare').then(()=>{shareSave({});toast('Sharing is off. Your sessions were removed from the crew.');render()})
      .catch(e=>{setSetting({shareSessions:true});toast(e.message||'Could not stop sharing. Try again.');render()});
  }
 },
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
