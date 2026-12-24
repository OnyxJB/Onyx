/* ===== session photos: a gym selfie or a picture of the gym, shared with the crew on a session ===== */
const Ph=new Map(); // "owner:wid" -> {img} | {busy} | {fail,n}
const phKey=(o,w)=>o+':'+w;
const phQK=()=>'onyx:phq:'+S.uid;
const phQueue=()=>jget(phQK(),{});
const phQSave=q=>{try{ls.set(phQK(),JSON.stringify(q))}catch(e){}};

function photoFromFile(file){
  return new Promise((ok,bad)=>{
    if(!file||!/^image\//.test(file.type)){bad(new Error('Choose a photo'));return}
    const fr=new FileReader();
    fr.onerror=()=>bad(new Error('That photo could not be read'));
    fr.onload=()=>{
      const img=new Image();
      img.onerror=()=>bad(new Error('That photo could not be read'));
      img.onload=()=>{
        let max=900,d;
        for(let tries=0;tries<4;tries++){
          const sc=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');
          c.width=Math.max(1,Math.round(img.width*sc));c.height=Math.max(1,Math.round(img.height*sc));
          const g=c.getContext('2d');g.fillStyle='#111';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
          let q=0.82;d=c.toDataURL('image/jpeg',q);
          while(d.length>110000&&q>0.4){q-=0.1;d=c.toDataURL('image/jpeg',q)}
          if(d.length<=110000)break;
          max=Math.round(max*0.75);
        }
        d.length<=130000?ok(d):bad(new Error('That photo is too big. Try another one.'));
      };
      img.src=fr.result;
    };
    fr.readAsDataURL(file);
  });
}

/* the optional photo box inside the finish, cardio and pilates sheets */
function photoField(){
  if(S.mode!=='cloud')return '';
  return `<div class="stack" style="gap:8px;margin-top:12px"><span class="label">Photo (optional)</span><div id="phbox"></div></div>`;
}
const phActK=()=>'onyx:phact:'+S.uid;
function phActLoad(){return ls.get(phActK())||null}
function phActSave(){if(S.ui.pphoto)ls.set(phActK(),S.ui.pphoto);else ls.del(phActK())}
function phActClear(){ls.del(phActK());S.ui.pphoto=null}
function photoMount(sh,opt){
  const box=sh&&$('#phbox',sh);if(!box)return;
  const keep=opt&&opt.act;
  const paint=()=>{
    if(keep)phActSave();
    box.innerHTML=S.ui.pphoto
      ?`<div class="row" style="gap:12px;align-items:center"><img alt="Your photo" src="${esc(S.ui.pphoto)}" style="width:84px;height:84px;object-fit:cover;border-radius:12px;border:1px solid var(--line-gold)"><div class="stack" style="gap:6px"><span class="muted" style="font-size:12.5px">Shared with your crew on this session.</span><button class="link" id="phclr" style="text-align:left">Remove photo</button></div></div>`
      :`<label class="phadd" style="cursor:pointer">${ic('plus')}Add a gym selfie or photo<input type="file" id="phfile" accept="image/*" hidden></label>`;
    const f=$('#phfile',box);
    if(f)f.onchange=async e=>{const file=e.target.files&&e.target.files[0];e.target.value='';
      try{S.ui.pphoto=await photoFromFile(file);paint()}catch(err){toast(err.message||'Could not use that photo')}};
    const c=$('#phclr',box);if(c)c.onclick=()=>{S.ui.pphoto=null;paint()};
  };
  paint();
}

/* attach a photo to a saved session, upload it when we can */
function photoAttach(wid,img){
  const w=S.workouts[wid];if(!w||!img||S.mode!=='cloud')return;
  Ph.set(phKey(S.uid,wid),{img});
  const q=phQueue();q[wid]=img;
  const keys=Object.keys(q);while(keys.length>4)delete q[keys.shift()];
  phQSave(q);
  put('workouts',{...w,photo:true});
  photoFlush();
}
function takePending(wid){const img=S.ui.pphoto;S.ui.pphoto=null;if(img&&wid)photoAttach(wid,img)}
let phFlushing=false,phLast=0;
async function photoFlush(){
  if(phFlushing||S.mode!=='cloud'||!S.uid)return;
  const q=phQueue(),ids=Object.keys(q);if(!ids.length)return;
  phFlushing=true;
  for(const wid of ids){
    try{
      await api('POST','/api/photo',{wid,img:q[wid]});
      const c=phQueue();delete c[wid];phQSave(c);
    }catch(e){
      if(e&&e.status>=400&&e.status<500&&e.status!==401&&e.status!==429){const c=phQueue();delete c[wid];phQSave(c);toast(e.status===413?'That photo is too big to upload.':'A photo could not be saved.')}
      else break;
    }
  }
  phFlushing=false;
}
function photoRemove(wid){
  const w=S.workouts[wid];if(!w)return;
  put('workouts',{...w,photo:false});
  Ph.delete(phKey(S.uid,wid));const q=phQueue();delete q[wid];phQSave(q);
  api('POST','/api/photo/delete',{wid}).catch(()=>{});
}

/* showing photos */
function photoImg(o,wid){
  const k=phKey(o,wid);let e=Ph.get(k);
  if(!e&&o===S.uid){const q=phQueue();if(q[wid]){e={img:q[wid]};Ph.set(k,e)}}
  if(e&&e.img)return `<button class="phimg" data-a="photoBig" data-o="${esc(o)}" data-w="${esc(wid)}" aria-label="Open photo"><img alt="Session photo" src="${esc(e.img)}"></button>`;
  if(!e||(e.fail&&Date.now()-e.fail>15000&&e.n<4))photoFetch(o,wid);
  return e&&e.fail&&e.n>=4?'':`<div class="phimg load"></div>`;
}
async function photoFetch(o,wid){
  const k=phKey(o,wid),prev=Ph.get(k),n=(prev&&prev.n)||0;
  if(prev&&prev.busy)return;
  Ph.set(k,{busy:1,n});
  try{const r=await api('GET','/api/photo/'+encodeURIComponent(o)+'/'+encodeURIComponent(wid));Ph.set(k,{img:r.img});requestRender()}
  catch(e){Ph.set(k,{fail:Date.now(),n:n+1});setTimeout(requestRender,16000)}
}
function photoBlock(w){
  if(S.mode!=='cloud'||w.sample)return '';
  const note=w.private?'Only you can see this photo.':'Your crew can see this photo and react or comment on the session.';
  if(w.photo)return `<div class="card" style="padding:12px">${photoImg(S.uid,w.id)}<div class="muted" style="font-size:12px;margin:8px 2px">${note}</div>
   <div class="row" style="gap:8px"><label class="btn ghost grow sm" style="cursor:pointer">Change photo<input type="file" accept="image/*" hidden data-phw="${esc(w.id)}"></label><button class="btn ghost grow sm" data-a="phRemove" data-id="${esc(w.id)}">Remove</button></div></div>`;
  return `<label class="card phadd" style="cursor:pointer">${ic('plus')}Add a photo<input type="file" accept="image/*" hidden data-phw="${esc(w.id)}"></label>`;
}
function photoBind(){
  if(S.route==='workout'&&S.meta.active&&!document.querySelector('.sheet')){
    const bx=$('#phbox');if(bx&&!bx.dataset.m){bx.dataset.m='1';if(!S.ui.pphoto)S.ui.pphoto=phActLoad();photoMount(document,{act:true})}
  }
  $$('input[data-phw]').forEach(i=>{
    if(i.onchange)return;
    i.onchange=async e=>{
      const file=e.target.files&&e.target.files[0];e.target.value='';
      try{const img=await photoFromFile(file);photoAttach(i.dataset.phw,img);toast('Photo added');render()}
      catch(err){toast(err.message||'Could not use that photo')}
    };
  });
  if(Date.now()-phLast>15000){phLast=Date.now();photoFlush()}
}
Object.assign(EXTRA_A,{
  photoBig(el){
    const e=Ph.get(phKey(el.dataset.o,el.dataset.w));if(!e||!e.img)return;
    openSheet(`<img alt="Session photo" src="${esc(e.img)}" style="width:100%;border-radius:14px;display:block"><div class="foot"><button class="btn ghost" data-a="closeSheet">Close</button></div>`);
  },
  phRemove(el){photoRemove(el.dataset.id);render()}
});
