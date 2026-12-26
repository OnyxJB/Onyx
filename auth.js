/* ===== sign up, sign in, sign out, invite links ===== */
const appPath=()=>location.pathname.replace(/index\.html$/,'');
S.invite=null;S.authMode='signup';S.authShown=false;S.authDraft={name:'',email:''};
function onSignedOut(){
  if(S.authShown)return;
  renderAuth('Your session ended. Sign in again to keep syncing. Nothing was lost.');
}
async function renderAuth(msg){
  S.authShown=true;
  document.body.dataset.view='gate';
  const v=$('#view');$('.rail').style.display='none';$('#nav').style.display='none';$('.topbar').style.display='none';
  const signup=S.authMode==='signup',d=S.authDraft;
  v.innerHTML=`<div class="gate">${mark('logo')}<div class="wordmark">ONYX</div><div class="tag">Stay Massive.</div>
   ${S.invite?`<div class="invite-card" id="invbox">You have been invited to train with a crew.</div>`:''}
   <div class="seg authseg" role="tablist"><button type="button" role="tab" data-a="authMode" data-m="signup" aria-pressed="${signup}">Create account</button><button type="button" role="tab" data-a="authMode" data-m="login" aria-pressed="${!signup}">Sign in</button></div>
   <form id="authForm" class="authform" novalidate>
    ${signup?`<label class="sr" for="authName">Your name</label><input class="field" id="authName" maxlength="24" placeholder="What should we call you?" autocomplete="name" value="${esc(d.name)}">`:''}
    <label class="sr" for="authEmail">Email</label><input class="field" id="authEmail" type="email" inputmode="email" placeholder="Email" autocomplete="email" autocapitalize="off" value="${esc(d.email)}">
    <label class="sr" for="authPw">Password</label><input class="field" id="authPw" type="password" placeholder="${signup?'Password (8 or more characters)':'Password'}" autocomplete="${signup?'new-password':'current-password'}">
    <div class="autherr" id="autherr" role="alert">${esc(msg||'')}</div>
    <button class="btn big" type="submit" id="authGo">${signup?'Create account':'Sign in'}</button>
    ${signup?`<p style="font-size:12.5px">Your workouts are private to you. If you join a crew, only your name and training totals are shared with it.</p>`:''}
   </form></div>`;
  if(S.invite){
    api('GET','/api/invite/'+encodeURIComponent(S.invite)).then(i=>{const b=$('#invbox');if(b)b.innerHTML=`${i.by?`<b>${esc(i.by)}</b> invited you to join `:'You are invited to join '}<b>${esc(i.name)}</b> · ${i.members} member${i.members===1?'':'s'}`}).catch(()=>{const b=$('#invbox');if(b)b.textContent='That invite link is not valid, but you can still create an account.'});
  }
  setTimeout(()=>{const n=$(signup?'#authName':'#authEmail');if(n)n.focus()},150);
}
function keepDraft(){const n=$('#authName'),e=$('#authEmail');if(n)S.authDraft.name=n.value;if(e)S.authDraft.email=e.value}
document.addEventListener('submit',async e=>{
  if(!e.target||e.target.id!=='authForm')return;
  e.preventDefault();
  const signup=S.authMode==='signup',err=$('#autherr'),btn=$('#authGo');
  const body={email:$('#authEmail').value,password:$('#authPw').value};
  if(S.invite)body.invite=S.invite;
  if(signup){body.name=$('#authName').value;if(!cleanName(body.name)){err.textContent='Enter your name.';return}}
  if(!body.email.trim()||!body.password){err.textContent='Enter your email and password.';return}
  btn.disabled=true;err.textContent='';
  try{const r=await api('POST',signup?'/api/signup':'/api/login',body);await afterAuth(r)}
  catch(ex){err.textContent=ex.status===0?'You are offline. Connect and try again.':(ex.message||'Something went wrong.');btn.disabled=false}
});
async function afterAuth(r){
  if(S.uid&&r.user.id!==S.uid){location.assign(appPath());return}
  S.user=r.user;S.uid=r.user.id;S.crews=r.crews;S.mode='cloud';
  ls.set('onyx:lastuser',JSON.stringify({id:r.user.id,name:r.user.name}));
  if(r.joined){S.crewId=r.joined;ls.set('onyx:crew',r.joined);S.route='crew';try{history.replaceState(null,'',appPath()+'#crew')}catch(e){}S.invite=null}
  else if(S.invite){S.invite=null;try{history.replaceState(null,'',appPath())}catch(e){}}
  if(r.pending){notePending(r.pending);S.route='crew';try{history.replaceState(null,'',appPath()+'#crew')}catch(e){}}
  const wasReady=S.ready;S.authShown=false;
  if(wasReady){
    try{await Store.refresh()}catch(e){}
    Store.connect(Store.kick||(()=>{}));
    [...Store.failed].forEach(k=>{const[c,i]=k.split('/');persist(c,i)});
    render();crewLoad();
  }else startApp();
}
async function joinInviteNow(){
  const code=S.invite;S.invite=null;
  try{history.replaceState(null,'',appPath())}catch(e){}
  try{
    const r=await api('POST','/api/crews/join',{code});
    if(r.pending){S.crews=r.crews;notePending(r.name);go('crew');return}
    S.crews=r.crews;S.crewId=r.id;ls.set('onyx:crew',r.id);
    toast('You joined the crew');await crewLoad();boardNow();go('crew');
  }catch(e){toast(e.status===404?'That invite link is not valid.':(e.message||'Could not join the crew'))}
}
const AUTH_A={
 authMode(el){keepDraft();S.authMode=el.dataset.m;renderAuth()},
 async logout(){
  if(Store.failed.size||Store.queue.length){toast('Some changes are still syncing. Wait a moment and try again.');return}
  try{if(typeof pushForget==='function')await pushForget()}catch(e){}
  try{await api('POST','/api/logout')}catch(e){}
  ls.del('onyx:lastuser');location.assign(appPath());
 }
};
