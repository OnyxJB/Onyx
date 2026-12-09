/* ===== charts: hand-drawn SVG, sized to the real container width ===== */
const CH={};
function chartBox(id,spec,h=200){CH[id]=spec;return `<div class="chart" data-chart="${id}" style="height:${h}px"></div>`}
function niceStep(span,n){const raw=span/n,mag=Math.pow(10,Math.floor(Math.log10(raw||1))),nm=raw/mag;return (nm<1.5?1:nm<3?2:nm<7?5:10)*mag}
function yScale(min,max,n=4,zero=false){
  if(zero)min=0;
  if(min===max){const p=Math.max(Math.abs(max)*.1,1);min-=p;max+=p}
  else if(!zero){const p=(max-min)*.12;min-=p;max+=p}
  const step=niceStep(max-min,n),lo=zero?0:Math.floor(min/step)*step,hi=Math.ceil(max/step)*step;
  const ticks=[];for(let v=lo;v<=hi+step*.001;v+=step)ticks.push(Math.round(v*1000)/1000);
  return {lo,hi,ticks};
}
function shortNum(v){const a=Math.abs(v);if(a>=1e6)return fmtNum(v/1e6,1)+'M';if(a>=1e4)return fmtNum(v/1e3,0)+'k';if(a>=1e3)return fmtNum(v/1e3,1)+'k';return fmtNum(v,v%1?1:0)}

function lineSVG(spec,W,H){
  const pts=spec.pts;
  const m={l:Math.max(34,String(shortNum(Math.max(...pts.map(p=>Math.abs(p.y))))).length*7+16),r:18,t:14,b:26};
  const iw=W-m.l-m.r,ih=H-m.t-m.b;
  const t0=Math.min(...pts.map(p=>p.t)),t1=Math.max(...pts.map(p=>p.t));
  const tr=t1===t0?86400000*2:t1-t0,tx=t1===t0?t0-86400000:t0;
  const ys=yScale(Math.min(...pts.map(p=>p.y)),Math.max(...pts.map(p=>p.y)),4,!!spec.zero);
  const X=t=>m.l+(t-tx)/tr*iw,Y=v=>m.t+(1-(v-ys.lo)/(ys.hi-ys.lo))*ih;
  const id='g'+Math.random().toString(36).slice(2,7);
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.label||'chart')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D4AF37" stop-opacity=".32"/><stop offset="1" stop-color="#D4AF37" stop-opacity="0"/></linearGradient>
  <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b8922a"/><stop offset="1" stop-color="#E5C76B"/></linearGradient></defs>`;
  ys.ticks.forEach(v=>{const y=Y(v);s+=`<line class="grid" x1="${m.l}" x2="${W-m.r}" y1="${y}" y2="${y}"/><text x="${m.l-8}" y="${y+4}" text-anchor="end">${shortNum(v)}</text>`});
  s+=`<line class="axis" x1="${m.l}" x2="${W-m.r}" y1="${m.t+ih}" y2="${m.t+ih}"/>`;
  const long=(t1-t0)>400*86400000;
  const nt=Math.min(4,Math.max(1,pts.length>1?3:0));
  if(pts.length>1)for(let i=0;i<=nt;i++){
    const t=t0+(t1-t0)*i/nt,x=X(t),d=new Date(t);
    const lbl=long?d.toLocaleDateString('en-AU',{month:'short',year:'2-digit'}):d.toLocaleDateString('en-AU',{day:'numeric',month:'short'});
    s+=`<text x="${x}" y="${H-6}" text-anchor="${i===0?'start':i===nt?'end':'middle'}">${lbl}</text>`;
  } else {const d=new Date(t0);s+=`<text x="${X(t0)}" y="${H-6}" text-anchor="middle">${d.toLocaleDateString('en-AU',{day:'numeric',month:'short'})}</text>`}
  const P=pts.map(p=>({x:X(p.t),y:Y(p.y),p}));
  if(P.length>1){
    const d=P.map((q,i)=>(i?'L':'M')+q.x.toFixed(1)+' '+q.y.toFixed(1)).join(' ');
    s+=`<path d="${d} L${P[P.length-1].x.toFixed(1)} ${m.t+ih} L${P[0].x.toFixed(1)} ${m.t+ih} Z" fill="url(#${id})"/>`;
    s+=`<path d="${d}" fill="none" stroke="url(#${id}s)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  const dense=P.length>45;
  P.forEach((q,i)=>{
    const last=i===P.length-1;
    if(q.p.pb)s+=`<circle cx="${q.x}" cy="${q.y}" r="5.5" fill="#E5C76B" stroke="#050505" stroke-width="2"/><circle cx="${q.x}" cy="${q.y}" r="8.5" fill="none" stroke="rgba(229,199,107,.45)"/>`;
    else if(!dense||last)s+=`<circle cx="${q.x}" cy="${q.y}" r="${last?4.5:3}" fill="#D4AF37" stroke="#050505" stroke-width="2"/>`;
  });
  if(P.length){const q=P[P.length-1];s+=`<text x="${Math.min(q.x,W-m.r)}" y="${q.y-12}" text-anchor="${q.x>W-60?'end':'middle'}" style="fill:#E5C76B;font-weight:700;font-size:12px">${spec.fmt?spec.fmt(q.p.y):q.p.y}</text>`}
  s+=`<line class="xh" x1="0" x2="0" y1="${m.t}" y2="${m.t+ih}" stroke="rgba(229,199,107,.5)" stroke-dasharray="3 3" style="display:none"/><circle class="xc" r="6" fill="#E5C76B" stroke="#050505" stroke-width="2" style="display:none"/></svg>`;
  return {svg:s,P,top:m.t,bot:m.t+ih};
}
function barSVG(spec,W,H){
  const bars=spec.bars,max=Math.max(...bars.map(b=>b.v),0);
  const ys=yScale(0,max||1,4,true);
  const m={l:String(shortNum(ys.hi)).length*7+18,r:8,t:12,b:26};
  const iw=W-m.l-m.r,ih=H-m.t-m.b,band=iw/bars.length,bw=Math.max(4,Math.min(28,band*.62));
  const Y=v=>m.t+(1-v/ys.hi)*ih;
  const id='b'+Math.random().toString(36).slice(2,7);
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.label||'chart')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E5C76B"/><stop offset="1" stop-color="#a98521"/></linearGradient></defs>`;
  ys.ticks.forEach(v=>{const y=Y(v);s+=`<line class="grid" x1="${m.l}" x2="${W-m.r}" y1="${y}" y2="${y}"/><text x="${m.l-8}" y="${y+4}" text-anchor="end">${shortNum(v)}</text>`});
  const every=Math.ceil(bars.length/Math.max(2,Math.floor(iw/46)));
  const P=[];
  bars.forEach((b,i)=>{
    const cx=m.l+band*(i+.5),h=Math.max(b.v>0?3:0,(b.v/ys.hi)*ih),x=cx-bw/2,y=m.t+ih-h,last=i===bars.length-1;
    if(b.v>0){const r=Math.min(4,bw/2,h);s+=`<path d="M${x} ${m.t+ih}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+bw-r}Q${x+bw} ${y} ${x+bw} ${y+r}V${m.t+ih}Z" fill="${last?'url(#'+id+')':'rgba(212,175,55,.5)'}"/>`}
    if(i%every===0||last&&every===1)s+=`<text x="${cx}" y="${H-6}" text-anchor="middle">${esc(b.label)}</text>`;
    P.push({x:cx,y:y,p:b});
  });
  s+=`<line class="axis" x1="${m.l}" x2="${W-m.r}" y1="${m.t+ih}" y2="${m.t+ih}"/><line class="xh" x1="0" x2="0" y1="${m.t}" y2="${m.t+ih}" stroke="rgba(229,199,107,.35)" style="display:none"/></svg>`;
  return {svg:s,P,top:m.t,bot:m.t+ih};
}
function drawCharts(root=document){
  $$('.chart[data-chart]',root).forEach(el=>{
    const spec=CH[el.dataset.chart];if(!spec)return;
    const W=Math.floor(el.clientWidth),H=Math.floor(el.clientHeight);if(W<40)return;
    const empty=spec.type==='bar'?!spec.bars.some(b=>b.v>0):!spec.pts.length;
    if(empty){el.innerHTML=`<div class="chart-empty">${esc(spec.empty||'Log a few sessions to see this chart.')}</div>`;return}
    const r=spec.type==='bar'?barSVG(spec,W,H):lineSVG(spec,W,H);
    el.innerHTML=r.svg+'<div class="tip" hidden></div>';
    const tip=$('.tip',el),xh=$('.xh',el),xc=$('.xc',el);
    const move=e=>{
      const rect=el.getBoundingClientRect(),px=e.clientX-rect.left;
      let best=r.P[0];r.P.forEach(q=>{if(Math.abs(q.x-px)<Math.abs(best.x-px))best=q});
      xh.setAttribute('x1',best.x);xh.setAttribute('x2',best.x);xh.style.display='';
      if(xc){xc.setAttribute('cx',best.x);xc.setAttribute('cy',best.y);xc.style.display=''}
      tip.hidden=false;tip.innerHTML=spec.tip?spec.tip(best.p):`<b>${best.p.y}</b>`;
      tip.style.left=Math.max(60,Math.min(W-60,best.x))+'px';tip.style.top=best.y+'px';
    };
    const leave=()=>{tip.hidden=true;xh.style.display='none';if(xc)xc.style.display='none'};
    el.onpointermove=move;el.onpointerdown=move;el.onpointerleave=leave;
  });
}
window.addEventListener('resize',debounce(()=>drawCharts(),150));

/* helpers that build specs */
function lineSpec(pts,fmt,label,tipFn,opts={}){return {type:'line',pts,fmt,label,zero:!!opts.zero,empty:opts.empty,
  tip:p=>`<b>${fmt?fmt(p.y):p.y}</b><span>${esc(p.label||'')}${p.sub?' · '+esc(p.sub):''}</span>${p.pb?'<br><span class="gold">Personal best</span>':''}`}}
function barSpec(bars,fmt,label){return {type:'bar',bars,label,tip:b=>`<b>${fmt(b.v)}</b><span>${esc(b.full||b.label)}</span>`}}
