/* ===== phone alerts: web push for comments, reactions and "train with" tags ===== */
const PUSH_KINDS={nComments:'c',nReactions:'r',nTags:'t',nSessions:'n'};
const pushOnK=()=>'onyx:pushon:'+S.uid;
const pushKey=()=>(window.ONYX_CONFIG||{}).VAPID_PUBLIC_KEY||'';
const pushIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const pushStandalone=()=>(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
function pushSupport(){
  if(S.mode!=='cloud'||!pushKey())return 'off';
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return pushIOS()&&!pushStandalone()?'ios':'none';
  if(pushIOS()&&!pushStandalone())return 'ios';
  if(Notification.permission==='denied')return 'denied';
  return 'ok';
}
const pushKinds=()=>Object.entries(PUSH_KINDS).filter(([k])=>wants(k)).map(([,v])=>v);
function pushB64(s){const p='='.repeat((4-s.length%4)%4),b=(s+p).replace(/-/g,'+').replace(/_/g,'/'),r=atob(b);return Uint8Array.from([...r].map(c=>c.charCodeAt(0)))}
async function pushReg(){return navigator.serviceWorker.ready}
function pushSend(sub){
  const j=sub.toJSON(),k=j.keys||{};
  return api('POST','/api/push',{endpoint:j.endpoint,p256dh:k.p256dh,auth:k.auth,kinds:pushKinds()});
}
async function pushEnable(){
  try{
    const perm=await Notification.requestPermission();
    if(perm!=='granted'){toast('Alerts are blocked. Allow notifications for ONYX in your phone settings.');render();return}
    const reg=await pushReg();
    let sub=await reg.pushManager.getSubscription();
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushB64(pushKey())});
    await pushSend(sub);
    ls.set(pushOnK(),'1');toast('Phone alerts are on');
  }catch(e){toast('Could not turn on alerts. Try again in a moment.')}
  render();
}
async function pushDisable(){
  try{
    const reg=await pushReg(),sub=await reg.pushManager.getSubscription();
    if(sub){try{await api('POST','/api/push/delete',{endpoint:sub.endpoint})}catch(e){}await sub.unsubscribe()}
  }catch(e){}
  ls.del(pushOnK());toast('Phone alerts are off');render();
}
async function pushForget(){
  if(ls.get(pushOnK())!=='1')return;
  const reg=await pushReg(),sub=await reg.pushManager.getSubscription();
  if(sub){await api('POST','/api/push/delete',{endpoint:sub.endpoint});await sub.unsubscribe()}
  ls.del(pushOnK());
}
async function pushUpdate(){
  if(ls.get(pushOnK())!=='1')return;
  try{const reg=await pushReg(),sub=await reg.pushManager.getSubscription();if(sub)await pushSend(sub)}catch(e){}
}
let pushSynced=false;
function pushAfter(){
  if(pushSynced||!S.ready||!S.uid||pushSupport()!=='ok')return;
  pushSynced=true;
  if(ls.get(pushOnK())==='1'&&Notification.permission==='granted')pushUpdate(); // keeps the phone's address fresh
}
function pushRow(){
  const st=pushSupport();if(st==='off')return '';
  const on=ls.get(pushOnK())==='1'&&st==='ok';
  const note={none:'This browser cannot send phone alerts.',ios:'On iPhone, first add ONYX to your Home Screen (Share, then Add to Home Screen), then open it from there to turn alerts on.',
    denied:'Alerts are blocked for ONYX. Allow notifications in your phone settings, then come back.',ok:on?'This phone gets an alert for comments, reactions, tags and new crew sessions, even when ONYX is closed.':'Get an alert on this phone for comments, reactions, tags and new crew sessions, even when ONYX is closed.'}[st];
  return `<div class="card gold" style="margin-bottom:12px"><div class="row sb" style="gap:12px;align-items:center"><div class="grow"><div class="t" style="font-weight:800">Phone alerts</div><div class="s muted" style="font-size:12px;margin-top:2px">${note}</div></div>${st==='ok'?`<button class="btn sm${on?' dark':''}" data-a="${on?'pushOff':'pushOn'}">${on?'Turn off':'Turn on'}</button>`:''}</div></div>`;
}
Object.assign(EXTRA_A,{pushOn(){pushEnable()},pushOff(){pushDisable()}});
