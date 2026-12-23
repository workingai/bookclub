(()=>{
const access=window.readersAccess,$=id=>document.getElementById(id);
const form=$('edit-form'),msg=$('message'),logout=$('logout');
let timer,owner,setupNeeded,phoneLabel;
const mask=()=>{
  const masked=CSS.supports('-webkit-text-security','disc');
  for(const input of [form.elements.newPin,form.elements.confirm]){
    input.type=masked||$('show').checked?'text':'password';
    input.style.webkitTextSecurity=masked&&!$('show').checked?'disc':'none';
  }
};
$('show').onchange=mask;
function closeForm(){form.reset();form.hidden=true;$('edit').hidden=false;mask();}
function lock(){
  clearTimeout(timer);closeForm();
  $('phone-state').textContent=phoneLabel||'—';
  document.querySelector('dl').hidden=false;
}
async function load(editing=false){
  if(!access.user){msg.textContent='로그인 후 이용해 주세요.';access.require(()=>load());return;}
  owner=access.user;logout.hidden=false;
  try{
    const r=await fetch('/api/session?profile=1',{cache:'no-store'});
    const {profile,user,setup,error}=await r.json();
    if(!r.ok||!profile||user!==owner)throw Error(error||'다시 로그인해 주세요.');
    setupNeeded=setup;
    phoneLabel=profile.hasPhone?'등록됨 · 비공개':'미등록';
    lock();
    $('pin-state').textContent=setup?'미등록':'••••••••';
    if(editing){
      if(!profile.unlocked)throw Error('비밀번호를 다시 확인해 주세요.');
      document.querySelector('dl').hidden=true;
      form.hidden=false;$('edit').hidden=true;
      form.elements.phone.value=profile.phone||'';
      timer=setTimeout(lock,Math.max(0,profile.remaining));
    }
    $('account').hidden=false;msg.textContent='';
    return true;
  }catch(e){lock();msg.textContent=e.message;}
}
$('edit').onclick=async()=>{
  msg.textContent='';
  const initial=setupNeeded;
  if(await access.verify(true)){
    if(await load(!initial)&&initial)msg.textContent='비밀번호를 등록했습니다.';
  }
};
$('cancel').onclick=()=>{lock();msg.textContent='';};
form.onsubmit=async e=>{
  e.preventDefault();
  const buttons=[...form.querySelectorAll('button'),logout];
  if(logout.disabled)return;
  buttons.forEach(b=>b.disabled=true);msg.textContent='저장 중…';
  try{
    const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(form)),id:owner,action:'updateProfile'})});
    const data=await r.json();
    if(!r.ok||!data.success){if(r.status===403)lock();throw Error((data.error||'저장하지 못했습니다.').replace(/PIN[은을이]?/g,m=>({PIN은:'비밀번호는',PIN을:'비밀번호를',PIN이:'비밀번호가'}[m]||'비밀번호')));}
    closeForm();
    if(await load())msg.textContent='회원 정보를 저장했습니다.';
  }catch(e){msg.textContent=e.message;}
  finally{buttons.forEach(b=>b.disabled=false);}
};
logout.onclick=async()=>{
  logout.disabled=true;
  try{await access.logout();lock();$('account').hidden=true;location.replace('/');}
  catch(e){msg.textContent=e.message;logout.disabled=false;}
};
window.addEventListener('storage',e=>{if(e.key==='readers_user_id'||!e.key){lock();location.reload();}});
window.addEventListener('pagehide',lock);
mask();access.ready.then(()=>load());
})();
