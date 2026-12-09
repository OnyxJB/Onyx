/* ===== icons, shell helpers ===== */
const IC={
home:'<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
book:'<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11M9 8h6"/>',
chart:'<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
gear:'<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
check:'<path d="M5 13l4 4L19 7"/>',
trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3"/>',
flame:'<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z"/>',
chev:'<path d="M9 6l6 6-6 6"/>',back:'<path d="M15 6l-6 6 6 6"/>',
more:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
up:'<path d="M6 15l6-6 6 6"/>',down:'<path d="M6 9l6 6 6-6"/>',
copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
edit:'<path d="M4 20h4L20 8l-4-4L4 16zM14 6l4 4"/>',
download:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',upload:'<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
x:'<path d="M6 6l12 12M18 6L6 18"/>',
note:'<path d="M5 4h14v16H5zM8 9h8M8 13h8M8 17h5"/>',
play:'<path d="M7 4l13 8-13 8z"/>',
star:'<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
swap:'<path d="M7 7h13l-3-3M17 17H4l3 3"/>',
crew:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.2a3.2 3.2 0 010 5.6M18 14.3c1.8.8 3 2.7 3 5.7"/>'
};
const ic=(n,s)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${s?` style="width:${s}px;height:${s}px"`:''}>${IC[n]}</svg>`;
const mark=(cls='')=>`<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true"><use href="#onyx-mark"/></svg>`;
const go=r=>{if(location.hash==='#'+r){S.route=r;render()}else location.hash='#'+r};
function toast(msg,o={}){
  const el=document.createElement('div');el.className='toast'+(o.pb?' pb':'');
  el.innerHTML=o.html||esc(msg);$('#toasts').appendChild(el);
  setTimeout(()=>{el.classList.add('out');setTimeout(()=>el.remove(),320)},o.ms||2800);
}
function vib(p){try{navigator.vibrate&&navigator.vibrate(p)}catch(e){}}
function pbText(e){
  if(e.type==='weight')return `Heaviest lift ${kg(e.value)} kg × ${e.reps||1}`;
  if(e.type==='e1rm')return `Estimated 1RM ${kg(e.value)} kg`;
  if(e.type==='volume')return `Session volume ${fmtVol(e.value)} kg`;
  return `${e.value} reps at ${kg(e.weight)} kg`;
}
const PB_LABEL={weight:'Heaviest',e1rm:'Est. 1RM',volume:'Volume',reps:'Reps at weight'};
function pbDelta(e){
  if(e.prev==null)return '';
  const d=e.value-e.prev;
  return `+${e.type==='reps'?d:kg(d)}${e.type==='reps'?'':' kg'}`;
}
function pbToast(ex,s,hit){
  const lab=hit.includes('weight')?'Heaviest lift':hit.includes('e1rm')?'Best estimated 1RM':'Rep record';
  toast('',{pb:true,ms:4600,html:`<div class="pbmark">${ic('trophy')}</div><div><div class="h">NEW PERSONAL BEST</div><div class="d">${esc(ex.name)}: ${kg(s.w)} kg × ${s.r}. ${lab}.</div></div>`});
  vib([60,40,140]);
}
function openSheet(html,after){
  const r=$('#sheetRoot');
  r.innerHTML=`<div class="scrim" data-a="scrim"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
  document.body.style.overflow='hidden';
  const sh=$('.sheet',r);if(after)after(sh);
  return sh;
}
function closeSheet(){$('#sheetRoot').innerHTML='';document.body.style.overflow='';S.ui.sheet=null}
const num=v=>{const n=parseFloat(String(v).replace(',','.'));return isNaN(n)?null:Math.round(n*100)/100};
const exLine=e=>`${e.sets} × ${e.repMin===e.repMax?e.repMin:e.repMin+'-'+e.repMax}`;

/* ===== gate / splash ===== */
function renderGate(kind){
  document.body.dataset.view='gate';
  const v=$('#view');$('.rail').style.display='none';$('#nav').style.display='none';$('.topbar').style.display='none';
  if(kind==='loading')v.innerHTML=`<div class="gate">${mark('logo')}<div class="wordmark">ONYX</div><div class="tag">Stay Massive.</div><div class="load"><i></i></div></div>`;
  else if(kind==='setup')v.innerHTML=`<div class="gate">${mark('logo')}<div class="wordmark">ONYX</div><div class="tag">Stay Massive.</div>
    <p>One step left: ONYX needs to be connected to its database. Open config.js and paste in your Supabase project URL and public key. The setup guide has the steps.</p></div>`;
  else v.innerHTML=`<div class="gate">${mark('logo')}<div class="wordmark">ONYX</div><div class="tag">Stay Massive.</div>
    <p>You are offline and there is no saved copy on this device yet. ONYX will reconnect on its own.</p></div>`;
}
function showShell(){$('.rail').style.display='';$('#nav').style.display='';$('.topbar').style.display=''}

/* ===== home ===== */
function startFromDay(pid,did){
  const p=S.programs[pid],d=p&&p.days.find(x=>x.id===did);if(!d)return;
  startWorkout({name:d.name,programId:pid,dayId:did,exercises:d.exercises.map(e=>({exId:e.exId,sets:e.sets,repMin:e.repMin,repMax:e.repMax}))});
}
function sessionRow(w,open=true){
  if(w.type==='cardio')return cardioRow(w);
  const st=sessionStats(w),pbs=pbsForWorkout(w.id).length;
  return `<button class="li" data-a="openSession" data-id="${esc(w.id)}"><div class="grow"><div class="t ell">${esc(w.name)} ${pbs?`<span class="badge-pb" style="margin-left:6px">${ic('trophy')}${pbs} PB</span>`:''}</div>
  <div class="s">${fmtDate(w.day)} · ${fmtDur(w.durationSec)} · ${st.exs} exercises</div></div><div class="r"><div class="num" style="font-size:20px">${fmtVol(st.vol)}</div><div class="s">kg lifted</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>`;
}
function vHome(){
  const d=D(),plan=todayPlan(),strip=weekStrip(),total=d.sessions.length,streak=streakWeeks(),a=S.meta.active;
  const evs=d.events.filter(e=>!e.baseline).slice(0,4),recent=[...d.sessions].reverse().slice(0,4),sx=strengthSeries();
  const dateStr=new Date().toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long'});
  let todayCard='';
  if(a){
    todayCard=`<div class="card gold"><div class="label">In progress</div><h3 style="margin:6px 0 4px">${esc(a.name)}</h3><div class="muted" style="margin-bottom:14px">${a.exercises.length} exercises · ${a.past?'past workout for '+fmtDateShort(a.day):'started '+fmtTime(a.startedAt)}</div><button class="btn big" data-a="resume">${ic('play')}Resume workout</button></div>`;
  }else if(plan&&plan.day&&!plan.doneToday.length){
    const exs=plan.day.exercises;
    todayCard=`<div class="card gold"><div class="row sb"><div class="label">Today's workout</div><span class="chip gold">${esc(plan.program.name)}</span></div>
    <h3 style="margin:8px 0 10px;font-size:34px">${esc(plan.day.name)}</h3>
    <div class="list" style="margin-bottom:14px">${exs.slice(0,5).map(e=>{const i=exInfo(e.exId),l=lastEntry(e.exId);return `<div class="li" style="padding:9px 2px"><div class="grow"><div class="t ell">${esc(i.name)}</div>${l?`<div class="s">Last: ${kg(l.st.topW)} kg × ${l.st.topWReps}</div>`:`<div class="s">${esc(MUSCLE_LABEL[i.muscle]||'')}</div>`}</div><div class="r num" style="font-size:19px">${exLine(e)}</div></div>`}).join('')}${exs.length>5?`<div class="s muted" style="padding-top:8px">+ ${exs.length-5} more exercises</div>`:''}</div>
    <button class="btn big" data-a="startDay" data-p="${esc(plan.program.id)}" data-d="${esc(plan.day.id)}">${ic('play')}Start ${esc(plan.day.name)}</button>
    <div class="row sb" style="margin-top:12px"><button class="link" data-a="startSheet">Choose a different workout</button></div></div>`;
  }else if(plan&&plan.doneToday.length){
    const w=plan.doneToday[plan.doneToday.length-1],st=sessionStats(w);
    todayCard=`<div class="card gold"><div class="row"><div class="pbmark">${ic('check')}</div><div class="grow"><div class="label">Today's workout</div><h3 style="margin-top:4px">${esc(w.name)} complete</h3></div></div>
    <div class="muted" style="margin:10px 0 14px">${st.sets} sets · <span class="gold">${fmtVol(st.vol)} kg</span> lifted in ${fmtDur(w.durationSec)}.${plan.next?` Next up: ${esc(plan.next.day.name)} on ${DOW[plan.next.day.dow]}.`:''}</div>
    <div class="row"><button class="btn ghost grow" data-a="openSession" data-id="${esc(w.id)}">View session</button><button class="btn dark grow" data-a="startSheet">Train again</button></div></div>`;
  }else if(plan){
    todayCard=`<div class="card gold"><div class="label">Today</div><h3 style="margin:6px 0 6px;font-size:34px">Rest day</h3><div class="muted" style="margin-bottom:14px">${plan.next?`Next: ${esc(plan.next.day.name)} on ${DOW[plan.next.day.dow]}.`:'No sessions scheduled.'} Recovery is when the strength is built.</div><button class="btn big" data-a="startSheet">${ic('play')}Start a workout anyway</button></div>`;
  }else{
    todayCard=`<div class="card gold"><h3 style="margin-bottom:6px">Build your training week</h3><div class="muted" style="margin-bottom:14px">Create a split, assign days and exercises, and ONYX will queue up the right session each day. Or just start logging.</div><div class="row"><button class="btn grow" data-a="nav" data-r="programs">Create program</button><button class="btn ghost grow" data-a="startSheet">Quick workout</button></div></div>`;
  }
  const stats=`<div class="stats">
   <div class="card stat"><div class="num">${strip.count}<span style="font-size:22px;color:var(--muted)">/${strip.target}</span></div><div class="label">This week</div><div class="bar" style="margin-top:10px"><i style="width:${Math.min(100,strip.count/strip.target*100)}%"></i></div></div>
   <div class="card stat"><div class="num">${total}</div><div class="label">Workouts</div></div>
   <div class="card stat"><div class="num">${streak}</div><div class="label">Week streak</div></div></div>`;
  const weekCard=`<div class="card"><div class="row sb"><div class="label">This week</div><span class="muted" style="font-size:12px">${strip.count} of ${strip.target} sessions</span></div>
   <div class="weekdots">${strip.days.map(x=>`<div class="wd ${x.st}${x.isToday?' today':''}"><b>${x.st==='done'?ic('check'):x.st==='missed'?ic('x'):''}</b>${DOW[x.i][0]}</div>`).join('')}</div>
   ${strip.days.some(x=>x.planned)?`<div class="muted" style="font-size:12px;margin-top:10px">${strip.days.filter(x=>x.planned).map(x=>`${DOW[x.i]} ${esc(x.planned.name)}`).join(' · ')}</div>`:''}</div>`;
  const pbCard=`<div class="card"><div class="sec-h" style="margin:0 0 4px"><h2 style="font-size:22px">Recent personal bests</h2><button data-a="nav" data-r="progress" data-t="pbs">All</button></div>
   ${evs.length?`<div class="list">${evs.map(e=>`<button class="li" data-a="openEx" data-id="${esc(e.exId)}"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="t ell">${esc(exInfo(e.exId).name)}</div><div class="s">${pbText(e)} · ${fmtDateShort(e.date)}</div></div><div class="r num" style="font-size:19px">${pbDelta(e)}</div></button>`).join('')}</div>`
   :`<div class="empty" style="padding:16px 8px"><div>Beat a previous session and your personal bests will appear here in gold.</div></div>`}</div>`;
  const last=sx[sx.length-1],delta=last?last.y-100:0;
  const strCard=`<div class="card"><div class="row sb" style="align-items:flex-start"><div><div class="label">Strength progression</div><div class="row" style="gap:8px;margin-top:6px;align-items:baseline"><span class="num" style="font-size:40px;line-height:1">${last?fmtNum(last.y,1):'-'}</span>${last?`<span class="delta ${delta>=0?'up':'down'}" style="font-size:14px">${delta>=0?'+':''}${fmtNum(delta,1)}%</span>`:''}</div></div><button class="link" data-a="nav" data-r="progress">Details</button></div>
   <div class="muted" style="font-size:12px;margin:4px 0 6px">Index of your best estimated 1RM across your main lifts. 100 is where you started.</div>
   ${chartBox('home-str',lineSpec(sx,v=>fmtNum(v,1),'Strength index',null,{empty:'Train the same lifts twice or more and your strength index appears here.'}),170)}</div>`;
  const histCard=`<div class="card"><div class="sec-h" style="margin:0 0 4px"><h2 style="font-size:22px">Recent workouts</h2><button data-a="nav" data-r="history">History</button></div>
   ${recent.length?`<div class="list">${recent.map(w=>sessionRow(w)).join('')}</div>`:`<div class="empty" style="padding:16px 8px">Your finished sessions will be listed here.</div>`}</div>`;
  const quick=a?'':`<button class="btn big" data-a="startSheet" style="margin-top:2px">${ic('play')}Start workout</button>`;
  return `<div class="wrap"><div class="hero tall"><div class="date">${esc(dateStr)}${profile().name?' · '+esc(profile().name):''}</div><h1>${plan&&plan.day&&!a&&!plan.doneToday.length?esc(plan.day.name):a?'Workout in progress':plan&&plan.doneToday.length?'Well trained':'Ready to train'}</h1></div>
  <div class="grid2"><div>${todayCard}${a?'':`<div class="row" style="gap:10px"><button class="btn dark grow" style="padding:0 8px;gap:6px;white-space:nowrap" data-a="pastSheet">${ic('plus')}Past workout</button><button class="btn dark grow" style="padding:0 8px;gap:6px;white-space:nowrap" data-a="cardioSheet">${ic('plus')}Cardio</button></div>`}${weekCard}${strCard}</div><div>${stats}${crewCard()}${pbCard}${histCard}</div></div></div>`;
}

/* ===== start sheet ===== */
function openStartSheet(){
  const p=activeProgram(),plan=todayPlan(),rec=[...D().sessions].reverse().filter(w=>w.type!=='cardio').slice(0,3);
  let h=`<h2>Start a workout</h2><div class="list">`;
  if(p){
    const days=[...p.days].sort((x,y)=>(plan&&plan.day&&x.id===plan.day.id?-1:0)-(plan&&plan.day&&y.id===plan.day.id?-1:0));
    days.forEach(d=>{h+=`<button class="li" data-a="startDay" data-p="${esc(p.id)}" data-d="${esc(d.id)}"><div class="grow"><div class="t">${esc(d.name)} ${plan&&plan.day&&plan.day.id===d.id?'<span class="chip gold" style="margin-left:6px">Today</span>':''}</div><div class="s">${esc(p.name)} · ${d.exercises.length} exercises${d.dow!=null?' · '+DOW[d.dow]:''}</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>`});
  }
  h+=`<button class="li" data-a="startEmpty"><div class="grow"><div class="t">Empty workout</div><div class="s">Pick exercises as you go</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>
   <button class="li" data-a="pastSheet"><div class="grow"><div class="t">Log a past workout</div><div class="s">Already trained? Fill it in now, no timer</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>
   <button class="li" data-a="cardioSheet"><div class="grow"><div class="t">Log cardio</div><div class="s">Bike, row, treadmill, stairs and more</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button></div>`;
  if(rec.length){h+=`<div class="label" style="margin:16px 0 4px">Repeat a recent workout</div><div class="list">`+rec.map(w=>`<button class="li" data-a="dupSession" data-id="${esc(w.id)}"><div class="grow"><div class="t">${esc(w.name)}</div><div class="s">${fmtDate(w.day)} · ${w.exercises.length} exercises</div></div>${ic('copy').replace('<svg','<svg class="chev"')}</button>`).join('')+`</div>`}
  openSheet(h);
}

/* ===== exercise picker ===== */
function openPicker(o){
  const sel=new Set();let q='',m='all';
  const sh=openSheet(`<h2>${esc(o.title||'Choose exercises')}</h2>
   <div class="search"><span aria-hidden="true">${ic('search')}</span><input class="field" id="pkq" placeholder="Search exercises" autocomplete="off" aria-label="Search exercises"></div>
   <div class="chips" style="margin-top:10px" id="pkm"><button class="pill" aria-pressed="true" data-m="all">All</button>${MUSCLES.map(x=>`<button class="pill" aria-pressed="false" data-m="${x}">${MUSCLE_LABEL[x]}</button>`).join('')}</div>
   <div id="pklist"></div>
   <div class="foot row"><button class="btn dark" id="pkcustom">${ic('plus')}Custom</button><button class="btn grow" id="pkdone" disabled>Add</button></div>`);
  const list=$('#pklist',sh),done=$('#pkdone',sh);
  const draw=()=>{
    const all=Object.values(allExercises()).filter(e=>(m==='all'||e.muscle===m)&&(!q||(e.name+' '+e.equipment+' '+e.muscle).toLowerCase().includes(q)));
    all.sort((a,b)=>{const la=lastEntry(a.id),lb=lastEntry(b.id);return (lb?lb.ts:'').localeCompare(la?la.ts:'')||a.name.localeCompare(b.name)});
    list.innerHTML=all.length?all.map(e=>{const l=lastEntry(e.id);return `<button class="pick" data-id="${esc(e.id)}" aria-pressed="${sel.has(e.id)}"><span class="ck">${ic('check')}</span><span class="grow"><div class="t ell">${esc(e.name)}</div><div class="s">${esc(MUSCLE_LABEL[e.muscle]||e.muscle)} · ${esc(e.equipment)}</div></span>${l?`<span class="s muted tab">${kg(l.st.topW)} kg × ${l.st.topWReps}</span>`:''}</button>`}).join(''):`<div class="empty">No exercises match. Create a custom one.</div>`;
    done.disabled=!sel.size;done.textContent=sel.size?`Add ${sel.size} exercise${sel.size>1?'s':''}`:'Select exercises';
  };
  draw();
  $('#pkq',sh).oninput=e=>{q=e.target.value.trim().toLowerCase();draw()};
  $('#pkm',sh).onclick=e=>{const b=e.target.closest('[data-m]');if(!b)return;m=b.dataset.m;$$('#pkm .pill',sh).forEach(x=>x.setAttribute('aria-pressed',x===b));draw()};
  list.onclick=e=>{const b=e.target.closest('.pick');if(!b)return;const id=b.dataset.id;if(!o.multi){closeSheet();o.onDone([id]);return}sel.has(id)?sel.delete(id):sel.add(id);b.setAttribute('aria-pressed',sel.has(id));done.disabled=!sel.size;done.textContent=sel.size?`Add ${sel.size} exercise${sel.size>1?'s':''}`:'Select exercises'};
  done.onclick=()=>{const ids=[...sel];closeSheet();o.onDone(ids)};
  $('#pkcustom',sh).onclick=()=>openCustomSheet(q,ex=>{o.onDone([ex.id])});
  $('#pkq',sh).focus&&0;
}
function openCustomSheet(name,cb,edit){
  const e=edit||{name:name||'',muscle:'chest',equipment:'Barbell',instructions:''};
  const sh=openSheet(`<h2>${edit?'Edit exercise':'Custom exercise'}</h2><div class="stack">
   <label class="stack" style="gap:6px"><span class="label">Name</span><input class="field" id="cxn" value="${esc(e.name)}" placeholder="e.g. Landmine Press" autocomplete="off"></label>
   <label class="stack" style="gap:6px"><span class="label">Muscle group</span><select class="field" id="cxm">${MUSCLES.map(m=>`<option value="${m}"${m===e.muscle?' selected':''}>${MUSCLE_LABEL[m]}</option>`).join('')}</select></label>
   <label class="stack" style="gap:6px"><span class="label">Equipment</span><select class="field" id="cxe">${EQUIPMENT.map(m=>`<option${m===e.equipment?' selected':''}>${m}</option>`).join('')}</select></label>
   <label class="stack" style="gap:6px"><span class="label">Instructions (optional)</span><textarea class="field" id="cxi" placeholder="Set-up and key cues">${esc(e.instructions)}</textarea></label>
   <button class="btn big" id="cxs">${edit?'Save changes':'Create exercise'}</button></div>`);
  $('#cxs',sh).onclick=()=>{
    const n=$('#cxn',sh).value.trim();if(!n){toast('Give the exercise a name');return}
    const data={name:n,muscle:$('#cxm',sh).value,equipment:$('#cxe',sh).value,instructions:$('#cxi',sh).value};
    if(edit){put('exercises',{...S.exercises[edit.id],...data});closeSheet();toast('Exercise updated');cb&&cb(S.exercises[edit.id])}
    else{const ex=createExercise(data);closeSheet();toast('Exercise created');cb&&cb(ex)}
  };
}

/* ===== exercise detail sheet ===== */
function openExerciseSheet(id){
  const info=exInfo(id),h=D().byEx[id]||[],cur=D().pb[id]&&D().pb[id].cur,a=S.meta.active;
  const tile=(l,v,sub)=>`<div class="card" style="padding:12px;background:#0f0f0f"><div class="label" style="font-size:10px">${l}</div><div class="num" style="font-size:28px;margin-top:4px;line-height:1">${v}</div><div class="s muted" style="font-size:11.5px;margin-top:3px">${sub||'&nbsp;'}</div></div>`;
  const bestReps=cur&&Object.entries(cur.reps).sort((x,y)=>y[1].value-x[1].value||(+y[0])-(+x[0]))[0];
  openSheet(`<div class="row sb" style="align-items:flex-start"><div><h2 style="margin-bottom:6px">${esc(info.name)}</h2><div class="row wrap" style="gap:6px"><span class="chip gold">${esc(MUSCLE_LABEL[info.muscle])}</span><span class="chip">${esc(info.equipment)}</span>${info.custom||info.id.startsWith('c_')?'<span class="chip">Custom</span>':''}</div></div></div>
   ${info.instructions?`<p class="muted" style="margin:14px 0">${esc(info.instructions)}</p>`:'<div style="height:10px"></div>'}
   <div class="label" style="margin-bottom:8px">Personal bests</div>
   ${cur&&cur.weight?`<div class="stats" style="grid-template-columns:repeat(2,1fr)">${tile('Heaviest',kg(cur.weight.value)+'<small style="font-size:14px;color:var(--muted)"> kg</small>',`× ${cur.weight.reps} · ${fmtDateShort(cur.weight.date)}`)}${tile('Best est. 1RM',cur.e1rm?kg(cur.e1rm.value)+'<small style="font-size:14px;color:var(--muted)"> kg</small>':'-',cur.e1rm?fmtDateShort(cur.e1rm.date):'')}${tile('Best session volume',cur.volume?fmtVol(cur.volume.value)+'<small style="font-size:14px;color:var(--muted)"> kg</small>':'-',cur.volume?fmtDateShort(cur.volume.date):'')}${tile('Most reps',bestReps?bestReps[1].value:'-',bestReps?`at ${kg(+bestReps[0])} kg · ${fmtDateShort(bestReps[1].date)}`:'')}</div>`
   :h.length?`<div class="stats" style="grid-template-columns:repeat(2,1fr)">${tile('Most reps',cur&&Object.values(cur.reps)[0]?Math.max(...Object.values(cur.reps).map(r=>r.value)):'-','')}${tile('Sessions',h.length,'')}</div>`:`<div class="muted">No records yet. Log this exercise to start tracking.</div>`}
   <div class="label" style="margin:18px 0 4px">Your history${h.length?` · ${h.length} session${h.length>1?'s':''}`:''}</div>
   ${h.length?`<div class="list">${[...h].reverse().slice(0,8).map(en=>`<button class="li" data-a="openSession" data-id="${esc(en.wid)}"><div class="grow"><div class="t">${fmtDate(en.day)}</div><div class="s tab">${en.sets.map(s=>kg(s.w)+'×'+s.r).join('  ')}</div></div></button>`).join('')}</div>`:'<div class="muted" style="padding:8px 0">Nothing logged yet.</div>'}
   <div class="stack" style="margin-top:16px">${h.length?`<button class="btn ghost" data-a="exProgress" data-id="${esc(id)}">${ic('chart')}View full progress</button>`:''}
   ${a?`<button class="btn" data-a="addToActive" data-id="${esc(id)}">${ic('plus')}Add to current workout</button>`:''}
   ${info.id.startsWith('c_')?`<div class="row"><button class="btn dark grow" data-a="editCustom" data-id="${esc(id)}">${ic('edit')}Edit</button><button class="btn danger grow" data-a="archiveCustom" data-id="${esc(id)}">Hide</button></div>`:''}</div>`);
}

/* ===== workout view ===== */
function elapsed(a){return Math.max(0,(Date.now()-new Date(a.startedAt).getTime())/1000)}
function stp(f,val,ph,k,i){
  return `<div class="stp"><button data-a="step" data-f="${f}" data-d="-1" aria-label="Decrease ${ph}">−</button><input inputmode="decimal" autocomplete="off" data-in="set" data-f="${f}" value="${val==null?'':val}" placeholder="${ph}" aria-label="${ph} for set ${i+1}"><button data-a="step" data-f="${f}" data-d="1" aria-label="Increase ${ph}">+</button></div>`;
}
function exCard(ex,xi,n){
  const last=lastFor(ex.exId),cur=D().pb[ex.exId]&&D().pb[ex.exId].cur,info=exInfo(ex.exId,ex),step=settings().step;
  let lastHtml,hint='';
  if(last){
    const t=ex.target;
    if(t&&last.sets.length&&last.sets.every(s=>s.r>=t.repMax)&&last.st.topW>0){const nw=r1(last.st.topW+step);hint=`<span class="hint">Hit ${t.repMax} reps on every set. Try <b>${kg(nw)} kg</b> today. <button class="link" data-a="applyHint" data-w="${nw}" style="text-decoration:underline">Apply</button></span>`}
    lastHtml=`<div class="last"><span class="label" style="font-size:10px">Last time · ${fmtDate(last.day)}</span><div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px 12px">${last.sets.map(s=>`<b>${kg(s.w)}×${s.r}</b>`).join('')}</div>${cur&&cur.e1rm?`<div style="margin-top:4px">Best est. 1RM <b>${kg(cur.e1rm.value)} kg</b></div>`:''}${last.ex.notes?`<div style="margin-top:4px;font-style:italic">“${esc(last.ex.notes)}”</div>`:''}${hint}</div>`;
  }else lastHtml=`<div class="last">First time logging this exercise. Today's numbers become your baseline.</div>`;
  const rows=ex.sets.map((s,i)=>{
    const prev=last?last.sets[i]:null;
    const meta=(s.pb&&s.pb.length)||s.restSec?`<div class="meta">${s.restSec?`<span>Rested ${fmtClock(s.restSec)}</span>`:''}${s.pb&&s.pb.length?`<span class="badge-pb">${ic('trophy')}PB</span>`:''}</div>`:'';
    return `<div class="set${s.done?' done':''}" data-k="${ex.key}" data-i="${i}"><div class="sn"><b>${i+1}</b><small>${prev?kg(prev.w)+'×'+prev.r:'&nbsp;'}</small></div>${stp('w',s.w,'kg',ex.key,i)}${stp('r',s.r,'reps',ex.key,i)}<button class="tick" data-a="tick" aria-pressed="${!!s.done}" aria-label="Mark set ${i+1} complete">${ic('check')}</button>${meta}</div>`;
  }).join('');
  return `<div class="card ex" data-k="${ex.key}"><div class="ex-h"><div class="grow"><h3>${esc(ex.name)}</h3><div class="meta muted">${esc(MUSCLE_LABEL[info.muscle]||'')} · ${esc(ex.equipment||info.equipment||'')}${ex.target?` · target ${exLine(ex.target)}`:''}</div></div><button class="iconbtn" data-a="exMenu" aria-label="Exercise options" style="margin:-6px -8px 0 0">${ic('more')}</button></div>
  ${lastHtml}<div class="sethead"><span>Set</span><span>kg</span><span>Reps</span><span></span></div>${rows}
  <div class="ex-actions"><button class="btn dark sm" data-a="addSet">${ic('plus')}Add set</button><button class="btn dark sm" data-a="noteToggle">${ic('note')}${ex.notes?'Note':'Add note'}</button></div>
  <div class="note"${ex.notes||S.ui.noteOpen===ex.key?'':' hidden'}><textarea class="field" data-in="note" placeholder="How did it feel? Cues, pain, equipment settings…" aria-label="Notes for ${esc(ex.name)}">${esc(ex.notes||'')}</textarea></div></div>`;
}
function vWorkout(){
  const a=S.meta.active;
  if(!a)return `<div class="wrap"><div class="empty card" style="margin-top:80px"><h3>No workout in progress</h3><div>Start from today's plan, repeat a previous session or build one as you go.</div><button class="btn" data-a="startSheet">${ic('play')}Start workout</button></div></div>`;
  let done=0,total=0;a.exercises.forEach(e=>e.sets.forEach(s=>{total++;if(s.done)done++}));
  return `<div class="wrap"><div class="wk-head"><div class="row"><button class="iconbtn" data-a="nav" data-r="home" aria-label="Back to dashboard">${ic('back')}</button><div class="grow"><div class="ell" style="font-family:var(--f-head);font-size:24px;font-weight:700;line-height:1.1">${esc(a.name)}</div><div class="muted" style="font-size:12px">${a.past?'Past workout · '+fmtDateShort(a.day)+' · ':''}${done} of ${total} sets done</div></div>${a.past?`<div class="clock" style="font-size:20px">${fmtDateShort(a.day)}</div>`:`<div class="clock" id="clock">${fmtClock(elapsed(a))}</div>`}</div>
   <div class="bar" style="margin-top:10px"><i style="width:${total?done/total*100:0}%"></i></div></div>
   <div class="stack" style="margin-top:6px">${a.past?`<div class="banner">Logging a past workout for ${esc(fmtDate(a.day))}. Enter the weights and reps, then tick each set you did. There is no timer.</div>`:''}${a.exercises.map((e,i)=>exCard(e,i,a.exercises.length)).join('')}
   <button class="btn ghost big" data-a="addEx">${ic('plus')}Add exercise</button>
   <button class="btn big" data-a="finish" style="margin-top:4px">${ic('check')}Finish workout</button></div></div>`;
}
function renderRestBar(){
  const el=$('#restbar'),a=S.meta.active;
  if(!el)return;
  document.body.classList.toggle('resting',!!(a&&a.rest&&S.route==='workout'));
  if(!a||!a.rest||S.route!=='workout'){el.hidden=true;el.innerHTML='';return}
  const left=a.rest.target-(Date.now()-a.rest.t)/1000;
  el.hidden=false;
  if(!el.firstChild)el.innerHTML=`<div class="in"><div class="t" id="rt"></div><div><div class="label" id="rl" style="margin-bottom:6px"></div><div class="bar"><i id="rb" style="width:0"></i></div></div><div class="row" style="gap:6px"><button class="btn dark sm" data-a="restAdj" data-d="-15" aria-label="Minus 15 seconds">−15</button><button class="btn dark sm" data-a="restAdj" data-d="15" aria-label="Plus 15 seconds">+15</button><button class="btn ghost sm" data-a="restSkip">Skip</button></div></div>`;
  updateRest();
}
function updateRest(){
  const a=S.meta.active;if(!a||!a.rest||$('#restbar').hidden)return;
  const used=(Date.now()-a.rest.t)/1000,left=a.rest.target-used,t=$('#rt'),l=$('#rl'),b=$('#rb');
  if(!t)return;
  if(left>0){t.textContent=fmtClock(left);t.classList.remove('over');l.textContent='Target '+fmtClock(a.rest.target);b.style.width=Math.min(100,used/a.rest.target*100)+'%'}
  else{t.textContent='+'+fmtClock(-left);t.classList.add('over');l.textContent='Rest complete. Ready when you are.';b.style.width='100%';
    if(!a.rest.buzzed){a.rest.buzzed=true;vib([120,60,120])}}
}
function renderMini(){
  const el=$('#mini'),a=S.meta.active;
  if(!a||S.route==='workout'||!S.ready){el.hidden=true;el.innerHTML='';return}
  el.hidden=false;
  el.innerHTML=`<button class="minibar" data-a="resume" aria-label="Resume workout"><span class="pulse-dot"></span><span class="grow"><div style="font-weight:800" class="ell">${esc(a.name)}</div><div class="muted" style="font-size:12px">${a.past?'Past workout, not saved yet':'Workout in progress'}</div></span>${a.past?'':`<span class="num mini-t">${fmtClock(elapsed(a))}</span>`}<span class="gold">${ic('chev')}</span></button>`;
}
setInterval(()=>{const a=S.meta.active;if(!a)return;const c=$('#clock');if(c)c.textContent=fmtClock(elapsed(a));const m=$('.mini-t');if(m)m.textContent=fmtClock(elapsed(a));updateRest()},1000);

function openFinishSheet(){
  const a=S.meta.active;if(!a)return;
  let sets=0,vol=0,open=0,lastTs=0;
  a.exercises.forEach(ex=>ex.sets.forEach(s=>{if(s.done&&(+s.r||0)>0){sets++;vol+=(+s.w||0)*(+s.r);if(s.ts)lastTs=Math.max(lastTs,new Date(s.ts).getTime())}else open++}));
  const st=new Date(a.startedAt).getTime();
  let dur=a.past?3600:Math.round(Math.min(elapsed(a),lastTs?(lastTs-st)/1000+120:elapsed(a)));
  const exN=a.exercises.filter(e=>e.sets.some(s=>s.done)).length;
  const sh=openSheet(`<h2>Finish workout</h2>
   <div class="stats" style="margin-bottom:14px"><div class="card stat"><div class="num">${exN}</div><div class="label">Exercises</div></div><div class="card stat"><div class="num">${sets}</div><div class="label">Sets</div></div><div class="card stat"><div class="num" style="font-size:30px">${fmtVol(vol)}</div><div class="label">Kg lifted</div></div></div>
   ${open?`<div class="banner" style="margin-bottom:12px">${open} set${open>1?'s are':' is'} not ticked off and will be left out of the saved session.</div>`:''}
   <div class="row" style="gap:10px;align-items:flex-end"><label class="grow stack" style="gap:6px"><span class="label">Date</span><input class="field" type="date" id="fdate" value="${esc(a.day)}"></label><label class="grow stack" style="gap:6px"><span class="label">Duration (min)</span><input class="field" inputmode="numeric" id="fdur" value="${Math.max(1,Math.round(dur/60))}"></label></div>
   <label class="stack" style="gap:6px;margin-top:12px"><span class="label">Session notes</span><textarea class="field" id="fnote" placeholder="Energy, sleep, anything worth remembering"></textarea></label>
   <div class="stack" style="margin-top:16px"><button class="btn big" id="fsave"${sets?'':' disabled'}>${ic('check')}Save workout</button><button class="btn dark" data-a="closeSheet">Keep training</button>
   <div id="fdisc"><button class="btn danger" style="width:100%" id="fdisc1">Discard workout</button></div></div>`);
  $('#fdisc1',sh).onclick=()=>{$('#fdisc',sh).innerHTML=`<div class="inline-confirm"><span class="muted grow">Delete this unsaved workout?</span><button class="btn danger sm" id="fdisc2">Discard</button><button class="btn dark sm" id="fdisc3">Cancel</button></div>`;
    $('#fdisc2',sh).onclick=()=>{discardActive();closeSheet();toast('Workout discarded');go('home')};$('#fdisc3',sh).onclick=()=>{$('#fdisc',sh).innerHTML='<button class="btn danger" style="width:100%" id="fdisc1">Discard workout</button>';};};
  $('#fsave',sh).onclick=()=>{
    const day=$('#fdate',sh).value||a.day,mins=Math.max(1,parseInt($('#fdur',sh).value)||1);
    const startedAt=day===a.day?a.startedAt:new Date(day+'T'+pad(new Date(a.startedAt).getHours())+':'+pad(new Date(a.startedAt).getMinutes())+':00').toISOString();
    const res=finishWorkout({day,durationSec:mins*60,notes:$('#fnote',sh).value.trim(),startedAt});
    if(!res){toast('Tick at least one set before saving');return}
    closeSheet();S.ui.sid=res.w.id;S.ui.edit=false;
    if(res.evs.length)openCelebrate(res);else{toast('Workout saved. Nice work.');go('history')}
  };
}
function openCelebrate(res){
  const evs=res.evs,byEx={};evs.forEach(e=>(byEx[e.exId]=byEx[e.exId]||[]).push(e));
  vib([80,50,80,50,200]);
  openSheet(`<div class="celebrate"><div class="pbmark" style="margin:0 auto 12px;width:64px;height:64px">${ic('trophy',34)}</div><div class="big">${evs.length} NEW PERSONAL BEST${evs.length>1?'S':''}</div><div class="muted" style="margin-top:8px">${esc(res.w.name)} is saved. Your records are updated.</div></div>
   <div class="list" style="margin:16px 0">${Object.entries(byEx).map(([id,list])=>`<div class="li" style="align-items:flex-start"><div class="pbmark">${ic('star')}</div><div class="grow"><div class="t">${esc(exInfo(id).name)}</div>${list.map(e=>`<div class="s"><span class="gold">${PB_LABEL[e.type]}</span> · ${pbText(e)} ${e.prev!=null?`<span class="delta up">${pbDelta(e)}</span>`:''}</div>`).join('')}</div></div>`).join('')}</div>
   <button class="btn big" data-a="celebDone">View workout</button>`);
}
