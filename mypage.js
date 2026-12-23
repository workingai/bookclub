(()=>{
const access=window.readersAccess,$=id=>document.getElementById(id);
const form=$('edit-form'),msg=$('message'),logout=$('logout');
let timer,owner;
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
  clearTimeout(timer);closeForm();$('edit').hidden=true;
  $('phone-state').textContent='PIN 확인 후 표시';
  $('unlock').hidden=false;
}
async function load(){
  if(!access.user){msg.textContent='로그인 후 이용해 주세요.';access.require(load);return;}
  owner=access.user;logout.hidden=false;
  try{
    const r=await fetch('/api/session?profile=1',{cache:'no-store'});
    const {profile,user,setup,error}=await r.json();
    if(!r.ok||!profile||user!==owner)throw Error(error||'다시 로그인해 주세요.');
    lock();
    $('nickname').textContent=user;
    $('joined').textContent=profile.joined.slice(0,10).replaceAll('-','.')||'기록 없음';
    $('status').textContent=profile.status;
    $('role').textContent=profile.role;
    $('pin-state').textContent=setup?'미등록':'등록됨';
    $('unlock').textContent=setup?'PIN 등록':'PIN 확인';
    if(profile.unlocked){
      $('phone-state').textContent=profile.phone||'미등록';
      $('unlock').hidden=true;$('edit').hidden=false;
      timer=setTimeout(lock,Math.max(0,profile.remaining));
    }
    $('account').hidden=false;msg.textContent='';
    return true;
  }catch(e){lock();msg.textContent=e.message;}
}
$('unlock').onclick=async()=>{if(await access.verify(true))await load();};
$('edit').onclick=()=>{
  msg.textContent='';
  form.hidden=false;$('edit').hidden=true;
  const phone=$('phone-state').textContent;
  form.elements.phone.value=phone==='미등록'?'':phone;
  form.elements.phone.focus();
};
$('cancel').onclick=()=>{closeForm();msg.textContent='';};
form.onsubmit=async e=>{
  e.preventDefault();
  const buttons=[...form.querySelectorAll('button'),logout];
  if(logout.disabled)return;
  buttons.forEach(b=>b.disabled=true);msg.textContent='저장 중…';
  try{
    const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(form)),id:owner,action:'updateProfile'})});
    const data=await r.json();
    if(!r.ok||!data.success){if(r.status===403)lock();throw Error(data.error||'저장하지 못했습니다.');}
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
mask();access.ready.then(load);
})();
