/* The server cookie is authoritative; a saved nickname alone does not grant access. */
(() => {
  let user=null,pending=null;
  const cacheKeys=['readers_topics_cache_v2','readers_topics_edited','readers_topics_deleted'];
  const clearCache=()=>cacheKeys.forEach(key=>localStorage.removeItem(key));
  clearCache();
  const setUser=value=>{user=value||null;if(user)localStorage.setItem('readers_user_id',user);else{localStorage.removeItem('readers_user_id');clearCache();}};
  const openLogin=()=>window.dispatchEvent(new CustomEvent('readers-request-login'));
  const safeReturn=value=>typeof value==='string'&&/^\/topics\/(?:20\d{2}-(?:0[1-9]|1[0-2])\/(?:index\.html)?|latest\/|bookclub-2026-10\.pdf)$/.test(value)?value:null;
  const params=new URLSearchParams(location.search),returnTo=safeReturn(params.get('returnTo'));
  const ready=fetch('/api/session',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(data=>{
    state=data;setUser(data.user);if(user)window.dispatchEvent(new CustomEvent('readers-login',{detail:user}));return user;
  }).catch(()=>null);
  let state={},busy=false;
  async function verify(profile=false,adminAction=false){
    if(!user||busy)return false;
    if(!profile&&(adminAction?state.write:state.setup===false))return true;
    busy=true;
    const dialog=document.createElement('dialog');
    dialog.style.cssText='width:min(390px,92vw);max-height:90dvh;margin:auto;padding:26px;border:1px solid #d8dfd5;border-radius:16px;background:#fffdf6;color:#243c33;box-sizing:border-box;box-shadow:0 14px 55px #13282030;font:15px/1.55 sans-serif';
    const setup=state.setup;
    dialog.innerHTML=`<style>.member-check input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;padding:10px;margin:4px 0 12px;background:white;border:1px solid #c6d2cc;border-radius:7px;font-size:16px}.member-check button{border:none;border-radius:7px;padding:10px 16px;font:inherit;cursor:pointer}</style>
    <form class="member-check"><h2 style="margin:0;font: bold 23px serif">${setup?(profile?'비밀번호 등록':'비밀번호 설정'):profile?'비밀번호 확인':'관리자 비밀번호 확인'}</h2>
    <p><strong></strong> 님, ${setup?(profile?'사용할 비밀번호를 정해 주세요.':'게시판에 글이나 댓글을 작성하려면 처음 한 번만 비밀번호를 설정해 주세요.'):profile?'수정하려면 현재 비밀번호를 입력해 주세요.':'등록한 비밀번호를 입력해 주세요.'}</p>
    <label>${setup?'새 ':''}비밀번호 · 한글, 영문, 숫자 4~12자<input name="pin" type="password" inputmode="text" autocapitalize="none" autocorrect="off" spellcheck="false" minlength="4" maxlength="12" autocomplete="${setup?'new':'current'}-password" required></label>
    ${setup?'<label>비밀번호 다시 입력<input name="confirm" type="password" inputmode="text" autocapitalize="none" autocorrect="off" spellcheck="false" minlength="4" maxlength="12" autocomplete="new-password" required></label>':''}
    ${setup?'<label>전화번호 (선택)<input name="phone" type="tel" autocomplete="tel" placeholder="010-0000-0000"></label>':''}
    <p role="alert" style="color:#a13520"></p><div style="display:flex;justify-content:end;gap:8px"><button type="button">취소</button><button style="background:#285c49;color:white">${setup?'등록하고 계속':'확인'}</button></div></form>`;
    if(profile&&setup)dialog.querySelector('[name=confirm]').parentElement.firstChild.textContent='비밀번호 다시 입력';
    document.body.append(dialog);
    dialog.querySelector('strong').textContent=user;
    const form=dialog.querySelector('form'),buttons=form.querySelectorAll('button'),message=form.querySelector('[role=alert]');
    // Text mode allows Korean IME composition on devices that restrict password fields.
    const pins=form.querySelectorAll('[name=pin],[name=confirm]');
    const masked=CSS.supports('-webkit-text-security','disc');
    const label=document.createElement('label'),show=document.createElement('input');
    show.type='checkbox';label.append(show,' 비밀번호 보기');
    pins[pins.length-1].closest('label').after(label);
    label.style.cssText='display:block;margin-bottom:12px;font-size:13px';
    const mask=()=>pins.forEach(input=>{
      input.type=masked||show.checked?'text':'password';
      input.style.webkitTextSecurity=masked&&!show.checked?'disc':'none';
    });
    show.onchange=mask;mask();
    const owner=user;
    return new Promise(resolve=>{
      dialog.onclose=()=>{busy=false;dialog.remove();resolve(dialog.returnValue==='ok');};
      buttons[0].onclick=()=>dialog.close();
      dialog.oncancel=e=>{if(buttons[1].disabled)e.preventDefault();};
      form.onsubmit=async e=>{
        e.preventDefault();
        if(buttons[1].disabled)return;
        buttons.forEach(b=>b.disabled=true);
        message.textContent='확인 중…';
        try{
          const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(form)),id:owner,action:'verify',profile})});
          const data=await r.json();
          if(!r.ok||!data.write||data.user!==user)throw Error((data.error||'다시 로그인해 주세요.').replace(/PIN[은을이]?/g,m=>profile?({PIN은:'비밀번호는',PIN을:'비밀번호를',PIN이:'비밀번호가'}[m]||'비밀번호'):m));
          state=data;dialog.close('ok');
        }catch(err){message.textContent=err.message;buttons.forEach(b=>b.disabled=false);}
      };
      dialog.showModal();
    });
  }
  window.readersAccess={
    verify,get admin(){return !!state.admin;},
    ready,get user(){return user;},
    require(action){if(user)return true;pending=action||null;openLogin();return false;},
    async login(id,signup,code,pin){
      const response=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,signup,code,pin})});
      const data=await response.json();if(!response.ok||!data.success)throw Error(data.error||'로그인에 실패했습니다.');
      state=data;setUser(data.user);return data.user;
    },
    resume(){if(returnTo){location.assign(returnTo);return;}const action=pending;pending=null;if(action)action();},
    async logout(){
      const response=await fetch('/api/session',{method:'DELETE'});if(!response.ok)throw Error('로그아웃에 실패했습니다. 다시 시도해 주세요.');
      state={};setUser(null);pending=null;
    }
  };
  // Covers links in the main document and custom-element shadow roots, including maps and files.
  document.addEventListener('click',event=>{
    const link=event.composedPath().find(node=>node instanceof HTMLAnchorElement&&node.href);
    if(!link||user)return;
    const url=new URL(link.href,location.href);
    if(url.origin===location.origin&&url.pathname==='/'&&!url.search)return;
    event.preventDefault();event.stopImmediatePropagation();
    window.readersAccess.require(()=>location.assign(url.href));
  },true);
  window.addEventListener('storage',async event=>{
    if(event.key!=='readers_user_id')return;
    const data=await fetch('/api/session',{cache:'no-store'}).then(r=>r.json()).catch(()=>({}));
    state=data;user=data.user||null;clearCache();window.dispatchEvent(new CustomEvent(user?'readers-login':'readers-logout',{detail:user}));
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
  document.addEventListener('DOMContentLoaded',()=>{ready.then(()=>{if(params.get('login')==='1'){if(user&&returnTo)location.assign(returnTo);else if(!user)openLogin();}});});
})();
