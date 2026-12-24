/* ===== library ===== */
function libList(){
  const q=(S.ui.lq||'').trim().toLowerCase(),m=S.ui.lm||'all';
  const all=Object.values(allExercises()).filter(e=>(m==='all'||e.muscle===m)&&(!q||(e.name+' '+e.equipment+' '+MUSCLE_LABEL[e.muscle]).toLowerCase().includes(q)));
  if(!all.length)return `<div class="empty"><h3>No match</h3><div>Try another search, or create it as a custom exercise.</div><button class="btn" data-a="newCustom">${ic('plus')}Create exercise</button></div>`;
  const row=e=>{const l=lastEntry(e.id),c=D().pb[e.id]&&D().pb[e.id].cur;return `<button class="li" data-a="openEx" data-id="${esc(e.id)}"><div class="grow"><div class="t ell">${esc(e.name)}</div><div class="s">${esc(MUSCLE_LABEL[e.muscle])} · ${esc(e.equipment)}${e.custom?' · Custom':''}</div></div>${l?`<div class="r"><div class="num" style="font-size:19px">${c&&c.e1rm?kg(c.e1rm.value):kg(l.st.topW)}</div><div class="s">${c&&c.e1rm?'est. 1RM':'last top'}</div></div>`:''}${ic('chev').replace('<svg','<svg class="chev"')}</button>`};
  if(m!=='all'||q)return all.sort((a,b)=>a.name.localeCompare(b.name)).map(row).join('');
  return MUSCLES.map(mu=>{const g=all.filter(e=>e.muscle===mu).sort((a,b)=>a.name.localeCompare(b.name));return g.length?`<div class="label" style="padding:16px 0 2px;color:var(--champ)">${MUSCLE_LABEL[mu]} · ${g.length}</div>${g.map(row).join('')}`:''}).join('');
}
function vLibrary(){
  const n=Object.keys(allExercises()).length,m=S.ui.lm||'all';
  return `<div class="wrap"><div class="sec-h"><h2>Exercises</h2><button data-a="newCustom">${ic('plus',16)} Custom exercise</button></div>
  <div class="stack"><div class="search"><span aria-hidden="true">${ic('search')}</span><input class="field" id="lq" data-in="lq" placeholder="Search ${n} exercises" value="${esc(S.ui.lq||'')}" autocomplete="off" aria-label="Search exercises"></div>
  <div class="chips" id="lm"><button class="pill" data-a="lmuscle" data-m="all" aria-pressed="${m==='all'}">All</button>${MUSCLES.map(x=>`<button class="pill" data-a="lmuscle" data-m="${x}" aria-pressed="${m===x}">${MUSCLE_LABEL[x]}</button>`).join('')}</div>
  <div class="card" style="padding:2px 14px 8px" id="liblist">${libList()}</div></div></div>`;
}

/* ===== progress ===== */
function hbars(rows,max,fmtv){
  return rows.map(r=>`<div class="hbar"><span class="nm">${esc(r.name)}</span><div class="bar"><i style="width:${max?Math.max(r.v>0?3:0,r.v/max*100):0}%"></i></div><span class="v">${fmtv(r)}</span></div>`).join('');
}
function chartCard(id,title,pts,fmt,sub,zero){
  const first=pts[0],last=pts[pts.length-1],d=last&&first&&pts.length>1?last.y-first.y:null;
  return `<div class="card"><div class="row sb" style="align-items:flex-start"><div><div class="label">${esc(title)}</div><div class="num" style="font-size:36px;line-height:1;margin-top:6px">${last?fmt(last.y):'-'}</div></div>${d!=null?`<div style="text-align:right"><div class="delta ${d>0?'up':d<0?'down':'eq'}" style="font-size:14px">${d>0?'+':''}${fmt(d).replace(/^-/,'−')}</div><div class="s muted" style="font-size:11.5px">since ${fmtDateShort(dayKey(first.t))}</div></div>`:''}</div>
  <div style="margin-top:8px">${chartBox(id,lineSpec(pts,fmt,title,null,{zero}),170)}</div>${sub?`<div class="muted" style="font-size:12px;margin-top:6px">${sub}</div>`:''}</div>`;
}
function vProgress(){
  const tab=S.ui.ptab||'overview';
  const seg=`<div class="seg" role="tablist">${[['overview','Overview'],['exercise','Exercise'],['pbs','Records']].map(([k,l])=>`<button role="tab" data-a="ptab" data-t="${k}" aria-pressed="${tab===k}">${l}</button>`).join('')}</div>`;
  let body='';
  if(!D().sessions.length)body=`<div class="card empty"><h3>Your progress starts with session one</h3><div>Finish a workout and your charts, volume and personal bests appear here. Every session is kept permanently.</div><button class="btn" data-a="startSheet">${ic('play')}Start workout</button></div>`;
  else body=tab==='overview'?pOverview():tab==='exercise'?pExercise():pRecords();
  return `<div class="wrap"><div class="sec-h"><h2>Progress</h2></div><div class="stack">${seg}${body}</div></div>`;
}
function pOverview(){
  const sx=strengthSeries(),vk=S.ui.vk||'week',vm=S.ui.vm||'all',mw=S.ui.mw||28;
  const buckets=volumeBuckets(vk,vm);
  const spw=volumeBuckets('week','all');
  const cnt={};D().sessions.forEach(w=>{const k=weekKey(w.day);cnt[k]=(cnt[k]||0)+1});
  const sessBars=spw.map(b=>({label:b.label,v:cnt[b.key]||0,full:'Week of '+b.label}));
  const freq=muscleFreq(mw),mx=Math.max(1,...freq.map(f=>f.sets));
  const last=sx[sx.length-1];
  const tot=buckets.reduce((a,b)=>a+b.v,0);
  return `<div class="grid2"><div>
  <div class="card gold"><div class="label">Overall strength</div><div class="row" style="gap:10px;align-items:baseline;margin-top:6px"><span class="num" style="font-size:44px;line-height:1">${last?fmtNum(last.y,1):'-'}</span>${last?`<span class="delta ${last.y>=100?'up':'down'}" style="font-size:15px">${last.y>=100?'+':''}${fmtNum(last.y-100,1)}%</span>`:''}</div>
   <div class="muted" style="font-size:12px;margin:4px 0 8px">Average of your best estimated 1RM on your most trained lifts, relative to where you started (100).</div>${chartBox('p-str',lineSpec(sx,v=>fmtNum(v,1),'Strength index',null,{empty:'Train the same lifts twice or more to build your strength index.'}),200)}</div>
  <div class="card"><div class="row sb wrap"><div><div class="label">Training volume</div><div class="num" style="font-size:30px;margin-top:4px;line-height:1">${fmtVol(tot)} <small style="font-size:14px;color:var(--muted)">kg</small></div></div>
   <div class="seg" style="min-width:150px"><button data-a="vk" data-k="week" aria-pressed="${vk==='week'}">Weekly</button><button data-a="vk" data-k="month" aria-pressed="${vk==='month'}">Monthly</button></div></div>
   <select class="field" data-in="vm" style="margin:12px 0 6px" aria-label="Muscle group filter"><option value="all">All muscle groups</option>${MUSCLES.map(m=>`<option value="${m}"${vm===m?' selected':''}>${MUSCLE_LABEL[m]}</option>`).join('')}</select>
   ${chartBox('p-vol',barSpec(buckets.map(b=>({...b,full:vk==='week'?'Week of '+b.label:fmtMonth(b.key)})),v=>fmtVol(v)+' kg','Training volume'),200)}
   <div class="muted" style="font-size:12px">Sets × reps × kg, last 12 ${vk==='week'?'weeks':'months'}.</div></div></div><div>
  <div class="card"><div class="row sb wrap"><div class="label">Muscle group frequency</div><div class="seg" style="min-width:170px"><button data-a="mw" data-n="7" aria-pressed="${mw===7}">7d</button><button data-a="mw" data-n="28" aria-pressed="${mw===28}">28d</button><button data-a="mw" data-n="90" aria-pressed="${mw===90}">90d</button></div></div>
   <div style="margin-top:8px">${hbars(freq.map(f=>({name:MUSCLE_LABEL[f.m],v:f.sets,days:f.days,sets:f.sets})),mx,r=>`${r.days}d`)}</div><div class="muted" style="font-size:12px;margin-top:6px">Bars show working sets. The number is days trained in the last ${mw} days.</div></div>
  <div class="card"><div class="label">Sessions per week</div><div style="margin-top:8px">${chartBox('p-sess',barSpec(sessBars,v=>v+' session'+(v===1?'':'s'),'Sessions per week'),150)}</div></div></div></div>`;
}
function pExercise(){
  const d=D(),ids=Object.keys(d.byEx);
  const recent=[...ids].sort((a,b)=>d.byEx[b][d.byEx[b].length-1].ts.localeCompare(d.byEx[a][d.byEx[a].length-1].ts));
  const id=S.ui.pex&&d.byEx[S.ui.pex]?S.ui.pex:recent[0];S.ui.pex=id;
  const info=exInfo(id,d.byEx[id][0].ex),all=d.byEx[id],range=S.ui.range||'all';
  const since=range==='all'?'0000':addDays(dayKey(new Date()),range==='3m'?-92:range==='6m'?-183:-365);
  const h=all.filter(e=>e.day>=since);
  const evs=d.events.filter(e=>e.exId===id&&!e.baseline);
  const pbw={};['weight','e1rm','volume','reps'].forEach(t=>pbw[t]=new Set(evs.filter(e=>e.type===t).map(e=>e.wid)));
  const mk=(f,t)=>h.map(e=>({t:new Date(e.ts).getTime(),y:f(e),label:fmtDateYear(e.day),sub:e.st.n+' sets',pb:pbw[t].has(e.wid)}));
  const groups=MUSCLES.map(m=>{const g=ids.filter(i=>exInfo(i,d.byEx[i][0].ex).muscle===m).sort((a,b)=>exInfo(a).name.localeCompare(exInfo(b).name));return g.length?`<optgroup label="${MUSCLE_LABEL[m]}">${g.map(i=>`<option value="${esc(i)}"${i===id?' selected':''}>${esc(exInfo(i,d.byEx[i][0].ex).name)}</option>`).join('')}</optgroup>`:''}).join('');
  const wPts=mk(e=>e.st.topW,'weight'),rPts=mk(e=>e.st.maxReps,'reps'),ePts=mk(e=>e.st.e1,'e1rm').filter(p=>p.y>0),vPts=mk(e=>Math.round(e.st.vol),'volume');
  // compare
  const A=all.find(e=>e.wid===S.ui.cmpA)||all[all.length-1],B=all.find(e=>e.wid===S.ui.cmpB)||all[all.length-2]||null;
  const opt=cur=>[...all].reverse().map(e=>`<option value="${esc(e.wid)}"${cur&&cur.wid===e.wid?' selected':''}>${fmtDateYear(e.day)} · ${kg(e.st.topW)} kg × ${e.st.topWReps}</option>`).join('');
  const dl=(a,b,f)=>{const x=f(a)-f(b);return `<span class="delta ${x>0?'up':x<0?'down':'eq'}">${x>0?'+':''}${kg(x)}</span>`};
  let cmp='';
  if(B){const n=Math.max(A.sets.length,B.sets.length);
    cmp=`<div class="scroll-x"><table class="tbl"><thead><tr><th>Set</th><th>${fmtDateShort(A.day)}</th><th>${fmtDateShort(B.day)}</th><th>Change</th></tr></thead><tbody>${Array.from({length:n},(_,i)=>{const a=A.sets[i],b=B.sets[i];return `<tr><td>${i+1}</td><td class="n">${a?kg(a.w)+' × '+a.r:'-'}</td><td class="n" style="color:var(--muted)">${b?kg(b.w)+' × '+b.r:'-'}</td><td>${a&&b?dl({v:a.w*a.r},{v:b.w*b.r},x=>x.v)+' <span class="faint">vol</span>':''}</td></tr>`}).join('')}
    <tr><td><b>All</b></td><td class="n">${fmtVol(A.st.vol)}</td><td class="n" style="color:var(--muted)">${fmtVol(B.st.vol)}</td><td>${dl(A.st,B.st,s=>s.vol)} <span class="faint">vol</span></td></tr>
    <tr><td><b>1RM</b></td><td class="n">${kg(A.st.e1)}</td><td class="n" style="color:var(--muted)">${kg(B.st.e1)}</td><td>${dl(A.st,B.st,s=>s.e1)} <span class="faint">kg</span></td></tr></tbody></table></div>`}
  else cmp=`<div class="muted">Log this exercise a second time to compare sessions.</div>`;
  return `<div class="stack"><select class="field" data-in="pex" aria-label="Choose exercise">${groups}</select>
  <div class="row sb wrap"><div><span class="chip gold">${esc(MUSCLE_LABEL[info.muscle])}</span> <span class="muted" style="font-size:12.5px;margin-left:6px">${all.length} sessions since ${fmtDateYear(all[0].day)}</span></div></div>
  <div class="seg">${[['3m','3 months'],['6m','6 months'],['1y','1 year'],['all','All time']].map(([k,l])=>`<button data-a="range" data-k="${k}" aria-pressed="${range===k}">${l}</button>`).join('')}</div>
  <div class="grid2"><div>${chartCard('e-w','Top set weight',wPts,v=>kg(v)+' kg','Heaviest weight lifted in each session. Gold markers are personal bests.')}${chartCard('e-e','Estimated 1RM',ePts,v=>kg(v)+' kg','Epley formula: weight × (1 + reps ÷ 30), sets of up to 15 reps.')}</div>
  <div>${chartCard('e-r','Best reps in a set',rPts,v=>fmtNum(v,0)+' reps','',true)}${chartCard('e-v','Total volume per session',vPts,v=>fmtVol(v)+' kg','Sets × reps × kg.',true)}</div></div>
  <div class="card"><h3 style="margin-bottom:10px;font-size:22px">Compare sessions</h3><div class="row" style="gap:8px;margin-bottom:12px"><select class="field" data-in="cmpA" aria-label="Session A">${opt(A)}</select><span class="muted">vs</span><select class="field" data-in="cmpB" aria-label="Session B">${B?opt(B):''}</select></div>${cmp}</div>
  <div class="card"><h3 style="margin-bottom:6px;font-size:22px">Full lifting history</h3><div class="scroll-x"><table class="tbl"><thead><tr><th>Date</th><th>Sets (kg × reps)</th><th>1RM</th><th>Volume</th></tr></thead><tbody>${[...all].reverse().map(e=>`<tr data-a="openSession" data-id="${esc(e.wid)}" style="cursor:pointer"><td style="white-space:nowrap">${fmtDateShort(e.day)}<div class="faint" style="font-size:11px">${fromDay(e.day).getFullYear()}</div></td><td>${e.sets.map(s=>kg(s.w)+'×'+s.r).join(', ')}${[...new Set(['weight','e1rm','volume','reps'].filter(t=>pbw[t].has(e.wid)))].length?` <span class="badge-pb">PB</span>`:''}</td><td class="n">${kg(e.st.e1)}</td><td class="n">${fmtVol(e.st.vol)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h3 style="margin-bottom:6px;font-size:22px">Personal best history</h3>${evs.length?`<div class="list">${evs.map(e=>`<div class="li"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="t">${PB_LABEL[e.type]}</div><div class="s">${pbText(e)}</div></div><div class="r"><div class="num" style="font-size:18px">${pbDelta(e)}</div><div class="s">${fmtDateShort(e.date)}</div></div></div>`).join('')}</div>`:`<div class="muted" style="padding:6px 0">No records beaten yet. Your first session set the baseline.</div>`}</div></div>`;
}
function pRecords(){
  const d=D(),f=S.ui.pbf||'all',q=(S.ui.pbq||'').toLowerCase();
  const evs=d.events.filter(e=>!e.baseline&&(f==='all'||e.type===f)&&(!q||exInfo(e.exId).name.toLowerCase().includes(q))).slice(0,60);
  const ids=Object.keys(d.byEx).filter(id=>!q||exInfo(id).name.toLowerCase().includes(q)).sort((a,b)=>exInfo(a).name.localeCompare(exInfo(b).name));
  return `<div class="stack"><div class="search"><span aria-hidden="true">${ic('search')}</span><input class="field" data-in="pbq" placeholder="Filter by exercise" value="${esc(S.ui.pbq||'')}" aria-label="Filter records"></div>
  <div class="grid2"><div><div class="card gold"><div class="sec-h" style="margin:0 0 6px"><h2 style="font-size:22px">Records by exercise</h2></div><div class="list">${ids.map(id=>{const c=d.pb[id].cur,info=exInfo(id,d.byEx[id][0].ex);const bestR=Object.entries(c.reps).sort((x,y)=>y[1].value-x[1].value)[0];
   return `<button class="li" data-a="pbEx" data-id="${esc(id)}" style="align-items:flex-start"><div class="grow"><div class="t ell">${esc(info.name)}</div><div class="s tab" style="line-height:1.6">${c.weight?`Heaviest <span class="gold">${kg(c.weight.value)} kg</span> × ${c.weight.reps} · ${fmtDateShort(c.weight.date)}`:'Bodyweight'}<br>${c.e1rm?`Est. 1RM <span class="gold">${kg(c.e1rm.value)} kg</span> · ${fmtDateShort(c.e1rm.date)}<br>`:''}Volume <span class="gold">${fmtVol(c.volume?c.volume.value:0)} kg</span>${c.volume?' · '+fmtDateShort(c.volume.date):''}${bestR?`<br>Most reps <span class="gold">${bestR[1].value}</span> at ${kg(+bestR[0])} kg · ${fmtDateShort(bestR[1].date)}`:''}</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>`}).join('')||'<div class="empty">No exercises match.</div>'}</div></div></div>
  <div><div class="card"><div class="sec-h" style="margin:0 0 8px"><h2 style="font-size:22px">Personal best log</h2></div>
  <div class="chips">${[['all','All'],['weight','Heaviest'],['e1rm','Est. 1RM'],['volume','Volume'],['reps','Reps']].map(([k,l])=>`<button class="pill" data-a="pbf" data-k="${k}" aria-pressed="${f===k}">${l}</button>`).join('')}</div>
  ${evs.length?`<div class="list">${evs.map(e=>`<button class="li" data-a="pbEx" data-id="${esc(e.exId)}"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="t ell">${esc(exInfo(e.exId).name)}</div><div class="s">${pbText(e)}${e.prev!=null?` · was ${e.type==='reps'?e.prev:kg(e.prev)}`:''}</div></div><div class="r"><div class="num" style="font-size:18px">${pbDelta(e)}</div><div class="s">${fmtDateShort(e.date)}</div></div></button>`).join('')}</div>`:`<div class="empty" style="padding:18px 6px">Every record you beat is saved here with its date. Earlier records stay in the log so you can see your strength develop.</div>`}</div></div></div></div>`;
}

/* ===== history ===== */
function vHistory(){
  if(S.ui.sid&&S.workouts[S.ui.sid])return vSession(S.ui.sid);
  const q=(S.ui.hq||'').toLowerCase();
  const list=[...D().sessions].reverse().filter(w=>!q||(w.name+' '+w.exercises.map(e=>e.name).join(' ')).toLowerCase().includes(q));
  const del=Object.values(S.workouts).filter(w=>w.deleted).sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
  const groups=[];list.forEach(w=>{const k=w.day.slice(0,7);let g=groups[groups.length-1];if(!g||g.k!==k){g={k,items:[]};groups.push(g)}g.items.push(w)});
  return `<div class="wrap"><div class="sec-h"><h2>History</h2><span class="muted" style="font-size:13px">${D().sessions.length} workouts</span></div><div class="stack">
  <div class="search"><span aria-hidden="true">${ic('search')}</span><input class="field" data-in="hq" id="hq" placeholder="Search workouts or exercises" value="${esc(S.ui.hq||'')}" autocomplete="off" aria-label="Search history"></div>
  ${groups.length?groups.map(g=>`<div><div class="label" style="padding:4px 2px 6px;color:var(--champ)">${fmtMonth(g.k)} · ${g.items.length}</div><div class="card" style="padding:2px 14px"><div class="list">${g.items.map(w=>sessionRow(w)).join('')}</div></div></div>`).join('')
   :`<div class="card empty"><h3>${q?'No matching workouts':'No workouts yet'}</h3><div>${q?'Try a different search.':'Every session you save is kept here for good. Edit, duplicate and compare them any time.'}</div>${q?'':`<button class="btn" data-a="startSheet">${ic('play')}Start workout</button>`}</div>`}
  ${del.length?`<div><button class="link" data-a="toggleDel">${S.ui.showDel?'Hide':'Show'} ${del.length} deleted workout${del.length>1?'s':''}</button>${S.ui.showDel?`<div class="card" style="margin-top:8px;padding:2px 14px"><div class="list">${del.map(w=>`<div class="li"><div class="grow"><div class="t">${esc(w.name)}</div><div class="s">${fmtDate(w.day)}</div></div><button class="btn ghost sm" data-a="restore" data-id="${esc(w.id)}">Restore</button></div>`).join('')}</div></div>`:''}</div>`:''}</div></div>`;
}
function vSession(id){
  if(S.workouts[id]&&S.workouts[id].type==='cardio')return vCardioSession(S.workouts[id]);
  const editing=S.ui.edit&&S.ui.draft&&S.ui.draft.id===id,w=editing?S.ui.draft:S.workouts[id];
  const st=sessionStats(w),pbs=pbsForWorkout(w.id);
  const tiles=`<div class="stats" style="grid-template-columns:repeat(4,1fr)"><div class="card stat" style="padding:12px 8px"><div class="num" style="font-size:28px">${st.sets}</div><div class="label">Sets</div></div><div class="card stat" style="padding:12px 8px"><div class="num" style="font-size:28px">${st.reps}</div><div class="label">Reps</div></div><div class="card stat" style="padding:12px 8px"><div class="num" style="font-size:28px">${fmtVol(st.vol)}</div><div class="label">Kg</div></div><div class="card stat" style="padding:12px 8px"><div class="num" style="font-size:28px">${fmtDur(w.durationSec)}</div><div class="label">Time</div></div></div>`;
  const head=editing?`<div class="card gold stack"><div class="label">Editing workout</div><label class="stack" style="gap:6px"><span class="label">Name</span><input class="field" data-in="dname" value="${esc(w.name)}"></label><div class="row" style="gap:10px"><label class="grow stack" style="gap:6px"><span class="label">Date</span><input class="field" type="date" data-in="ddate" value="${esc(w.day)}"></label><label class="grow stack" style="gap:6px"><span class="label">Minutes</span><input class="field" inputmode="numeric" data-in="ddur" value="${Math.round((w.durationSec||0)/60)}"></label></div>
   <label class="stack" style="gap:6px"><span class="label">Session notes</span><textarea class="field" data-in="dnotes">${esc(w.notes||'')}</textarea></label></div>`
   :`<div><div class="date label" style="color:var(--champ)">${fromDay(w.day).toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long',year:'numeric'})} · ${fmtTime(w.startedAt)}</div><h1 style="font-size:38px;margin-top:6px">${esc(w.name)}</h1>${w.notes?`<p class="muted" style="margin:8px 0 0">${esc(w.notes)}</p>`:''}${w.sample?`<span class="chip" style="margin-top:8px">Sample data</span>`:''}</div>`;
  const blocks=w.exercises.map((ex,xi)=>{
    const sets=editing?ex.sets:cleanSets(ex.sets),es=entryStats(cleanSets(ex.sets)),prev=editing?null:prevEntry(ex.exId,w.id);
    const myPbs=pbs.filter(p=>p.exId===ex.exId);
    let cmp='';
    if(prev){
      const dv=es.vol-prev.st.vol,de=es.e1-prev.st.e1,dw=es.topW-prev.st.topW;
      const c=(x,l,u)=>`<span class="delta ${x>0?'up':x<0?'down':'eq'}">${x>0?'+':''}${u==='%'?fmtNum(x,1)+'%':kg(x)+(u||'')} ${l}</span>`;
      cmp=`<div class="last" style="margin:0 0 8px"><span class="label" style="font-size:10px">Compared with ${fmtDate(prev.day)} (${prev.sets.map(s=>kg(s.w)+'×'+s.r).join(', ')})</span><div class="row wrap" style="gap:4px 14px;margin-top:6px">${c(dw,'top weight',' kg')}${prev.st.e1?c(de,'est. 1RM',' kg'):''}${c(prev.st.vol?dv/prev.st.vol*100:0,'volume','%')}</div></div>`;
    }else if(!editing)cmp=`<div class="last" style="margin:0 0 8px">First recorded session of this exercise. It sets your baseline.</div>`;
    return `<div class="card"><div class="row sb" style="align-items:flex-start"><div><h3 style="font-size:24px">${esc(ex.name)}</h3><div class="muted" style="font-size:12px;margin-top:2px">${esc(MUSCLE_LABEL[ex.muscle]||'')}</div></div>${myPbs.length?`<span class="badge-pb">${ic('trophy')}${myPbs.length} PB</span>`:''}${editing?`<button class="iconbtn" data-a="dRmEx" data-xi="${xi}" aria-label="Remove exercise">${ic('trash')}</button>`:`<button class="link" data-a="openEx" data-id="${esc(ex.exId)}">Exercise</button>`}</div>
    <div style="margin-top:10px">${cmp}</div>
    <table class="tbl"><thead><tr><th>Set</th><th>kg</th><th>Reps</th><th>Est. 1RM</th><th>Rest</th>${editing?'<th></th>':''}</tr></thead><tbody>${sets.map((s,si)=>editing?
      `<tr><td>${si+1}</td><td><input class="field" style="height:40px;width:78px;text-align:center" inputmode="decimal" data-in="dset" data-xi="${xi}" data-si="${si}" data-f="w" value="${s.w}" aria-label="Weight set ${si+1}"></td><td><input class="field" style="height:40px;width:66px;text-align:center" inputmode="numeric" data-in="dset" data-xi="${xi}" data-si="${si}" data-f="r" value="${s.r}" aria-label="Reps set ${si+1}"></td><td class="n">${s.r>0&&s.w>0?kg(r1(e1rm(+s.w,+s.r))):'-'}</td><td></td><td><button class="iconbtn" style="width:36px;height:36px" data-a="dRmSet" data-xi="${xi}" data-si="${si}" aria-label="Remove set">${ic('x')}</button></td></tr>`
      :`<tr><td>${si+1}</td><td class="n">${kg(s.w)}</td><td class="n">${s.r}</td><td class="n">${s.w>0?kg(r1(e1rm(s.w,s.r))):'-'}</td><td class="muted">${s.rest?fmtClock(s.rest):'-'}${s.pb?` <span class="badge-pb">PB</span>`:''}</td></tr>`).join('')}</tbody></table>
    ${editing?`<button class="btn dark sm" style="margin-top:10px" data-a="dAddSet" data-xi="${xi}">${ic('plus')}Add set</button><textarea class="field note" style="margin-top:10px" data-in="dexnote" data-xi="${xi}" placeholder="Exercise notes">${esc(ex.notes||'')}</textarea>`:ex.notes?`<div class="muted" style="margin-top:10px;font-style:italic">“${esc(ex.notes)}”</div>`:''}</div>`;
  }).join('');
  const actions=editing?`<div class="row" style="gap:10px"><button class="btn grow" data-a="saveEdit">${ic('check')}Save changes</button><button class="btn dark grow" data-a="cancelEdit">Cancel</button></div>`
   :`<div class="row" style="gap:8px"><button class="btn ghost grow sm" data-a="editSession">${ic('edit')}Edit</button><button class="btn ghost grow sm" data-a="dupSession" data-id="${esc(w.id)}">${ic('copy')}Duplicate</button>${privBtn(w)}<button class="btn danger sm" data-a="delAsk" aria-label="Delete workout">${ic('trash')}</button></div><div id="delbox"></div>`;
  return `<div class="wrap"><div class="row" style="margin:6px 0 8px"><button class="iconbtn" data-a="backHist" aria-label="Back to history" style="margin-left:-10px">${ic('back')}</button><span class="label">Workout</span></div><div class="stack">${head}${editing?'':tiles}
  ${pbs.length&&!editing?`<div class="card gold"><div class="label" style="color:var(--champ)">Personal bests in this session</div><div class="list" style="margin-top:6px">${pbs.map(e=>`<div class="li" style="padding:9px 2px"><div class="pbmark" style="width:32px;height:32px">${ic('trophy')}</div><div class="grow"><div class="t">${esc(exInfo(e.exId).name)}</div><div class="s">${pbText(e)}</div></div><div class="r num" style="font-size:18px">${pbDelta(e)}</div></div>`).join('')}</div></div>`:''}
  ${actions}${editing?'':withRow('w:'+w.id,w.with)}${editing?'':photoBlock(w)}${blocks}${editing?`<button class="btn ghost" data-a="dAddEx">${ic('plus')}Add exercise</button>`:ownComments(w)}</div></div>`;
}

/* ===== programs ===== */
function vPrograms(){
  if(S.ui.pid&&S.programs[S.ui.pid])return vProgramEdit(S.programs[S.ui.pid]);
  const ps=Object.values(S.programs).filter(p=>!p.archived).sort((a,b)=>a.createdAt<b.createdAt?-1:1),act=settings().activeProgram,strip=weekStrip();
  const ap=activeProgram();
  return `<div class="wrap"><div class="sec-h"><h2>Routines</h2><button data-a="newProgram">${ic('plus',16)} New program</button></div><div class="stack">
  ${ap?`<div class="card gold"><div class="row sb"><div class="label">This week · ${esc(ap.name)}</div><span class="chip gold">${strip.count}/${strip.target} done</span></div>
   <div class="list" style="margin-top:6px">${strip.days.filter(x=>x.planned||x.done.length).map(x=>`<div class="li" style="padding:10px 2px"><div class="wd ${x.st}${x.isToday?' today':''}" style="width:44px"><b style="width:36px">${x.st==='done'?ic('check'):x.st==='missed'?ic('x'):''}</b></div><div class="grow"><div class="t">${DOW[x.i]} · ${esc(x.planned?x.planned.name:x.done[0].name)}</div><div class="s">${x.st==='done'?'Completed':x.st==='missed'?'Missed':x.st==='today'?'Scheduled today':'Upcoming'}</div></div>${x.planned&&x.st!=='done'&&!S.meta.active&&(x.st==='today'||x.st==='missed')?`<button class="btn ghost sm" data-a="startDay" data-p="${esc(ap.id)}" data-d="${esc(x.planned.id)}">Start</button>`:''}</div>`).join('')}</div></div>`:''}
  ${ps.length?ps.map(p=>`<div class="card${p.id===act?' gold':''}"><div class="row sb" style="align-items:flex-start"><div><h3>${esc(p.name)}</h3><div class="muted" style="font-size:12.5px;margin-top:4px">${p.days.length} day${p.days.length===1?'':'s'}${p.sample?' · Sample':''}</div></div>${p.id===act?'<span class="chip gold">Active</span>':''}</div>
   <div class="row wrap" style="gap:6px;margin:10px 0 12px">${p.days.map(d=>`<span class="chip">${d.dow!=null?DOW[d.dow]+' · ':''}${esc(d.name)}</span>`).join('')}</div>
   <div class="row wrap" style="gap:8px"><button class="btn ghost sm" data-a="editProgram" data-id="${esc(p.id)}">${ic('edit')}Edit</button>${p.id!==act?`<button class="btn sm" data-a="activate" data-id="${esc(p.id)}">Make active</button>`:''}<button class="btn dark sm" data-a="dupProgram" data-id="${esc(p.id)}">${ic('copy')}Copy</button><button class="btn dark sm" data-a="archiveProgram" data-id="${esc(p.id)}">Archive</button></div></div>`).join('')
  :`<div class="card empty"><h3>No programs yet</h3><div>Build a weekly split with training days, exercises, sets and rep ranges. ONYX schedules each day and tracks completion.</div><button class="btn" data-a="newProgram">${ic('plus')}Create program</button></div>`}
  <div class="banner">${ic('check',16)}<span>Changing a program never alters past workouts. Every logged session keeps its own exercises, sets and weights.</span></div></div></div>`;
}
function vProgramEdit(p){
  const mini=(di,ei,f,v,lbl)=>`<div class="mini-stp" role="group" aria-label="${lbl}"><button data-a="pstep" data-di="${di}" data-ei="${ei}" data-f="${f}" data-d="-1" aria-label="Decrease ${lbl}">−</button><span>${v}</span><button data-a="pstep" data-di="${di}" data-ei="${ei}" data-f="${f}" data-d="1" aria-label="Increase ${lbl}">+</button></div>`;
  return `<div class="wrap"><div class="row" style="margin:6px 0 8px"><button class="iconbtn" data-a="backProg" aria-label="Back to programs" style="margin-left:-10px">${ic('back')}</button><span class="label">Edit program</span></div><div class="stack">
  <input class="field" data-in="pname" value="${esc(p.name)}" style="font-family:var(--f-head);font-size:26px;font-weight:700;height:56px" aria-label="Program name">
  ${p.days.map((d,di)=>`<div class="card"><div class="dayhead"><input class="field" data-in="dname2" data-di="${di}" value="${esc(d.name)}" aria-label="Day name"><button class="iconbtn" data-a="rmDay" data-di="${di}" aria-label="Remove day">${ic('trash')}</button></div>
   <div class="label" style="margin:12px 0 6px">Scheduled weekday</div><div class="dowrow">${DOW.map((n,i)=>{const taken=p.days.some((x,xi)=>xi!==di&&x.dow===i);return `<button data-a="dow" data-di="${di}" data-i="${i}" aria-pressed="${d.dow===i}" class="${taken&&d.dow!==i?'taken':''}" aria-label="${n}">${n[0]}</button>`}).join('')}</div>
   <div class="label" style="margin:14px 0 2px">Exercises</div>
   ${d.exercises.length?`<div class="list">${d.exercises.map((e,ei)=>`<div class="li" style="align-items:flex-start;flex-wrap:wrap"><div class="grow"><div class="t">${esc(exInfo(e.exId).name)}</div><div class="row wrap" style="gap:8px;margin-top:8px"><span class="s">Sets</span>${mini(di,ei,'sets',e.sets,'sets')}<span class="s">Reps</span>${mini(di,ei,'repMin',e.repMin,'minimum reps')}<span class="s">to</span>${mini(di,ei,'repMax',e.repMax,'maximum reps')}</div></div><div class="col" style="display:flex;flex-direction:column"><button class="iconbtn" style="height:34px" data-a="exUp" data-di="${di}" data-ei="${ei}" aria-label="Move up">${ic('up')}</button><button class="iconbtn" style="height:34px" data-a="exDown" data-di="${di}" data-ei="${ei}" aria-label="Move down">${ic('down')}</button></div><button class="iconbtn" data-a="exRm" data-di="${di}" data-ei="${ei}" aria-label="Remove exercise">${ic('x')}</button></div>`).join('')}</div>`:`<div class="muted" style="padding:6px 0 10px">No exercises yet.</div>`}
   <button class="btn dark sm" style="margin-top:8px" data-a="addProgEx" data-di="${di}">${ic('plus')}Add exercises</button></div>`).join('')}
  <button class="btn ghost" data-a="addDay">${ic('plus')}Add training day</button></div></div>`;
}
function openNewProgram(){
  openSheet(`<h2>New program</h2><div class="list">${TEMPLATES.map(t=>`<button class="li" data-a="tplProgram" data-k="${t.key}"><div class="grow"><div class="t">${esc(t.name)}</div><div class="s">${esc(t.desc)} · ${t.days.map(d=>d.name).join(', ')}</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button>`).join('')}<button class="li" data-a="tplProgram" data-k="blank"><div class="grow"><div class="t">Blank program</div><div class="s">Design your own split from scratch</div></div>${ic('chev').replace('<svg','<svg class="chev"')}</button></div>`);
}

/* ===== account / backup ===== */
function vAccount(){
  const s=settings(),n=Object.keys(S.workouts).length,sample=Object.values(S.workouts).some(w=>w.sample);
  const cloud=S.mode==='cloud';
  return `<div class="wrap"><div class="sec-h"><h2>Account and backup</h2></div><div class="stack">
  <div class="card ${cloud?'gold':''}"><div class="row"><div class="pbmark">${mark('')}</div><div class="grow"><div class="t" style="font-weight:800">${cloud?'Synced to your account':'Stored on this device only'}</div><div class="muted" style="font-size:12.5px">${cloud?'Every workout is saved to your ONYX account and available on all your devices. Only you can read it.':'Sign in to sync your training across devices.'}</div></div></div>
   <div class="stats" style="margin-top:14px"><div class="card stat" style="background:#0f0f0f"><div class="num">${n}</div><div class="label">Workouts saved</div></div><div class="card stat" style="background:#0f0f0f"><div class="num">${Object.keys(S.exercises).length}</div><div class="label">Custom exercises</div></div><div class="card stat" style="background:#0f0f0f"><div class="num">${Object.values(S.pbs).reduce((a,p)=>a+p.events.filter(e=>!e.baseline).length,0)}</div><div class="label">PBs logged</div></div></div></div>
  <div class="card"><h3 style="margin-bottom:12px">Your profile</h3><div class="stack">
   <label class="stack" style="gap:6px"><span class="label">Name</span><div class="row" style="gap:8px"><input class="field" id="acctName" maxlength="24" value="${esc(profile().name)}" placeholder="Your name" aria-label="Your name"><button class="btn sm" data-a="renameMe">Save</button></div></label>
   <div class="stack" style="gap:4px"><span class="label">Email</span><div class="muted" style="font-size:14px">${esc(profile().email)}</div></div>
   <div class="stack" style="gap:6px"><span class="label">Change password</span><input class="field" id="pwCur" type="password" placeholder="Current password" autocomplete="current-password" aria-label="Current password"><div class="row" style="gap:8px"><input class="field" id="pwNew" type="password" placeholder="New password (8 or more characters)" autocomplete="new-password" aria-label="New password"><button class="btn sm" data-a="changePw">Update</button></div></div>
   <button class="btn dark" data-a="logout">Sign out</button></div></div>
  ${cloud?shareCard()+notifyCard():''}
  <div class="card"><h3 style="margin-bottom:12px">Training settings</h3><div class="stack">
   <label class="stack" style="gap:6px"><span class="label">Default rest timer</span><div class="row wrap" style="gap:6px">${[60,90,120,150,180,240].map(v=>`<button class="pill" data-a="setRest" data-v="${v}" aria-pressed="${s.rest===v}">${fmtClock(v)}</button>`).join('')}</div></label>
   <label class="stack" style="gap:6px"><span class="label">Weight step (kg)</span><div class="row wrap" style="gap:6px">${[1,1.25,2.5,5].map(v=>`<button class="pill" data-a="setStep" data-v="${v}" aria-pressed="${s.step===v}">${v}</button>`).join('')}</div></label>
   <label class="stack" style="gap:6px"><span class="label">Weekly session goal (streak target)</span><div class="row wrap" style="gap:6px">${[2,3,4,5,6].map(v=>`<button class="pill" data-a="setTarget" data-v="${v}" aria-pressed="${weeklyTarget()===v}">${v}</button>`).join('')}</div></label></div></div>
  <div class="card"><h3 style="margin-bottom:6px">Export and backup</h3><div class="muted" style="margin-bottom:12px;font-size:13px">Your full history is always yours. Download a backup any time, or restore one without overwriting existing data.</div>
   <div class="stack"><button class="btn ghost" data-a="expJSON">${ic('download')}Full backup (JSON)</button><button class="btn ghost" data-a="expCSV">${ic('download')}Every set as spreadsheet (CSV)</button><label class="btn dark" style="cursor:pointer">${ic('upload')}Restore from backup<input type="file" accept="application/json,.json" id="impfile" class="sr"></label><div class="muted" id="expnote" style="font-size:12.5px"></div></div></div>
  <div class="card"><h3 style="margin-bottom:6px">Sample data</h3><div class="muted" style="font-size:13px;margin-bottom:12px">${sample?'Sample workouts are loaded so you can explore the charts. Remove them before you start logging for real.':'Load twelve weeks of example training to explore the charts and personal bests. It is clearly marked and removable.'}</div>${sample?`<button class="btn danger" data-a="rmSample">Remove sample data</button>`:`<button class="btn dark" data-a="addSample">Load sample data</button>`}</div>
  <div class="muted" style="font-size:12px;text-align:center;padding:8px">ONYX · All weights in kg · 1RM estimated with the Epley formula</div></div></div>`;
}
