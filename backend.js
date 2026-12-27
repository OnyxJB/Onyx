/* ===== backend: talks to Supabase (accounts, your private data, crews) =====
   The rest of the app calls api('GET', '/api/me') and friends. This file turns those calls into
   Supabase requests, so the screens do not need to know where the data lives.
   Your keys live in config.js. The public key is meant to be visible; the database functions
   check who is signed in before they return anything. */
const SB={
  url:String((window.ONYX_CONFIG||{}).SUPABASE_URL||'').trim().replace(/\/+$/,''),
  key:String((window.ONYX_CONFIG||{}).SUPABASE_ANON_KEY||'').trim(),
  sess:null,refreshing:null
};
SB.ok=/^https?:\/\//.test(SB.url)&&SB.key.length>20&&!/YOUR_/i.test(SB.url+SB.key);
const SB_KEY='onyx:sb';
try{SB.sess=JSON.parse(ls.get(SB_KEY)||'null')}catch(e){SB.sess=null}
function sbSave(s){SB.sess=s;if(s)ls.set(SB_KEY,JSON.stringify(s));else ls.del(SB_KEY)}

function sbErr(status,data,fallback){
  const d=data||{};
  const code=d.error_code||d.code&&String(d.code)||d.error||'';
  const raw=d.msg||d.message||d.error_description||'';
  const e=new Error(raw||fallback||('HTTP '+status));
  e.status=status;e.code=String(code);e.raw=String(raw);
  return e;
}
const sbOffline=()=>{const e=new Error('offline');e.status=0;e.code='offline';return e};
function sbNetwork(ok){
  if(ok===false){if(S.online!==false){S.online=false;if(typeof setSync==='function')setSync(S.sync)}}
  else if(S.online===false){S.online=true;if(typeof setSync==='function')setSync(S.sync)}
}

/* one HTTP call. auth: true sends the signed-in token, false sends only the public key */
async function sbHttp(path,{method='GET',body,auth=true}={}){
  const h={apikey:SB.key,'Content-Type':'application/json'};
  if(auth){const t=await sbToken();if(t)h.Authorization='Bearer '+t}
  let r;
  try{r=await fetch(SB.url+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)})}
  catch(e){sbNetwork(false);throw sbOffline()}
  sbNetwork(true);
  let data=null;try{const t=await r.text();data=t?JSON.parse(t):null}catch(e){}
  if(!r.ok)throw sbErr(r.status,data);
  return data;
}

/* tokens last about an hour. Refresh a minute early, and only one refresh at a time */
async function sbToken(){
  const s=SB.sess;if(!s)return null;
  if(s.expires_at&&s.expires_at*1000-Date.now()>60000)return s.access_token;
  await sbRefresh();
  return SB.sess?SB.sess.access_token:null;
}
async function sbRefresh(){
  if(SB.refreshing)return SB.refreshing;
  const s=SB.sess;if(!s||!s.refresh_token)return;
  SB.refreshing=(async()=>{
    let r;
    try{r=await fetch(SB.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:SB.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:s.refresh_token})})}
    catch(e){sbNetwork(false);throw sbOffline()}
    sbNetwork(true);
    let d=null;try{d=await r.json()}catch(e){}
    if(r.ok&&d&&d.access_token){sbSession(d);return}
    if(r.status>=500||r.status===429)throw sbErr(r.status,d,'Could not refresh the sign-in');
    sbSave(null); // the refresh token was rejected: this device is signed out
    throw sbErr(401,d,'signed_out');
  })();
  try{await SB.refreshing}finally{SB.refreshing=null}
}
function sbSession(d){
  const exp=d.expires_at||Math.floor(Date.now()/1000)+(d.expires_in||3600);
  sbSave({access_token:d.access_token,refresh_token:d.refresh_token,expires_at:exp,user:d.user||(SB.sess&&SB.sess.user)||null});
}

/* friendly text for the errors people can actually fix */
const FRIENDLY={
  user_already_exists:'That email already has an account. Sign in instead.',
  email_exists:'That email already has an account. Sign in instead.',
  invalid_credentials:'Email or password is incorrect.',
  email_address_invalid:'Enter a valid email address.',
  validation_failed:'Enter a valid email address.',
  weak_password:'Use a stronger password of at least 8 characters.',
  same_password:'Choose a password you have not used on this account.',
  over_request_rate_limit:'Too many attempts. Wait a few minutes and try again.',
  over_email_send_rate_limit:'Too many attempts. Wait a few minutes and try again.',
  signup_disabled:'Sign-ups are turned off for this app.',
  email_not_confirmed:'This account needs its email confirmed. See the setup guide: turn off "Confirm email" in Supabase.'
};
function friendly(e,ctx){
  if(e.status===0)return e;
  const k=e.code||'',raw=e.raw||'';
  let m=FRIENDLY[k];
  if(!m&&/already registered/i.test(raw))m=FRIENDLY.user_already_exists;
  if(!m&&/invalid login/i.test(raw))m=FRIENDLY.invalid_credentials;
  if(!m&&e.status===429)m='Too many attempts. Wait a few minutes and try again.';
  if(!m){
    const t=raw||k; // short tokens raised by the database functions
    if(t==='name')m=ctx==='crew'?'Give your crew a name.':'Name cannot be empty.';
    else if(t==='limit')m='You can own up to 10 crews.';
    else if(t==='full')m='That crew is full.';
    else if(t==='not_found'&&ctx==='join')m='That invite code was not found. Check it and try again.';
    else if(t==='not_found')m='Not found.';
    else if(t==='forbidden')m='Only the crew owner can do that.';
    else if(t==='too_large')m='That entry is too large to save.';
    else if(t==='slow_down')m='Slow down a little, then try again.';
    else if(e.status>=500)m='The server had a problem. Try again in a moment.';
  }
  if(m){e.message=m}
  else if(e.status>=400&&!/\s/.test(e.message))e.message='Something went wrong. Try again.';
  return e;
}

/* call a database function */
async function sbRpc(fn,args,{auth=true,ctx}={}){
  try{return await sbHttp('/rest/v1/rpc/'+fn,{method:'POST',body:args||{},auth})}
  catch(e){
    if(auth&&e.status===401&&e.status!==0&&SB.sess&&!e.retried){
      // an expired token: refresh once and try again
      e.retried=true;
      try{await sbRefresh();return await sbHttp('/rest/v1/rpc/'+fn,{method:'POST',body:args||{},auth})}
      catch(e2){throw friendly(e2,ctx)}
    }
    throw friendly(e,ctx);
  }
}

/* ---- accounts ---- */
async function sbSignup(b){
  const name=cleanName(b.name),email=String(b.email||'').trim().toLowerCase(),pw=String(b.password||'');
  if(!name)throw Object.assign(new Error('Enter your name.'),{status:400,code:'name'});
  if(!/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(email))throw Object.assign(new Error('Enter a valid email address.'),{status:400,code:'email'});
  if(pw.length<8||pw.length>200)throw Object.assign(new Error('Use a password of at least 8 characters.'),{status:400,code:'password'});
  let d;
  try{d=await sbHttp('/auth/v1/signup',{method:'POST',auth:false,body:{email,password:pw,data:{name}}})}
  catch(e){throw friendly(e)}
  if(!d||!d.access_token){
    throw Object.assign(new Error('Sign-up worked but the app is set to confirm emails first. Turn off "Confirm email" in Supabase (see the setup guide).'),{status:400,code:'confirm_email'});
  }
  sbSession(d);
  return sbFinishLogin(b.invite,name);
}
async function sbLogin(b){
  const email=String(b.email||'').trim().toLowerCase(),pw=String(b.password||'');
  let d;
  try{d=await sbHttp('/auth/v1/token?grant_type=password',{method:'POST',auth:false,body:{email,password:pw}})}
  catch(e){throw friendly(e)}
  sbSession(d);
  return sbFinishLogin(b.invite);
}
async function sbFinishLogin(invite,name){
  if(name){try{await sbRpc('set_profile',{p_name:name})}catch(e){}}
  let joined=null;
  let pending=null;
  if(invite){try{const j=await sbRpc('join_crew',{p_code:invite},{ctx:'join'});joined=j.id||null;if(j.pending)pending=j.name||'the crew'}catch(e){}}
  const me=await sbRpc('me');
  return {user:me.user,crews:me.crews,joined,pending};
}
async function sbPassword(b){
  const cur=String(b.current||''),pw=String(b.password||'');
  const u=SB.sess&&SB.sess.user;
  if(!u||!u.email)throw Object.assign(new Error('Sign in again first.'),{status:401});
  if(pw.length<8||pw.length>200)throw Object.assign(new Error('Use a password of at least 8 characters.'),{status:400,code:'password'});
  try{const d=await sbHttp('/auth/v1/token?grant_type=password',{method:'POST',auth:false,body:{email:u.email,password:cur}});sbSession(d)}
  catch(e){if(e.status===0)throw e;throw Object.assign(new Error('Your current password is incorrect.'),{status:401,code:'credentials'})}
  try{await sbHttp('/auth/v1/user',{method:'PUT',body:{password:pw}})}catch(e){throw friendly(e)}
  return {ok:true};
}
async function sbLogout(){
  try{if(SB.sess)await sbHttp('/auth/v1/logout?scope=local',{method:'POST'})}catch(e){}
  if(S.uid){ls.del('onyx:cache:'+S.uid);ls.del('onyx:dirty:'+S.uid)}
  sbSave(null);
  return {ok:true};
}

/* ---- the old /api/... calls, mapped to Supabase ---- */
async function api(method,url,body){
  const u=url.split('?')[0];let m;
  try{
    if(u==='/api/signup')return await sbSignup(body||{});
    if(u==='/api/login')return await sbLogin(body||{});
    if(u==='/api/logout')return await sbLogout();
    if(u==='/api/password')return await sbPassword(body||{});
    if(u==='/api/me'){
      if(!SB.sess)throw Object.assign(new Error('signed_out'),{status:401,code:'signed_out'});
      if(method==='PATCH')return await sbRpc('set_profile',{p_name:(body||{}).name});
      return await sbRpc('me');
    }
    if((m=u.match(/^\/api\/invite\/(.+)$/)))return await sbRpc('invite_info',{p_code:decodeURIComponent(m[1])},{auth:false});
    if(u==='/api/crews'&&method==='GET')return await sbRpc('my_crews');
    if(u==='/api/crews'&&method==='POST')return await sbRpc('create_crew',{p_name:(body||{}).name},{ctx:'crew'});
    if(u==='/api/crews/join')return await sbRpc('join_crew',{p_code:(body||{}).code},{ctx:'join'});
    if((m=u.match(/^\/api\/crews\/([^/]+)\/leave$/)))return await sbRpc('leave_crew',{p_id:decodeURIComponent(m[1])});
    if((m=u.match(/^\/api\/crews\/([^/]+)\/remove$/))){await sbRpc('remove_member',{p_crew:decodeURIComponent(m[1]),p_user:(body||{}).user});return {ok:true}}
    if((m=u.match(/^\/api\/crews\/([^/]+)$/)))return await sbRpc('crew_board',{p_id:decodeURIComponent(m[1])});
    if(u==='/api/board'){await sbRpc('post_summary',{p:body});return {ok:true}}
    if((m=u.match(/^\/api\/feed\/([^/]+)$/))){const q=new URLSearchParams(url.split('?')[1]||'');return await sbRpc('crew_feed',{p_crew:decodeURIComponent(m[1]),p_before:q.get('before')||null,p_limit:30})}
    if((m=u.match(/^\/api\/shared\/([^/]+)\/([^/]+)\/comments$/)))return await sbRpc('add_comment',{p_owner:decodeURIComponent(m[1]),p_wid:decodeURIComponent(m[2]),p_text:(body||{}).text})
    if((m=u.match(/^\/api\/shared\/([^/]+)\/([^/]+)$/)))return await sbRpc('get_shared',{p_owner:decodeURIComponent(m[1]),p_wid:decodeURIComponent(m[2])})
    if((m=u.match(/^\/api\/comments\/(\d+)$/)))return await sbRpc('delete_comment',{p_id:+m[1]})
    if(u==='/api/share'){await sbRpc('share_sessions',{p:(body||{}).items||[]});return {ok:true}}
    if((m=u.match(/^\/api\/crewadmin\/([^/]+)\/([a-z]+)$/))){
      const id=decodeURIComponent(m[1]),b=body||{};
      if(m[2]==='settings')return await sbRpc('crew_settings',{p_crew:id,p_name:b.name,p_approval:!!b.approval});
      if(m[2]==='code')return await sbRpc('regen_code',{p_crew:id});
      if(m[2]==='announce')return await sbRpc('set_announcement',{p_crew:id,p_text:b.text||''});
      if(m[2]==='image')return await sbRpc('set_crew_image',{p_crew:id,p_img:b.img||''});
      if(m[2]==='requests'&&method==='GET')return await sbRpc('crew_requests',{p_crew:id});
      if(m[2]==='decide')return await sbRpc('decide_request',{p_crew:id,p_user:b.user,p_ok:!!b.ok});
    }
    if((m=u.match(/^\/api\/crewimg\/([^/]+)$/)))return await sbRpc('crew_image',{p_crew:decodeURIComponent(m[1])});
    if((m=u.match(/^\/api\/challenges\/([^/]+)$/))){
      if(method==='GET')return await sbRpc('crew_challenges',{p_crew:decodeURIComponent(m[1])});
      const b=body||{};
      return await sbRpc('create_challenge',{p_crew:decodeURIComponent(m[1]),p_name:b.name,p_metric:b.metric,p_starts:b.starts,p_ends:b.ends,p_target:b.target==null||b.target===''?null:b.target});
    }
    if((m=u.match(/^\/api\/challenge\/([^/]+)$/)))return await sbRpc('delete_challenge',{p_id:decodeURIComponent(m[1])});
    if(u==='/api/photo')return await sbRpc('set_photo',{p_wid:(body||{}).wid,p_img:(body||{}).img});
    if(u==='/api/push')return await sbRpc('save_push',{p_endpoint:(body||{}).endpoint,p_p256dh:(body||{}).p256dh,p_auth:(body||{}).auth,p_kinds:(body||{}).kinds||[]});
    if(u==='/api/push/test')return await sbRpc('push_test',{});
    if(u==='/api/push/status')return await sbRpc('push_status',{p_id:(body||{}).id});
    if(u==='/api/push/delete')return await sbRpc('delete_push',{p_endpoint:(body||{}).endpoint});
    if(u==='/api/photo/delete')return await sbRpc('delete_photo',{p_wid:(body||{}).wid});
    if((m=u.match(/^\/api\/photo\/([^/]+)\/([^/]+)$/)))return await sbRpc('get_photo',{p_owner:decodeURIComponent(m[1]),p_wid:decodeURIComponent(m[2])});
    if((m=u.match(/^\/api\/hof\/([^/]+)$/)))return await sbRpc('crew_hof',{p_crew:decodeURIComponent(m[1])});
    if(u==='/api/react'){return await sbRpc('react',{p_owner:(body||{}).owner,p_wid:(body||{}).wid,p_kind:(body||{}).kind})}
    if(u==='/api/avatar'){return await sbRpc('set_avatar',{p_img:(body||{}).img||''})}
    if((m=u.match(/^\/api\/community\/([^/]+)$/))){const q=new URLSearchParams(url.split('?')[1]||'');return await sbRpc('crew_community',{p_crew:decodeURIComponent(m[1]),p_week:q.get('w'),p_month:q.get('m')})}
    if((m=u.match(/^\/api\/avatars\/([^/]+)$/))){const q=new URLSearchParams(url.split('?')[1]||'');let have={};try{have=JSON.parse(q.get('have')||'{}')}catch(e){}return await sbRpc('crew_avatars',{p_crew:decodeURIComponent(m[1]),p_have:have})}
    if(u==='/api/unshare'){await sbRpc('unshare_all');return {ok:true}}
    if(u==='/api/activity'){const q=new URLSearchParams(url.split('?')[1]||'');return await sbRpc('my_activity',{p_since:q.get('since')||null})}
  }catch(e){
    if(e.status===401&&!/^\/api\/(login|signup|me|password|invite)/.test(url)){sbSave(null);if(typeof onSignedOut==='function')onSignedOut()}
    throw e;
  }
  throw Object.assign(new Error('Unknown request'),{status:404});
}

/* ---- your private data ---- */
async function dbGuard(p){
  try{return await p}
  catch(e){if(e.status===401){sbSave(null);if(typeof onSignedOut==='function')onSignedOut()}throw e}
}
async function dbPut(col,id,data){
  // a removal is saved as a marker, never as a real delete, so history can always be recovered
  return dbGuard(sbRpc('put_docs',{p_docs:[{col,id,body:data||{_del:true}}]}));
}
/* since: null for everything, or the cursor from the last pull. Returns {docs, cursor}. */
async function dbPull(since){
  return dbGuard((async()=>{
    const docs=[];let cursor=since||null,page=since?{p_ts:since}:{};
    for(let guard=0;guard<2000;guard++){
      const r=await sbRpc('get_docs',{...page,p_limit:500});
      (r.docs||[]).forEach(d=>docs.push(d));
      if(r.docs&&r.docs.length){const last=r.docs[r.docs.length-1];if(!cursor||last.ts>cursor)cursor=last.ts;page={p_ts:last.ts,p_col:last.col,p_id:last.id}}
      if(!r.more)break;
    }
    return {docs,cursor};
  })());
}
