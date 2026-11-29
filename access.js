/* The server cookie is authoritative; a saved nickname alone does not grant access. */
(() => {
  let user=null,pending=null;
  const cacheKeys=['readers_topics_cache_v2','readers_topics_edited','readers_topics_deleted'];
  const clearCache=()=>cacheKeys.forEach(key=>localStorage.removeItem(key));
  clearCache();
  const setUser=value=>{user=value||null;if(user)localStorage.setItem('readers_user_id',user);else{localStorage.removeItem('readers_user_id');clearCache();}};
  const openLogin=()=>window.dispatchEvent(new CustomEvent('readers-request-login'));
  const safeReturn=value=>typeof value==='string'&&/^\/topics\/(?:2026-(?:10|11)\/(?:index\.html)?|bookclub-2026-10\.pdf)$/.test(value)?value:null;
  const params=new URLSearchParams(location.search),returnTo=safeReturn(params.get('returnTo'));
  const ready=fetch('/api/session',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(data=>{
    setUser(data.user);if(user)window.dispatchEvent(new CustomEvent('readers-login',{detail:user}));return user;
  }).catch(()=>null);
  window.readersAccess={
    ready,get user(){return user;},
    require(action){if(user)return true;pending=action||null;openLogin();return false;},
    async login(id,signup,code){
      const response=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,signup,code})});
      const data=await response.json();if(!response.ok||!data.success)throw Error(data.error||'로그인에 실패했습니다.');
      setUser(data.user);return data.user;
    },
    resume(){if(returnTo){location.assign(returnTo);return;}const action=pending;pending=null;if(action)action();},
    async logout(){
      const response=await fetch('/api/session',{method:'DELETE'});if(!response.ok)throw Error('로그아웃에 실패했습니다. 다시 시도해 주세요.');
      setUser(null);pending=null;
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
    user=data.user||null;clearCache();window.dispatchEvent(new CustomEvent(user?'readers-login':'readers-logout',{detail:user}));
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
  document.addEventListener('DOMContentLoaded',()=>{ready.then(()=>{if(params.get('login')==='1'){if(user&&returnTo)location.assign(returnTo);else if(!user)openLogin();}});});
})();
