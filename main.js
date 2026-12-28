/* ===== render and routing ===== */
const NAV=[['home','Home','home'],['history','Workouts','clock'],['crew','Leaderboard','trophy'],['profile','Profile','user']];
const VIEWS={home:vHome,library:vLibrary,progress:vProgress,history:vHistory,programs:vPrograms,workout:vWorkout,account:vAccount,crew:vCrew,profile:vProfile};
let lastKey='';
let lastRoute=null;
function flareEyes(){
  const p=$('.panther');if(!p)return;
  p.classList.remove('flare');void p.offsetWidth;p.classList.add('flare');
  clearTimeout(flareEyes.t);flareEyes.t=setTimeout(()=>p.classList.remove('flare'),1700);
}
function render(){
  if(!S.ready||S.authShown)return;
  showShell();
  const r=VIEWS[S.route]?S.route:'home';
  document.body.dataset.view=r;
  if(r!==lastRoute){flareEyes();lastRoute=r}
  const key=r+'|'+(S.ui.sid||'')+(S.ui.pid||'')+(S.ui.ptab||'')+(S.ui.edit?'e':'');
  const y=window.scrollY;
  $('#view').innerHTML=hubBar(r)+VIEWS[r]();
  $$('[data-nv]').forEach(b=>b.setAttribute('aria-current',b.dataset.nv===tabOf(r)?'page':'false'));
  if(key!==lastKey){window.scrollTo(0,0);lastKey=key}else window.scrollTo(0,y);
  drawCharts($('#view'));renderRestBar();renderMini();
  const imp=$('#impfile');if(imp)imp.onchange=onImport;
  setSync(S.sync);
  if(typeof afterRender==='function')afterRender();
}
let rq=null;
function requestRender(){
  clearTimeout(rq);
  rq=setTimeout(()=>{const ae=document.activeElement;if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)&&$('#view').contains(ae)){S.ui.pending=true;return}if(S.ready)render()},90);
}
document.addEventListener('focusout',()=>{if(S.ui.pending)setTimeout(()=>{const ae=document.activeElement;if(S.ui.pending&&!(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))){S.ui.pending=false;render()}},350)});
window.addEventListener('hashchange',()=>{S.route=(location.hash||'#home').slice(1);if(!VIEWS[S.route])S.route='home';render()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#sheetRoot').firstChild)closeSheet()});
function refocus(id,pos){const n=$('#'+id);if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}}

/* ===== helpers for the live workout ===== */
const activeEx=key=>{const a=S.meta.active;return a&&a.exercises.find(e=>e.key===key)};
function readRow(row,s){
  $$('input[data-in="set"]',row).forEach(i=>{const v=num(i.value);s[i.dataset.f]=v});
}
function openAddEx(){
  openPicker({multi:true,title:'Add exercises',onDone:ids=>{const a=S.meta.active;if(!a)return;ids.forEach(id=>a.exercises.push(newExerciseEntry(id)));saveActive(false);render()}});
}
function openExMenu(key){
  const a=S.meta.active,i=a.exercises.findIndex(e=>e.key===key),ex=a.exercises[i];
  openSheet(`<h2>${esc(ex.name)}</h2><div class="menu">
   ${i>0?`<button data-a="wMove" data-k="${key}" data-d="-1">${ic('up')}Move up</button>`:''}
   ${i<a.exercises.length-1?`<button data-a="wMove" data-k="${key}" data-d="1">${ic('down')}Move down</button>`:''}
   <button data-a="wRmSet" data-k="${key}">${ic('minus')}Remove last set</button>
   <button data-a="wInfo" data-id="${esc(ex.exId)}">${ic('book')}Instructions and history</button>
   <div id="rmx"><button class="danger" data-a="wRmAsk" data-k="${key}">${ic('trash')}Remove exercise</button></div></div>`);
}
function onImport(e){
  const f=e.target.files&&e.target.files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{try{const n=importJSON(String(rd.result));toast(n?`Restored ${n} item${n>1?'s':''}. Existing data was kept.`:'Nothing new to restore. All of that data is already here.');render()}catch(err){toast(err.message||'Could not read that file.')}};
  rd.readAsText(f);
}
async function saveFile(name,text){
  try{
    const mime=name.endsWith('.csv')?'text/csv':'application/json';
    const u=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}));
    const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),3000);toast('Backup downloaded');
  }catch(e){toast('Could not create the download.')}
}

/* ===== actions (click) ===== */
const A={
 ...CREW_A,...AUTH_A,...EXTRA_A,
 scrim(el,e){if(e.target===el)closeSheet()},
 closeSheet(){closeSheet()},
 nav(el){S.ui.shared=null;S.ui.sid=null;S.ui.pid=null;S.ui.edit=false;S.ui.draft=null;if(el.dataset.t)S.ui.ptab=el.dataset.t;closeSheet();go(el.dataset.r)},
 startSheet(){if(S.meta.active){go('workout');return}openStartSheet()},
 startDay(el){closeSheet();startFromDay(el.dataset.p,el.dataset.d);applyStartName()},
 renameLift(){renameLift()},
 startEmpty(){closeSheet();const h=new Date().getHours();startWorkout({name:startNm()||(h<11?'Morning workout':h<16?'Midday workout':'Evening workout')});S.ui.startName='';setTimeout(openAddEx,60)},
 dupSession(el){closeSheet();const w=S.workouts[el.dataset.id];if(!w)return;startWorkout({name:w.name,programId:w.programId,dayId:w.dayId,copy:w.exercises,from:w.id});applyStartName();toast('Workout duplicated. Weights are pre-filled from that session.')},
 resume(){go('workout')},
 openSession(el){closeSheet();S.ui.sid=el.dataset.id;S.ui.edit=false;S.ui.draft=null;go('history')},
 openEx(el){closeSheet();openExerciseSheet(el.dataset.id)},
 exProgress(el){closeSheet();S.ui.pex=el.dataset.id;S.ui.ptab='exercise';S.ui.sid=null;go('progress')},
 pbEx(el){S.ui.pex=el.dataset.id;S.ui.ptab='exercise';render()},
 addToActive(el){const a=S.meta.active;if(!a)return;a.exercises.push(newExerciseEntry(el.dataset.id));saveActive(false);closeSheet();toast('Added to your workout');if(S.route==='workout')render()},
 editCustom(el){closeSheet();openCustomSheet('',()=>render(),S.exercises[el.dataset.id])},
 archiveCustom(el){const e=S.exercises[el.dataset.id];if(e){put('exercises',{...e,archived:true});closeSheet();toast('Exercise hidden. Past workouts keep their history.');render()}},
 newCustom(){openCustomSheet('',()=>{if(S.route==='library')render()})},
 lmuscle(el){S.ui.lm=el.dataset.m;render()},
 /* workout */
 step(el){
  const row=el.closest('.set'),a=S.meta.active,ex=activeEx(row.dataset.k),i=+row.dataset.i,s=ex.sets[i],f=el.dataset.f,d=+el.dataset.d;
  const inp=$(`input[data-f="${f}"]`,row),cur=num(inp.value),last=lastFor(ex.exId),prev=last?last.sets[i]:null;
  const step=f==='w'?settings().step:1;
  let v;
  if(cur==null)v=prev?(f==='w'?prev.w:prev.r):(d>0?step:0);else v=cur+d*step;
  v=Math.max(0,Math.round(v*100)/100);inp.value=v;s[f]=v;saveActive();
 },
 tick(el){
  const row=el.closest('.set'),a=S.meta.active,ex=activeEx(row.dataset.k),i=+row.dataset.i,s=ex.sets[i];
  readRow(row,s);
  if(!s.done){
   if(!(s.r>0)){toast('Enter the reps first');return}
   if(s.w==null)s.w=0;
   s.done=true;s.ts=a.past?a.startedAt:new Date().toISOString();
   const prevDone=ex.sets.slice(0,i).reverse().find(x=>x.done&&x.ts);
   const gap=prevDone?(Date.now()-new Date(prevDone.ts).getTime())/1000:0;
   s.restSec=!a.past&&prevDone&&gap<900?Math.round(gap):null;
   const hit=livePB(ex,i);s.pb=hit.length?hit:null;if(hit.length)pbToast(ex,s,hit);
   if(!a.past)a.rest={t:Date.now(),target:settings().rest};
  }else{s.done=false;s.pb=null;s.ts=null;s.restSec=null}
  saveActive(false);render();
 },
 addSet(el){const ex=activeEx(el.closest('.ex').dataset.k),l=ex.sets[ex.sets.length-1]||{w:null,r:8};ex.sets.push({w:l.w,r:l.r,done:false});saveActive();render()},
 noteToggle(el){const card=el.closest('.ex'),n=$('.note',card);n.hidden=!n.hidden;S.ui.noteOpen=n.hidden?null:card.dataset.k;if(!n.hidden)$('textarea',n).focus()},
 exMenu(el){openExMenu(el.closest('.ex').dataset.k)},
 wMove(el){const a=S.meta.active,i=a.exercises.findIndex(e=>e.key===el.dataset.k),j=i+ +el.dataset.d;if(j<0||j>=a.exercises.length)return;[a.exercises[i],a.exercises[j]]=[a.exercises[j],a.exercises[i]];saveActive();closeSheet();render()},
 wRmSet(el){const ex=activeEx(el.dataset.k);if(ex.sets.length>1)ex.sets.pop();saveActive();closeSheet();render()},
 wInfo(el){closeSheet();openExerciseSheet(el.dataset.id)},
 wRmAsk(el){$('#rmx').innerHTML=`<div class="inline-confirm" style="padding:12px 0"><span class="muted grow">Remove this exercise and its sets?</span><button class="btn danger sm" data-a="wRm" data-k="${el.dataset.k}">Remove</button><button class="btn dark sm" data-a="closeSheet">Keep</button></div>`},
 wRm(el){const a=S.meta.active;a.exercises=a.exercises.filter(e=>e.key!==el.dataset.k);saveActive();closeSheet();render()},
 addEx(){openAddEx()},
 finish(){openFinishSheet()},
 restAdj(el){const a=S.meta.active;if(!a||!a.rest)return;a.rest.target=Math.max(15,a.rest.target+ +el.dataset.d);a.rest.buzzed=false;updateRest();saveActive()},
 restSkip(){const a=S.meta.active;if(a){a.rest=null;saveActive();renderRestBar()}},
 applyHint(el){const card=el.closest('.ex'),ex=activeEx(card.dataset.k);ex.sets.forEach(s=>{if(!s.done)s.w=+el.dataset.w});saveActive();render()},
 celebDone(){closeSheet();go('history')},
 /* history */
 backHist(){S.ui.sid=null;S.ui.edit=false;S.ui.draft=null;render()},
 toggleDel(){S.ui.showDel=!S.ui.showDel;render()},
 restore(el){softDelete(el.dataset.id,false);toast('Workout restored');render()},
 editSession(){S.ui.draft=clone(S.workouts[S.ui.sid]);S.ui.edit=true;render()},
 cancelEdit(){S.ui.edit=false;S.ui.draft=null;render()},
 saveEdit(){
  const dr=S.ui.draft,old=S.workouts[dr.id];
  dr.exercises.forEach(ex=>{ex.sets=ex.sets.map(s=>({...s,w:+s.w||0,r:+s.r||0,done:true})).filter(s=>s.r>0)});
  dr.exercises=dr.exercises.filter(ex=>ex.sets.length);
  if(!dr.exercises.length){toast('A workout needs at least one set. Cancel and delete it instead.');return}
  dr.editedAt=new Date().toISOString();
  put('workouts',dr);afterWorkoutEdit(dr,old.exercises.map(e=>e.exId));
  S.ui.edit=false;S.ui.draft=null;toast('Changes saved. Records updated.');render();
 },
 dAddSet(el){const ex=S.ui.draft.exercises[+el.dataset.xi],l=ex.sets[ex.sets.length-1]||{w:0,r:8};ex.sets.push({w:l.w,r:l.r,done:true});render()},
 dRmSet(el){S.ui.draft.exercises[+el.dataset.xi].sets.splice(+el.dataset.si,1);render()},
 dRmEx(el){S.ui.draft.exercises.splice(+el.dataset.xi,1);render()},
 dAddEx(){openPicker({multi:true,title:'Add exercises',onDone:ids=>{ids.forEach(id=>{const i=exInfo(id);S.ui.draft.exercises.push({exId:id,name:i.name,muscle:i.muscle,equipment:i.equipment,notes:'',sets:[{w:0,r:8,done:true}]})});render()}})},
 delAsk(){$('#delbox').innerHTML=`<div class="card inline-confirm" style="margin-top:10px"><span class="muted grow">Delete this workout? It moves to Deleted workouts and can be restored.</span><button class="btn danger sm" data-a="delDo">Delete</button><button class="btn dark sm" data-a="delNo">Cancel</button></div>`},
 delNo(){$('#delbox').innerHTML=''},
 delDo(){softDelete(S.ui.sid,true);S.ui.sid=null;toast('Workout deleted. You can restore it from History.');render()},
 /* progress */
 ptab(el){S.ui.ptab=el.dataset.t;render()},
 vk(el){S.ui.vk=el.dataset.k;render()},
 mw(el){S.ui.mw=+el.dataset.n;render()},
 range(el){S.ui.range=el.dataset.k;render()},
 pbf(el){S.ui.pbf=el.dataset.k;render()},
 /* programs */
 newProgram(){openNewProgram()},
 tplProgram(el){closeSheet();const k=el.dataset.k,p=newProgram('',k==='blank'?null:k);S.ui.pid=p.id;render()},
 editProgram(el){S.ui.pid=el.dataset.id;render()},
 backProg(){S.ui.pid=null;render()},
 activate(el){setSetting({activeProgram:el.dataset.id});toast('Program is now active');render()},
 dupProgram(el){const p=clone(S.programs[el.dataset.id]);p.id=uid('p_');p.name+=' copy';p.createdAt=new Date().toISOString();p.sample=false;p.days.forEach(d=>d.id=uid('d_'));put('programs',p);render()},
 archiveProgram(el){const p=S.programs[el.dataset.id];put('programs',{...p,archived:true});if(settings().activeProgram===p.id)setSetting({activeProgram:null});toast('Program archived. Workout history is untouched.');render()},
 dow(el){const p=S.programs[S.ui.pid],di=+el.dataset.di,i=+el.dataset.i,d=p.days[di];if(d.dow===i)d.dow=null;else{p.days.forEach(x=>{if(x.dow===i)x.dow=null});d.dow=i}saveProgram(p);render()},
 pstep(el){const p=S.programs[S.ui.pid],e=p.days[+el.dataset.di].exercises[+el.dataset.ei],f=el.dataset.f,d=+el.dataset.d;
  e[f]=Math.max(1,Math.min(f==='sets'?12:40,e[f]+d));if(e.repMin>e.repMax){if(f==='repMin')e.repMax=e.repMin;else e.repMin=e.repMax}saveProgram(p);render()},
 exUp(el){const l=S.programs[S.ui.pid].days[+el.dataset.di].exercises,i=+el.dataset.ei;if(i>0){[l[i-1],l[i]]=[l[i],l[i-1]];saveProgram(S.programs[S.ui.pid]);render()}},
 exDown(el){const l=S.programs[S.ui.pid].days[+el.dataset.di].exercises,i=+el.dataset.ei;if(i<l.length-1){[l[i+1],l[i]]=[l[i],l[i+1]];saveProgram(S.programs[S.ui.pid]);render()}},
 exRm(el){const p=S.programs[S.ui.pid];p.days[+el.dataset.di].exercises.splice(+el.dataset.ei,1);saveProgram(p);render()},
 addProgEx(el){const di=+el.dataset.di;openPicker({multi:true,title:'Add to day',onDone:ids=>{const p=S.programs[S.ui.pid];ids.forEach(id=>p.days[di].exercises.push({exId:id,sets:3,repMin:8,repMax:12}));saveProgram(p);render()}})},
 rmDay(el){const p=S.programs[S.ui.pid];p.days.splice(+el.dataset.di,1);saveProgram(p);toast('Day removed from the program');render()},
 addDay(){const p=S.programs[S.ui.pid];p.days.push({id:uid('d_'),name:'Day '+(p.days.length+1),dow:null,exercises:[]});saveProgram(p);render()},
 /* account */
 setRest(el){setSetting({rest:+el.dataset.v});render()},
 setStep(el){setSetting({step:+el.dataset.v});render()},
 setTarget(el){setSetting({weeklyTarget:+el.dataset.v});render()},
 expJSON(){saveFile('onyx-backup-'+dayKey(new Date())+'.json',exportJSON())},
 expCSV(){saveFile('onyx-sets-'+dayKey(new Date())+'.csv',exportCSV())},
 addSample(){const n=seedSample();toast(`Loaded ${n} sample workouts`);render()},
 rmSample(){const n=removeSample();toast(`Removed ${n} sample workouts`);render()}
};
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-a]');if(!el)return;
  const fn=A[el.dataset.a];if(!fn)return;
  if(el.tagName==='A')e.preventDefault();
  fn(el,e);
});

/* ===== inputs ===== */
const LIVE=new Set(['lq','hq','pbq']);
const IN={
 set(el){const row=el.closest('.set'),s=activeEx(row.dataset.k).sets[+row.dataset.i];const v=num(el.value);s[el.dataset.f]=v;el.value=v==null?'':v;saveActive()},
 note(el){activeEx(el.closest('.ex').dataset.k).notes=el.value;saveActive()},
 lq(el){S.ui.lq=el.value;$('#liblist').innerHTML=libList()},
 hq(el){const p=el.selectionStart;S.ui.hq=el.value;render();refocus('hq',p)},
 pbq(el){const p=el.selectionStart;S.ui.pbq=el.value;render();const n=$('[data-in="pbq"]');if(n){n.focus();try{n.setSelectionRange(p,p)}catch(e){}}},
 vm(el){S.ui.vm=el.value;render()},
 pex(el){S.ui.pex=el.value;S.ui.cmpA=null;S.ui.cmpB=null;render()},
 cmpA(el){S.ui.cmpA=el.value;render()},cmpB(el){S.ui.cmpB=el.value;render()},
 dname(el){S.ui.draft.name=el.value.trim()||'Workout'},
 ddate(el){if(!el.value)return;const d=S.ui.draft,t=new Date(d.startedAt);d.day=el.value;d.startedAt=new Date(el.value+'T'+pad(t.getHours())+':'+pad(t.getMinutes())+':00').toISOString()},
 ddur(el){S.ui.draft.durationSec=Math.max(1,parseInt(el.value)||1)*60},
 dnotes(el){S.ui.draft.notes=el.value},
 dexnote(el){S.ui.draft.exercises[+el.dataset.xi].notes=el.value},
 dset(el){S.ui.draft.exercises[+el.dataset.xi].sets[+el.dataset.si][el.dataset.f]=num(el.value)||0},
 pname(el){const p=S.programs[S.ui.pid];p.name=el.value.trim()||'My program';saveProgram(p)},
 dname2(el){const p=S.programs[S.ui.pid];p.days[+el.dataset.di].name=el.value.trim()||'Day';saveProgram(p)}
};
['input','change'].forEach(ev=>document.addEventListener(ev,e=>{
  const el=e.target.closest&&e.target.closest('[data-in]');if(!el)return;
  const n=el.dataset.in,fn=IN[n];if(!fn)return;
  if(ev==='input'&&!LIVE.has(n)&&n!=='set'&&n!=='note')return;
  if(ev==='change'&&LIVE.has(n))return;
  fn(el);
}));

/* ===== boot ===== */
function ready(){
  S.ready=true;
  S.route=(location.hash||'#home').slice(1);if(!VIEWS[S.route])S.route='home';
  if(S.meta.active&&!S.ui.resumed){S.ui.resumed=true;if(!location.hash||location.hash==='#home')S.route='workout'}
  showShell();setSync('saved');render();
  crewLoad();boardDirty();
  if(S.invite)joinInviteNow();
}
function startApp(){Store.subscribe(()=>ready(),()=>requestRender())}
async function boot(){
  NAV.forEach(([k,l,i])=>{
    $('#nav').insertAdjacentHTML('beforeend',`<button data-a="nav" data-r="${k}" data-nv="${k}" aria-label="${l}">${ic(i)}<span>${l}</span></button>`);
    $('#railnav').insertAdjacentHTML('beforeend',`<button class="nv" data-a="nav" data-r="${k}" data-nv="${k}">${ic(i)}${l}</button>`);
  });
  renderGate('loading');
  if(!SB.ok){renderGate('setup');return}
  try{const j=new URLSearchParams(location.search).get('join');if(j&&/^[A-Za-z0-9 -]{3,16}$/.test(j))S.invite=j.replace(/[^A-Za-z0-9]/g,'').toUpperCase()}catch(e){}
  const st=await Store.init();
  if(st==='signedout'){renderAuth();return}
  if(st==='offline'){
    if(!Store.loadCache()){renderGate('offline');setTimeout(boot,5000);return}
    S.mode='cloud';S.online=false;ready();Store.offlineLoop();return;
  }
  startApp();
}
boot();
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
