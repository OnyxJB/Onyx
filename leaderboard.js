/* ===== leaderboards: weekly, monthly and all-time boards in four categories =====
   Every member shares one small summary with per-day rows. Each screen works out the boards itself, so the numbers
   are always for the viewer's current week and month and nothing goes stale on the server. */
const LB_PER=[['week','Week'],['month','Month'],['all','All time']];
const dnum=k=>{const q=k.split('-').map(Number);return Math.round(Date.UTC(q[0],q[1]-1,q[2])/864e5)};
const dnKey=n=>{const d=new Date(n*864e5);return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())};
const ordinal=n=>{const s=['th','st','nd','rd'],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])};
const fmtMins=m=>m>=60?`${Math.floor(m/60)}h ${pad(m%60)}m`:`${m}m`;
S.comm={crew:'',data:{},ts:0,busy:false};

function lbCtx(){
  const tk=dayKey(new Date()),today=dnum(tk),wkStart=dnum(weekKey(new Date()));
  const y=+tk.slice(0,4),m=+tk.slice(5,7),mStart=dnum(tk.slice(0,8)+'01');
  const pm=m===1?[y-1,12]:[y,m-1],pmStart=dnum(pm[0]+'-'+pad(pm[1])+'-01');
  return {tk,today,start:{week:wkStart,month:mStart,all:-1e9},
    prev:{week:[wkStart-7,wkStart-7+(today-wkStart)],month:[pmStart,pmStart+(today-mStart)]}};
}
/* all the numbers one member has in one period */
function lbAgg(d,per,ctx){
  const o={ses:0,vol:0,sets:0,mins:0,squat:0,bench:0,deadlift:0,total:0,pbs:0,prevVol:0};
  const l=d.lifts||{};
  if(per==='all'){
    o.ses=d.workouts||0;o.vol=d.total||0;o.sets=d.sets||0;o.mins=d.mins||0;o.pbs=d.pbn||0;
    o.squat=l.squat||0;o.bench=l.bench||0;o.deadlift=l.deadlift||0;
  }else if(!d.days){ // an older summary from before the boards: only this week is known
    if(per==='week'&&d.wk===weekKey(new Date())){o.ses=d.weekN||0;o.vol=d.weekVol||0}
  }else{
    const lo=ctx.start[per],pv=ctx.prev[per];
    d.days.forEach(r=>{
      if(r[0]>=lo){o.ses+=r[1];o.vol+=r[2];o.sets+=r[3];o.mins+=r[4];
        if(r[5]>o.squat)o.squat=r[5];if(r[6]>o.bench)o.bench=r[6];if(r[7]>o.deadlift)o.deadlift=r[7]}
      else if(r[0]>=pv[0]&&r[0]<=pv[1])o.prevVol+=r[2];
    });
    (d.pbd||[]).forEach(n=>{if(n>=lo)o.pbs++});
  }
  o.total=o.squat+o.bench+o.deadlift;
  return o;
}
function lbRows(per){
  const ctx=lbCtx(),wk=weekKey(new Date()),prevWk=addDays(wk,-7);
  const rows=Object.entries(S.board).filter(([id,d])=>d&&d.name).map(([id,d0])=>{
    const me=id===S.uid,d=me?{...d0,...boardSummary()}:d0,a=lbAgg(d,per,ctx),bw=d.bw||0;
    const live=d.live&&d.live.ts&&Date.now()-d.live.ts<4*3600e3?d.live:null;
    const cm=(S.comm.data||{})[id]||{};
    const k=per==='week'?'w':per==='month'?'m':'a';
    return {id,me,name:d0.name,a,bw,live,streak:(d.wk===wk||d.wk===prevWk)?(d.streak||0):0,
      growth:a.prevVol>0?Math.round((a.vol-a.prevVol)/a.prevVol*100):null,
      given:cm['g'+k]||0,got:cm['r'+k]||0};
  });
  return rows;
}
const rel=(r,key)=>r.bw>0&&r.a[key]>0?r.a[key]/r.bw:0;
const LB_CATS={
 train:{l:'Training',m:{
   ses:{l:'Sessions',u:'sessions',v:r=>r.a.ses,f:v=>String(v)},
   vol:{l:'Volume',u:'kg lifted',v:r=>r.a.vol,f:v=>fmtVol(v)},
   sets:{l:'Sets',u:'sets',v:r=>r.a.sets,f:v=>String(v)},
   time:{l:'Time',u:'trained',v:r=>r.a.mins,f:v=>fmtMins(v),nou:true},
   str:{l:'Streak',u:'weeks in a row',v:r=>r.streak,f:v=>String(v),flat:true}}},
 str:{l:'Strength',m:{
   total:{l:'Big three',u:'kg total',key:'total',v:r=>r.a.total,f:v=>fmtVol(v)},
   squat:{l:'Squat',u:'kg best',key:'squat',v:r=>r.a.squat,f:v=>fmtNum(v,0)},
   bench:{l:'Bench',u:'kg best',key:'bench',v:r=>r.a.bench,f:v=>fmtNum(v,0)},
   deadlift:{l:'Deadlift',u:'kg best',key:'deadlift',v:r=>r.a.deadlift,f:v=>fmtNum(v,0)}}},
 prog:{l:'Progression',m:{
   pbs:{l:'Personal bests',u:'PBs',v:r=>r.a.pbs,f:v=>String(v)},
   growth:{l:'Volume growth',u:'vs last period',v:r=>r.growth,f:v=>(v>0?'+':'')+v+'%',nou:true,noall:true}}},
 comm:{l:'Community',m:{
   given:{l:'Support given',u:'reactions and comments',v:r=>r.given,f:v=>String(v)},
   got:{l:'Support received',u:'reactions and comments',v:r=>r.got,f:v=>String(v)}}}
};
const PER_WORD={week:'this week',month:'this month',all:'all time'};
function lbState(){
  const per=S.ui.lbp||'week',cat=LB_CATS[S.ui.lbc]?S.ui.lbc:'train';
  const ms=Object.entries(LB_CATS[cat].m).filter(([k,m])=>!(m.noall&&per==='all'));
  const mk=ms.some(([k])=>k===S.ui.lbm)?S.ui.lbm:ms[0][0];
  return {per,cat,ms,mk,m:LB_CATS[cat].m[mk]};
}
function lbSub(r,st){
  if(r.live)return `<span class="live"><i></i>Training now</span> · ${esc(r.live.ex||r.live.name)}`;
  const a=r.a;
  if(st.cat==='str')return ['squat','bench','deadlift'].filter(k=>a[k]).map(k=>`${BIG_LABEL[k]} ${fmtNum(a[k],0)}`).join(' · ')||'No lifts logged';
  if(st.cat==='comm')return `${r.given} given · ${r.got} received`;
  if(st.cat==='prog')return `${a.pbs} PB${a.pbs===1?'':'s'} · ${fmtVol(a.vol)} kg lifted`;
  return `${a.ses} session${a.ses===1?'':'s'} · ${fmtVol(a.vol)} kg`;
}
function lbRowHTML(r,i,v,st,rel){
  const none=i<0,val=none?'\u2013':rel?v.toFixed(2)+'\u00d7':st.m.f(v),unit=none?'':rel?'bodyweight':(st.m.nou?'':st.m.u);
  return `<button class="li crew-li${r.me?' me':''}" data-a="crewOpen" data-id="${esc(r.id)}"><div class="rank r${none||i>=3?'x':i+1}">${none?'\u2013':i+1}</div>${avHTML(r.id,r.name,38)}
   <div class="grow"><div class="t ell">${esc(r.name)}${r.me?' <span class="chip gold" style="height:20px;font-size:10.5px;margin-left:4px">You</span>':''}</div><div class="s ell">${lbSub(r,st)}</div></div>
   <div class="r"><div class="num" style="font-size:22px">${val}</div><div class="s">${unit}</div></div></button>`;
}
function lbView(){
  const st=lbState(),rows=lbRows(st.per),rel=st.cat==='str'&&!!S.ui.lbbw;
  const pers=`<div class="seg" role="tablist">${LB_PER.map(([k,l])=>`<button role="tab" data-a="lbp" data-k="${k}" aria-pressed="${st.per===k}">${l}</button>`).join('')}</div>`;
  const cats=`<div class="chips" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;overflow:visible">${Object.entries(LB_CATS).map(([k,c])=>`<button class="pill" style="padding:0 2px;font-size:12px;justify-content:center" data-a="lbc" data-k="${k}" aria-pressed="${st.cat===k}">${c.l}</button>`).join('')}</div>`;
  const mets=`<div class="chips">${st.ms.map(([k,m])=>`<button class="pill" data-a="lbm" data-k="${k}" aria-pressed="${st.mk===k}">${m.l}</button>`).join('')}${st.cat==='str'?`<button class="pill" data-a="lbbw" aria-pressed="${rel}">Per bodyweight</button>`:''}</div>`;
  let body='';
  if(S.boardState==='loading'&&!rows.length)body=`<div class="card empty"><div>Connecting to the crew…</div></div>`;
  else if(S.boardState==='error'||S.boardState==='offline')body=`<div class="card empty"><div>${S.boardState==='offline'?'You are offline. The crew updates when you are back online.':'The leaderboard could not be reached. Your own data is safe. Try again in a moment.'}</div></div>`;
  else{
    const val=r=>{const v=rel?rel_(r,st.m.key):st.m.v(r);return v};
    const scored=rows.filter(r=>{if(rel&&!r.bw)return false;const v=val(r);return v!=null&&(st.mk==='growth'?true:v>0)}).sort((a,b)=>val(b)-val(a)||a.name.localeCompare(b.name));
    const none=rows.filter(r=>!scored.includes(r));
    const me=scored.findIndex(r=>r.me);
    const head=me>=0&&scored.length>1?`<div class="card gold" style="padding:12px 16px"><div class="row sb"><div><div class="label">Your rank</div><div class="num" style="font-size:30px">${ordinal(me+1)}</div></div><div class="muted" style="font-size:13px;text-align:right">of ${scored.length} on ${esc(st.m.l.toLowerCase())}<br>${PER_WORD[st.per]}${st.m.flat?' (not by period)':''}</div></div></div>`:'';
    const bwAsk=rel?`<div class="card"><div class="label" style="margin-bottom:6px">Your bodyweight (kg)</div><div class="row" style="gap:8px"><input class="field" id="lbbw" inputmode="decimal" placeholder="e.g. 85" value="${(settings().bodyweight||'')}" aria-label="Your bodyweight in kilograms"><button class="btn sm" data-a="lbBwSave">Save</button></div><div class="muted" style="font-size:12px;margin-top:8px">Shared with your crew only to work out this board. Leave it empty to be left off.</div></div>`:'';
    const hint=!scored.length?`<div class="muted" style="font-size:13px;text-align:center;padding:2px 8px">${rel?'Add your bodyweight above to join this board.':st.cat==='str'?'Log squat, bench press or deadlift and your best estimated lift appears here.':st.cat==='comm'?'React to or comment on a mate\u2019s session and it counts here.':'Finish a workout and your numbers appear here for the crew to see.'}</div>`:'';
    const list=`<div class="card"><div class="list">${scored.map((r,i)=>lbRowHTML(r,i,val(r),st,rel)).join('')}${none.map(r=>lbRowHTML(r,-1,0,st,rel)).join('')}</div></div>`;
    body=head+bwAsk+list+hint;
  }
  return `${pers}${cats}${mets}${body}`;
}
function rel_(r,key){return rel(r,key)}
async function lbAfter(){
  if(S.route!=='crew'||S.ui.shared||S.mode!=='cloud'||!S.crewId||S.ui.lbc!=='comm')return;
  if(S.comm.busy)return;
  if(S.comm.crew===S.crewId&&Date.now()-S.comm.ts<20000)return;
  S.comm.busy=true;const id=S.crewId;
  try{
    const ctx=lbCtx();
    const w=new Date(dnKey(ctx.start.week)+'T00:00:00').toISOString(),m=new Date(dnKey(ctx.start.month)+'T00:00:00').toISOString();
    const r=await api('GET','/api/community/'+id+'?w='+encodeURIComponent(w)+'&m='+encodeURIComponent(m));
    if(S.crewId===id){S.comm={crew:id,data:r.community||{},ts:Date.now(),busy:false};requestRender();return}
  }catch(e){S.comm.ts=Date.now()}
  S.comm.busy=false;
}
Object.assign(EXTRA_A,{
  lbp(el){S.ui.lbp=el.dataset.k;render()},
  lbc(el){S.ui.lbc=el.dataset.k;S.ui.lbm=null;render()},
  lbm(el){S.ui.lbm=el.dataset.k;render()},
  lbbw(){S.ui.lbbw=!S.ui.lbbw;render()},
  lbBwSave(){
    const v=parseFloat(String($('#lbbw').value).replace(',','.'));
    if(!(v>=25&&v<=400)){toast('Enter a bodyweight between 25 and 400 kg');return}
    setSetting({bodyweight:Math.round(v*10)/10});boardNow();toast('Saved');render();
  }
});
