/* ===== train with (tag crew mates) and try this workout (copy a crew session) ===== */
const mates=()=>Object.entries(S.board||{}).filter(([id,d])=>d&&d.name&&id!==S.uid).map(([id,d])=>({id,name:d.name})).sort((a,b)=>a.name.localeCompare(b.name));
const withNames=l=>(l||[]).map(x=>x.name).filter(Boolean);
const withText=l=>{const n=withNames(l);return n.length<=1?n.join(''):n.slice(0,-1).join(', ')+' and '+n[n.length-1]};
function withRow(target,list){
  if(S.mode!=='cloud')return '';
  const n=withNames(list);
  return `<button class="card phadd" style="width:100%;margin:0;cursor:pointer;flex-direction:column;gap:2px" data-a="withSheet" data-t="${esc(target)}">${n.length?`<span class="label" style="color:var(--champ)">Trained with</span><span style="color:var(--text);font-weight:700">${esc(withText(list))}</span><span class="muted" style="font-size:12px;font-weight:500">Tap to change</span>`:`<span style="display:flex;align-items:center;gap:8px">${ic('plus')}Train with a crew mate</span>`}</button>`;
}
function withSheet(target){
  const cur=target==='active'?((S.meta.active||{}).with||[]):((S.workouts[target.slice(2)]||{}).with||[]);
  const have=new Set(cur.map(x=>x.id)),list=mates();
  S.ui.wsel=new Set(have);
  const sh=openSheet(`<h2>Train with</h2><div class="muted" style="margin-bottom:12px">Tag the crew mates who trained with you. They get a note on the session. Their own history is not changed.</div>
   ${list.length?`<div class="list">${list.map(m=>`<label class="li" style="padding:12px 2px;cursor:pointer"><input type="checkbox" data-wid="${esc(m.id)}" ${have.has(m.id)?'checked':''} style="width:22px;height:22px;accent-color:#d4af37"><div class="grow t" style="margin-left:12px">${esc(m.name)}</div></label>`).join('')}</div>`
     :`<div class="card empty"><div>${S.boardState==='loading'?'Loading your crew…':'No crew mates to tag yet. Join a crew first.'}</div></div>`}
   <div class="foot"><button class="btn big" id="wsave">${ic('check')}Save</button><button class="btn dark" data-a="closeSheet">Cancel</button></div>`);
  $$('input[data-wid]',sh).forEach(i=>i.onchange=()=>{i.checked?S.ui.wsel.add(i.dataset.wid):S.ui.wsel.delete(i.dataset.wid)});
  $('#wsave',sh).onclick=()=>{
    const known=new Map(list.map(m=>[m.id,m.name]));cur.forEach(x=>{if(!known.has(x.id))known.set(x.id,x.name)});
    const out=[...S.ui.wsel].filter(id=>known.has(id)).slice(0,8).map(id=>({id,name:known.get(id)}));
    if(target==='active'){const a=S.meta.active;if(a){a.with=out;saveActive(false)}}
    else{const w=S.workouts[target.slice(2)];if(w)put('workouts',{...w,with:out,editedAt:new Date().toISOString()})}
    closeSheet();toast(out.length?'Training partners saved':'Training partners cleared');render();
  };
}

/* resolve a shared exercise to one in this person's library, or add it as a custom one */
function resolveEx(e){
  const all=allExercises(),nm=String(e.name||'').trim().toLowerCase();
  const hit=Object.values(all).find(x=>String(x.name||'').trim().toLowerCase()===nm);
  if(hit)return hit;
  const muscle=MUSCLES.includes(e.muscle)?e.muscle:MUSCLES[0];
  return createExercise({name:String(e.name||'Exercise').slice(0,60),muscle,equipment:'Other',instructions:''});
}
function tryWorkout(){
  const sh=S.ui.shared,d=sh&&sh.data;if(!d||!d.body)return;
  const ex=(d.body.exercises||[]).filter(e=>e.sets&&e.sets.length);
  if(!ex.length){toast('There is nothing to copy in that session');return}
  if(S.meta.active){toast('Finish or discard your current workout first');go('workout');return}
  const copy=ex.map(e=>{const r=resolveEx(e);return {exId:r.id,name:r.name,muscle:r.muscle,equipment:r.equipment||'Other',sets:e.sets.map(s=>({w:s.w,r:s.r}))}});
  S.ui.shared=null;
  startWorkout({name:String(d.body.name||'Workout').slice(0,60),copy,from:null});
  toast(`Copied from ${d.name||'your crew'}. Change the weights, add or remove anything.`,{ms:6000});
}
Object.assign(EXTRA_A,{
  withSheet(el){withSheet(el.dataset.t)},
  tryWorkout(){tryWorkout()},
});
