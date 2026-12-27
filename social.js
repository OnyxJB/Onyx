/* ===== social layer: navigation hubs, feed-first Home, profile, pictures, reactions ===== */

/* ---------- navigation groups ---------- */
const WK_ROUTES=['history','programs','library'],PR_ROUTES=['profile','progress','account'];
const tabOf=r=>r==='workout'||WK_ROUTES.includes(r)?'history':PR_ROUTES.includes(r)?'profile':r;
function hubBar(r){
  if(S.ui.sid||S.ui.pid||S.ui.shared)return '';
  const seg=(items)=>`<div class="wrap" style="padding-bottom:0"><div class="seg" role="tablist" style="margin:6px 0 4px">${items.map(([k,l])=>`<button role="tab" data-a="nav" data-r="${k}" aria-pressed="${r===k}">${l}</button>`).join('')}</div></div>`;
  if(WK_ROUTES.includes(r)){
    const a=S.meta.active;
    return seg([['history','History'],['programs','Routines'],['library','Exercises']])+
      `<div class="wrap" style="padding:0"><button class="btn big" data-a="${a?'resume':'startSheet'}" style="margin:10px 0 0">${ic('play')}${a?'Resume workout':'Start lift'}</button></div>`;
  }
  if(PR_ROUTES.includes(r))return seg([['profile','Overview'],['progress','Progress'],['account','Settings']]);
  return '';
}

/* ---------- profile pictures ---------- */
const Av={cache:{},busy:false};
try{Av.cache=JSON.parse(ls.get('onyx:av')||'{}')||{}}catch(e){Av.cache={}}
function avSave(){try{ls.set('onyx:av',JSON.stringify(Av.cache))}catch(e){}}
function avHTML(uid,name,size,ring){
  const a=Av.cache[uid],sz=size||40,cl='av'+(ring?' ring':'');
  if(a&&a.img)return `<span class="${cl}" style="--s:${sz}px"><img alt="" src="${esc(a.img)}"></span>`;
  return `<span class="${cl}" style="--s:${sz}px" aria-hidden="true">${esc((name||'?').trim().slice(0,1).toUpperCase())}</span>`;
}
function avSync(list){
  if(S.mode!=='cloud'||!S.crewId)return;
  const need=(list||[]).some(x=>x&&x.id&&typeof x.av==='number'&&(Av.cache[x.id]?Av.cache[x.id].v:-1)!==x.av);
  if(need)avFetch();
}
async function avFetch(){
  if(Av.busy||!S.crewId)return;
  Av.busy=true;
  try{
    const have={};Object.entries(Av.cache).forEach(([k,v])=>{have[k]=v.v});
    const r=await api('GET','/api/avatars/'+S.crewId+'?have='+encodeURIComponent(JSON.stringify(have)));
    let any=false;
    Object.entries(r.avatars||{}).forEach(([id,x])=>{Av.cache[id]={v:x.v,img:x.img||null};any=true});
    if(any){avSave();if(S.ready&&(S.route==='home'||S.route==='crew'||S.route==='profile')&&!S.ui.shared)requestRender()}
  }catch(e){}
  Av.busy=false;
}
function onAvatarFile(e){
  const f=e.target.files&&e.target.files[0];if(!f)return;
  if(!/^image\//.test(f.type)){toast('Choose a photo');return}
  const fr=new FileReader();
  fr.onerror=()=>toast('That photo could not be read');
  fr.onload=()=>{
    const img=new Image();
    img.onerror=()=>toast('That photo could not be read');
    img.onload=async()=>{
      try{
        const c=document.createElement('canvas');c.width=c.height=128;
        const g=c.getContext('2d'),m=Math.min(img.width,img.height),sx=(img.width-m)/2,sy=(img.height-m)/2;
        g.fillStyle='#111';g.fillRect(0,0,128,128);g.drawImage(img,sx,sy,m,m,0,0,128,128);
        let q=0.85,d=c.toDataURL('image/jpeg',q);
        while(d.length>26000&&q>0.4){q-=0.1;d=c.toDataURL('image/jpeg',q)}
        const r=await api('POST','/api/avatar',{img:d});
        Av.cache[S.uid]={v:r.av,img:d};S.user.av=r.av;avSave();toast('Profile picture updated');render();
      }catch(err){toast(err.message||'Could not save your picture')}
    };
    img.src=fr.result;
  };
  fr.readAsDataURL(f);e.target.value='';
}

/* ---------- reactions ---------- */
const REACT=[['fire','🔥','Fire'],['beast','🦁','Beast mode'],['strong','💪','Strong'],['respect','🤝','Respect'],['pb','🏆','PB']];
function reactBar(owner,wid,rx){
  rx=rx||{};
  return `<div class="reacts" role="group" aria-label="Reactions">${REACT.map(([k,e,l])=>{const x=rx[k]||{n:0,mine:false};
    return `<button class="rx${x.mine?' on':''}" data-a="react" data-o="${esc(owner)}" data-w="${esc(wid)}" data-k="${k}" aria-pressed="${!!x.mine}" aria-label="${l}${x.n?', '+x.n:''}"><span aria-hidden="true">${e}</span>${x.n?`<b>${x.n}</b>`:`<i>${l}</i>`}</button>`}).join('')}</div>`;
}
function setReactions(owner,wid,rx){
  S.feed.items.forEach(it=>{if(it.owner===owner&&it.wid===wid)it.reactions=rx});
  S.feed.sig=JSON.stringify(S.feed.items);
  const sh=S.ui.shared;if(sh&&sh.data&&sh.data.owner===owner&&sh.data.wid===wid)sh.data.reactions=rx;
}

/* ---------- Home: the crew feed ---------- */
function postTime(b,day){
  const d=fromDay(day),t=dayKey(new Date()),y=addDays(t,-1);
  const lbl=day===t?'Today':day===y?'Yesterday':fmtDate(day);
  let tm='';
  if(b.startedAt){const x=new Date(b.startedAt);if(!(x.getHours()===12&&x.getMinutes()===0))tm=' · '+fmtTime(b.startedAt)}
  return lbl+tm;
}
function postHTML(it){
  const b=it.body||{},cardio=b.type==='cardio',sum=b.sum||{};
  const meta=cardio?cardioLine({durationSec:b.durationSec,cardio:b.cardio||{}})
    :[fmtDur(b.durationSec),`${it.exercises} exercise${it.exercises===1?'':'s'}`,`${sum.sets||0} set${(sum.sets||0)===1?'':'s'}`].join(' · ');
  const top=(b.top||[]).map(t=>`<div class="hl"><span class="ell">${esc(t.n)}</span><b class="num">${kg(t.w)} kg<span class="muted"> × ${t.r}</span></b></div>`).join('');
  const pbs=(b.pbs||[]).slice(0,3).map(p=>`<span class="chip gold pbchip">${ic('trophy')}NEW PB: ${esc(p.n)}</span>`).join('');
  const ms=(b.ms||[]).slice(0,3).map(m=>`<span class="chip gold pbchip">${ic('star')}${esc(m)}</span>`).join('');
  return `<article class="card post">
   <div class="row" style="gap:12px;align-items:center">${avHTML(it.owner,it.name,44,true)}<div class="grow" style="min-width:0"><div class="t ell" style="font-weight:800;letter-spacing:.04em;text-transform:uppercase;font-size:14px">${esc(it.name)}${it.mine?' <span class="chip gold" style="height:20px;font-size:10.5px;margin-left:4px">You</span>':''}</div><div class="muted" style="font-size:12.5px">${esc(postTime(b,it.day))}</div></div></div>
   ${b.ph?photoImg(it.owner,it.wid):''}
   <div class="pt">${cardio?'Logged ':'Completed '}${esc(b.name||'a workout')}</div>
   <div class="muted pm">${esc(meta)}</div>
   ${(b.with||[]).length?`<div class="muted" style="font-size:13px;margin-top:4px"><span style="display:inline-flex;vertical-align:-2px;margin-right:5px">${ic('crew',14)}</span>with ${esc(withText(b.with))}</div>`:''}
   ${top?`<div class="hls">${top}</div>`:''}
   ${pbs||ms?`<div class="row wrap" style="gap:6px;margin-top:10px">${pbs}${ms}</div>`:''}
   ${reactBar(it.owner,it.wid,it.reactions)}
   <div class="row" style="gap:10px;margin-top:12px"><button class="btn ghost grow sm" data-a="openShared" data-o="${esc(it.owner)}" data-w="${esc(it.wid)}">View session</button>
    <button class="btn dark sm" data-a="openShared" data-o="${esc(it.owner)}" data-w="${esc(it.wid)}" aria-label="Comments" style="min-width:64px">${ic('note')}${it.comments||0}</button></div></article>`;
}
function trainedStrip(){
  const rows=crewRows(),today=dayKey(new Date());
  if(!rows.length)return '';
  const done=rows.filter(r=>r.lastDay===today).length;
  const order=[...rows].sort((a,b)=>(b.live?2:b.lastDay===today?1:0)-(a.live?2:a.lastDay===today?1:0)||a.name.localeCompare(b.name));
  return `<div class="strip" aria-label="Who has trained today"><div class="row sb" style="margin-bottom:8px"><span class="label">Trained today</span><span class="muted" style="font-size:12px">${done} of ${rows.length}</span></div>
   <div class="strip-row">${order.map(r=>{const on=r.lastDay===today;
    return `<button class="who${on?' on':''}${r.live?' live':''}" data-a="crewOpen" data-id="${esc(r.id)}"><span class="avw">${avHTML(r.id,r.name,46,on)}${on?`<i class="tick">${ic('check')}</i>`:''}</span><span class="wn ell">${esc(r.me?'You':r.name.split(' ')[0])}</span></button>`}).join('')}</div></div>`;
}
function startCard(){
  const a=S.meta.active,plan=todayPlan();
  if(a)return `<div class="card gold"><div class="label">In progress</div><h3 style="margin:6px 0 12px">${esc(a.name)}</h3><button class="btn big" data-a="resume">${ic('play')}Resume workout</button></div>`;
  const next=plan&&plan.day&&!plan.doneToday.length?plan:null;
  return `<div class="stack" style="gap:10px"><button class="btn big" data-a="startSheet">${ic('play')}Start lift</button>
   <div class="row" style="gap:8px"><button class="btn dark grow sm" data-a="pastSheet">${ic('plus')}Past workout</button><button class="btn dark grow sm" data-a="cardioSheet">${ic('plus')}Cardio</button><button class="btn dark grow sm" data-a="pilatesSheet">${ic('plus')}Pilates</button></div></div>`;
}
function feedBody(){
  if(!S.crews.length){
    return pendingCard()+`<div class="card gold"><h3 style="margin-bottom:6px">Train with your mates</h3><div class="muted" style="font-size:13.5px;margin-bottom:14px">Create a crew or join one with an invite link. Then every finished workout shows up here, so you can see what everyone is lifting.</div>
     <div class="row" style="gap:8px"><button class="btn grow" data-a="nav" data-r="crew">Create or join a crew</button></div></div>`;
  }
  const f=S.feed,items=f.id===S.crewId?f.items:[];
  const sharing=shareWanted()?'':`<div class="card gold"><h3 style="margin-bottom:6px">Your workouts are not shared</h3><div class="muted" style="font-size:13px;margin-bottom:12px">Turn sharing on so your mates can see your sessions in the feed.</div><button class="btn sm" data-a="shareSet" data-v="1">Share my workouts</button></div>`;
  const newer=S.act.items.filter(x=>!S.act.seen||x.at>S.act.seen);
  const act=newer.length?`<div class="card"><div class="label" style="margin-bottom:4px">New comments on your sessions</div><div class="list">${newer.slice(0,3).map(x=>`<button class="li" data-a="openOwn" data-w="${esc(x.wid)}"><div class="pbmark">${ic('note')}</div><div class="grow"><div class="t ell">${esc(x.name)} on ${esc(x.title||'your session')}</div><div class="s ell">${esc(x.text)}</div></div></button>`).join('')}</div></div>`:'';
  let list;
  if(f.state==='idle'||(f.id!==S.crewId&&f.state!=='error'&&f.state!=='offline'))list=`<div class="card empty"><div>Loading the feed…</div></div>`;
  else if(f.state==='offline')list=`<div class="card empty"><div>You are offline. The feed loads when you are back online.</div></div>`;
  else if(f.state==='error')list=`<div class="card empty"><div>The feed could not be loaded. Your own data is safe. Try again in a moment.</div></div>`;
  else if(!items.length)list=`<div class="card empty"><h3>Nothing posted yet</h3><div>Finish a workout and it appears here for your crew. When your mates finish theirs, you will see their lifts too.</div></div>`;
  else list=items.map(postHTML).join('')+(f.more?`<button class="btn dark" data-a="feedMore">Show earlier sessions</button>`:'');
  return sharing+act+list;
}
function vHome(){
  if(S.ui.shared)return vShared();
  const crew=curCrew(),dateStr=new Date().toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long'});
  const pills=S.crews.length>1?`<div class="chips">${S.crews.map(c=>`<button class="pill" data-a="selectCrew" data-id="${esc(c.id)}" aria-pressed="${c.id===S.crewId}">${esc(c.name)}</button>`).join('')}</div>`:'';
  return `<div class="wrap"><div class="hero"><div class="date">${esc(dateStr)}</div><h1>${esc(crew?crew.name:('Hey '+((profile().name||'').split(' ')[0]||'there')))}</h1></div>
   <div class="grid2"><div class="stack">${startCard()}${trainedStrip()}</div><div class="stack">${pills}${recapCard()}${homeChal()}${feedBody()}</div></div></div>`;
}

/* ---------- Profile ---------- */
function vProfile(){
  const d=D(),strip=weekStrip(),a=S.meta.active,name=profile().name||'You';
  const mk=dayKey(new Date()).slice(0,7),month=d.sessions.filter(w=>w.day.slice(0,7)===mk).length;
  const evs=d.events.filter(e=>!e.baseline).slice(0,5),recent=[...d.sessions].reverse().slice(0,3);
  const cloud=S.mode==='cloud';
  return `<div class="wrap"><div class="stack">
   <div class="card prof"><div class="avbig">${avHTML(S.uid,name,84,true)}${cloud?`<label class="avedit" aria-label="Change profile picture">${ic('edit')}<input type="file" id="avfile" accept="image/*" hidden></label>`:''}</div>
    <h1 style="font-size:34px;margin:10px 0 2px">${esc(name)}</h1><div class="muted">${d.sessions.length} workout${d.sessions.length===1?'':'s'} logged</div>
    ${cloud&&Av.cache[S.uid]&&Av.cache[S.uid].img?`<button class="link" style="margin-top:8px" data-a="avRemove">Remove picture</button>`:''}</div>
   <div class="stats" style="grid-template-columns:repeat(2,1fr)">
    <div class="card stat"><div class="num">${strip.count}<span style="font-size:22px;color:var(--muted)">/${strip.target}</span></div><div class="label">This week</div></div>
    <div class="card stat"><div class="num">${month}</div><div class="label">This month</div></div>
    <div class="card stat"><div class="num">${streakWeeks()}</div><div class="label">Week streak</div></div>
    <div class="card stat"><div class="num" style="font-size:30px">${fmtVol(d.sessions.reduce((t,w)=>t+sessionStats(w).vol,0))}</div><div class="label">Kg lifted</div></div></div>
   ${achCard()}
   <div class="card"><div class="row sb"><div class="label">Training week</div><span class="muted" style="font-size:12px">Rest days are part of the plan</span></div>
    <div class="weekdots">${strip.days.map(x=>`<div class="wd ${x.st}${x.isToday?' today':''}"><b>${x.st==='done'?ic('check'):''}</b>${DOW[x.i][0]}</div>`).join('')}</div></div>
   <div class="card"><div class="sec-h" style="margin:0 0 4px"><h2 style="font-size:22px">Personal bests</h2><button data-a="nav" data-r="progress" data-t="pbs">All</button></div>
    ${evs.length?`<div class="list">${evs.map(e=>`<button class="li" data-a="openEx" data-id="${esc(e.exId)}"><div class="pbmark">${ic('trophy')}</div><div class="grow"><div class="t ell">${esc(exInfo(e.exId).name)}</div><div class="s">${pbText(e)} · ${fmtDateShort(e.date)}</div></div><div class="r num" style="font-size:19px">${pbDelta(e)}</div></button>`).join('')}</div>`
    :`<div class="empty" style="padding:16px 8px"><div>Beat a previous session and your personal bests appear here in gold.</div></div>`}</div>
   <div class="card"><div class="sec-h" style="margin:0 0 4px"><h2 style="font-size:22px">Recent sessions</h2><button data-a="nav" data-r="history">History</button></div>
    ${recent.length?`<div class="list">${recent.map(w=>sessionRow(w)).join('')}</div>`:`<div class="empty" style="padding:16px 8px">Your finished sessions are listed here.</div>`}</div>
  </div></div>`;
}

/* ---------- one-time sharing notice ---------- */
function shareNotice(){
  if(S.mode!=='cloud'||!S.ready||!S.crews.length||settings().shareNotice||Share.noticed||$('#sheetRoot').firstChild||S.meta.active)return;
  Share.noticed=true;
  const on=shareWanted();
  const sh=openSheet(`<h2>${on?'Your workouts are shared with your crew':'Sharing is off'}</h2>
   <div class="muted" style="margin:-4px 0 16px;font-size:14px;line-height:1.5">${on
     ?'Finished workouts now appear in your crew feed, so your mates can see what you trained and how heavy you lifted, react and comment. Session notes are never shared. You can mark any workout Private when you save it, or turn sharing off in Profile, Settings.'
     :'Your workouts are not shared with your crew. You can turn sharing on in Profile, Settings.'}</div>
   <div class="stack"><button class="btn big" id="shok">Got it</button>${on?`<button class="btn dark" id="shoff">Turn sharing off</button>`:''}</div>`);
  const done=()=>{setSetting({shareNotice:1});closeSheet()};
  $('#shok',sh).onclick=done;
  const off=$('#shoff',sh);if(off)off.onclick=()=>{done();EXTRA_A.shareSet({dataset:{v:'0'}})};
}

Object.assign(EXTRA_A,{
  async react(el){
    const o=el.dataset.o,w=el.dataset.w,k=el.dataset.k;
    const cur=(S.feed.items.find(i=>i.owner===o&&i.wid===w)||{}).reactions||(S.ui.shared&&S.ui.shared.data&&S.ui.shared.data.wid===w?S.ui.shared.data.reactions:{})||{};
    const prev=JSON.parse(JSON.stringify(cur)),next=JSON.parse(JSON.stringify(cur)),x=next[k]||{n:0,mine:false};
    x.mine=!x.mine;x.n=Math.max(0,x.n+(x.mine?1:-1));if(x.n)next[k]=x;else delete next[k];
    setReactions(o,w,next);render();
    try{const r=await api('POST','/api/react',{owner:o,wid:w,kind:k});setReactions(o,w,r.reactions);render()}
    catch(e){setReactions(o,w,prev);render();toast(e.message||'Could not save that reaction')}
  },
  async feedMore(){
    const f=S.feed;if(!f.items.length)return;
    const last=f.items[f.items.length-1];
    try{
      const r=await api('GET','/api/feed/'+S.crewId+'?before='+encodeURIComponent(addDays(last.day,1)));
      const have=new Set(f.items.map(i=>i.owner+'/'+i.wid)),add=r.items.filter(i=>!have.has(i.owner+'/'+i.wid));
      f.items=f.items.concat(add);f.more=add.length>=5;f.sig=JSON.stringify(f.items);render();
    }catch(e){toast(e.message||'Could not load more')}
  },
  async avRemove(){
    try{await api('POST','/api/avatar',{img:''});Av.cache[S.uid]={v:0,img:null};avSave();render();toast('Picture removed')}
    catch(e){toast(e.message||'Could not remove your picture')}
  }
});
