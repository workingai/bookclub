(() => {
const NAV_API_URL = '/api/content';

function topicLinkURL(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch (err) { return ""; }
}

async function topicRequestJSON(url, options = {}, timeout = 15000) {
  if (/action=get(?:Topics|Comments)(?:&|$)/.test(url)) {
    await window.readersAccess.ready;
    url = '/api/content' + new URL(url, location.origin).search;
  }
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { ...options, signal: controller.signal });
        if (!response.ok) throw new Error("HTTP " + response.status);
        return await response.json();
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("응답 대기 시간이 초과되었습니다."));
          controller.abort();
        }, timeout);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Use a native listener: the page renderer does not support string onClick props on buttons.
document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-topic-pdf-view]');
  if (!button) return;
  event.preventDefault();
  window.dispatchEvent(new CustomEvent('readers-open-topic-pdf'));
});

function topicAttachments(form,existing){
  const picker=form.elements.uploads, list=form.querySelector('.selected'), remove=new Set();
  const selected=[],previews=[];
  const release=()=>{for(const url of previews)URL.revokeObjectURL(url);previews.length=0;};
  const draw=()=>{
    list.replaceChildren();release();
    selected.forEach((file,i)=>{
      const entry=document.createElement('div');
      if(file.type.startsWith('image/')){
        const img=document.createElement('img');
        img.src=URL.createObjectURL(file);previews.push(img.src);img.alt='';entry.append(img);
      }
      const btn=document.createElement('button');
      btn.type='button';btn.textContent='빼기';
      btn.onclick=()=>{selected.splice(i,1);draw();};
      entry.append(file.name+' · '+(file.size/1000000).toFixed(2)+' MB',btn);
      list.append(entry);
    });
  };
  existing.forEach((f,i)=>{
    const label=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';box.onchange=()=>box.checked?remove.add(i):remove.delete(i);
    label.append(box,' 삭제 · '+f.name);form.querySelector('.existing').append(label);
  });
  picker.onchange=()=>{
    if(picker.files.length+selected.length+existing.length-remove.size>5)alert('기존 파일을 포함해 최대 5개까지 첨부할 수 있습니다.');
    else{selected.push(...picker.files);draw();}
    picker.value='';
  };
  window.addEventListener('pagehide',release,{once:true});
  return async status=>{
    if(selected.length+existing.length-remove.size>5)throw Error('첨부는 최대 5개까지 가능합니다.');
    const files=await window.prepareClubFiles(selected.slice(),status);
    return {files,remove:[...remove]};
  };
}
async function setupTopicEditor(form) {
  const access=window.readersAccess;
  const status=document.querySelector('#editor-status');
  const login=document.querySelector('#editor-login');
  const editId=new URLSearchParams(location.search).get('edit');
  const fields=form.elements;
  const submit=form.querySelector('button[type=submit]');
  const message=form.querySelector('[role=status]');
  const links=form.querySelector('details');
  const clear=()=>{
    form.reset();
    form.hidden=true;
    form.querySelector('.byline').textContent='';
    status.textContent='로그인 후 작성할 수 있습니다.';
    login.hidden=false;
  };
  window.addEventListener('readers-logout',clear);
  login.onclick=()=>access.require();
  await access.ready;
  window.addEventListener('readers-login',()=>location.reload());
  const user=access.user;
  if(!user){clear();return;}
  if(!await access.verify()){if(access.needsSetup)return;location.replace('/topic-list.html');return;}
  let original;
  const label=editId?'수정 완료':'토픽 등록하기';
  if(editId){
    document.querySelector('#taste-view h1').textContent='토픽 수정하기';
    document.title='토픽 수정하기 · Book Club';
    try{
      const rows=await topicRequestJSON(NAV_API_URL+'?action=getTopics&topicId='+encodeURIComponent(editId),{},25000);
      if(access.user!==user)return;
      original=rows.find(row=>row['Topic ID']===editId);
      if(!original){status.textContent='글을 찾을 수 없습니다.';return;}
      if(original.ID.toLowerCase()!==user.toLowerCase()&&!access.admin){
        status.textContent='작성자만 수정할 수 있습니다.';return;
      }
      for(const [name,key] of Object.entries({book:'Book',title:'Subject',url:'URL',review:'Review',topic:'Topic'})){
        fields.namedItem(name).value=original[key]??'';
      }
      if(original.ID.toLowerCase()!==user.toLowerCase()&&!await access.verify(false,true))return;
      links.open=Boolean(original.URL);
      document.querySelector('.back').href='/topic.html?id='+encodeURIComponent(editId);
    }catch{status.textContent='글을 불러오지 못했습니다. 새로고침해 주세요.';return;}
  }
  status.hidden=true;
  submit.textContent=label;
  form.querySelector('.byline').textContent=(original?.ID||user)+'  ·  '+(original?.Date||new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}));
  form.hidden=false;
  links.addEventListener('invalid',()=>{links.open=true;},true);
  function fit(){
    if(form.hidden)return;
    const areas=[...form.querySelectorAll('textarea')];
    for(const area of areas)area.style.height='auto';
    const heights=areas.map(area=>{
      const line=parseFloat(getComputedStyle(area).lineHeight);
      return Math.ceil(area.scrollHeight/line)*line;
    });
    areas.forEach((area,i)=>area.style.height=heights[i]+'px');
  }
  if(!CSS.supports('field-sizing','content')){
    form.addEventListener('input',fit);
    window.addEventListener('resize',fit);
    document.fonts.ready.then(fit);
    fit();
  }
  const prepare=topicAttachments(form,original?.files||[]);
  const requestId=crypto.randomUUID();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled||access.user!==user)return;
    const value=name=>fields.namedItem(name).value.trim();
    const post={id:user,book:value('book'),subject:value('title'),review:value('review'),topic:value('topic'),url:value('url')};
    if(!post.book||!post.subject){message.textContent='글 제목과 책·작품명을 작성해 주세요.';return;}
    if(!post.review&&!post.topic){message.textContent='리뷰와 토픽 중 한 가지 이상 작성해 주세요.';return;}
    if(post.url&&!topicLinkURL(post.url)){message.textContent='http 또는 https 링크를 입력해 주세요.';links.open=true;return;}
    message.textContent='';
    submit.disabled=true;
    submit.textContent='저장 중…';
    const inputs=form.querySelectorAll('input,textarea,.selected button');
    inputs.forEach(input=>input.disabled=true);
    try{
      const attachments=await prepare(text=>{submit.textContent=text;});
      if(access.user!==user)return;
      submit.textContent=attachments.files.length?'첨부파일과 글 저장 중…':'저장 중…';
      const result=await topicRequestJSON('/api/topic-write',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...post,...attachments,requestId,action:original?'updateTopic':'addTopic',topicId:editId,version:original?.version})},100000);
      if(!result.success)throw Error(result.error||'저장 결과를 확인하지 못했습니다.');
      const id=result.topic['Topic ID'];
      if(access.user===user)location.replace(id?'/topic.html?id='+encodeURIComponent(id):'/#discussion');
    }catch(err){
      message.textContent=err.message;
      submit.disabled=false;submit.textContent=label;
      inputs.forEach(input=>input.disabled=false);
    }
  };
}
const editor=document.getElementById('topic-editor');
if(editor)setupTopicEditor(editor);

// Only acknowledge a comment after its row enters the reading area.
const seenActivity=new Set();
function viewed(post,comment=''){
  seenActivity.add(JSON.stringify([post,comment]));
  window.dispatchEvent(new Event('club-viewed'));
}
function watchComment(row,post,id){
  if(!id)return;
  if(new URLSearchParams(location.search).get('comment')===id&&!window.clubCommentLocated){
    window.clubCommentLocated=true;
    requestAnimationFrame(()=>row.scrollIntoView({block:'center'}));
  }
  const observer=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)&&row.isConnected&&!document.hidden){
      observer.disconnect();viewed(post,id);
    }
  },{rootMargin:'-76px 0px -8% 0px'});
  observer.observe(row);
}
window.clubActivity={viewed,watchComment};
function mountBell(root){
  const bell=root.querySelector('#club-bell'),badge=bell.querySelector('b'),menu=root.querySelector('#activity-menu'),list=menu.querySelector('div');
  let owner,events=[],busy=false,sending=false,timer,error=false;
  const pending=new Set();
  function close(){
    menu.hidden=true;bell.setAttribute('aria-expanded','false');
  }
  function draw(){
    events=events.filter(e=>{
      if(!seenActivity.has(JSON.stringify([e.post,e.comment||''])))return true;
      pending.add(e.key);return false;
    });
    if(pending.size&&!sending){clearTimeout(timer);timer=setTimeout(save,350);}
    badge.textContent=events.length>99?'99+':String(events.length);
    bell.setAttribute('aria-label','읽지 않은 알림 '+events.length+'개');
    list.replaceChildren();
    if(!events.length)list.textContent=error?'알림을 불러오지 못했습니다.':busy?'불러오는 중…':'새 알림이 없습니다.';
    for(const e of events){
      const link=document.createElement('a'),meta=document.createElement('small'),title=document.createElement('strong');
      const discovery=e.post.startsWith('discover:');
      link.href=(discovery?'/discover.html?id=':'/topic.html?id=')+encodeURIComponent(discovery?e.post.slice(9):e.post)+(e.comment?'&comment='+encodeURIComponent(e.comment):'');
      meta.textContent=(discovery?'취향의 발견':'Topic')+' · '+(e.comment?'댓글':'새 글')+' · '+e.author+' · '+new Date(e.time).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
      title.textContent=e.title;link.append(meta,title);
      if(e.excerpt){const p=document.createElement('span');p.textContent=e.excerpt;link.append(p);}
      list.append(link);
    }
  }
  async function save(){
    if(!owner||sending||!pending.size||owner!==window.readersAccess.user)return;
    const keys=[...pending].slice(0,100),user=owner;
    sending=true;
    try{
      const r=await fetch('/api/activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({keys,user}),keepalive:true});
      if(r.ok&&owner===user)keys.forEach(k=>pending.delete(k));
    }catch{}finally{
      sending=false;
      if(pending.size&&owner)timer=setTimeout(save,5000);
    }
  }
  async function refresh(){
    if(!owner||busy||document.hidden)return;
    const user=owner;busy=true;
    try{
      const r=await fetch('/api/activity',{cache:'no-store'});
      if(!r.ok)throw Error();
      const data=await r.json();
      if(user===owner&&data.user===user){events=data.events;error=false;}
    }catch{error=true;}finally{busy=false;draw();}
  }
  bell.onclick=()=>{
    if(!menu.hidden)return close();
    menu.hidden=false;bell.setAttribute('aria-expanded','true');
    root.getElementById('mobile-menu').classList.remove('active');
    root.getElementById('hamburger-btn').classList.remove('active');
    refresh();draw();
  };
  root.getElementById('hamburger-btn').addEventListener('click',close);
  document.addEventListener('click',e=>{if(!e.composedPath().includes(bell)&&!e.composedPath().includes(menu))close();});
  root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){close();bell.focus();}});
  function sync(){
    const user=window.readersAccess.user;
    if(owner===user)return;
    if(owner)seenActivity.clear();
    owner=user;close();pending.clear();clearTimeout(timer);events=[];bell.hidden=!owner;draw();refresh();
  }
  window.readersAccess.ready.then(sync);
  window.addEventListener('readers-login',sync);
  window.addEventListener('readers-logout',sync);
  window.addEventListener('club-viewed',draw);
  window.addEventListener('pagehide',save);
  document.addEventListener('visibilitychange',()=>document.hidden?save():refresh());
  setInterval(refresh,60000);
}
function topicLoginButton(){
  const button=document.createElement('button');
  button.type='button';
  button.textContent='로그인하고 둘러보기';
  button.style.cssText='margin-top:24px;padding:11px 20px;border:1px solid #2a6b52;border-radius:30px;color:#24593f;background:#fffaf0;font:600 14px system-ui;cursor:pointer';
  button.onclick=()=>window.readersAccess.require();
  return button;
}

function setupMobileNav(root,home){
  const tabs=[
    ['홈','/','M3 10 12 3l9 7v11h-6v-7H9v7H3Z'],
    ['Topic','/topic-list.html','M3 4q5-1 9 2 4-3 9-2v15q-5-1-9 2-4-3-9-2ZM12 6v15'],
    ['취향','/discover.html','M12 21 4 13C-3 5 7 0 12 7c5-7 15-2 8 6Z'],
    ['My','/mypage.html','M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 8 0 0 1 16 0Z']
  ];
  const active=home?0:location.pathname.startsWith('/topic')?1:location.pathname.startsWith('/discover')?2:location.pathname==='/mypage.html'?3:-1;
  const bar=document.createElement('div');
  bar.id='mobile-dock';
  bar.innerHTML=`<style>
    #mobile-dock,#install-menu{display:none}
    @media(max-width:920px){
      #mobile-dock{display:block;position:fixed;inset:auto 0 0;background:#fcfaf4;color:#234d3e;border-top:1px solid #deded5;box-shadow:0 -4px 18px #242b2309;padding-bottom:env(safe-area-inset-bottom);font:14px/1.5 system-ui,sans-serif}
      #mobile-dock nav{display:grid;grid-template-columns:repeat(4,1fr)}
      #mobile-dock a{display:flex;flex-direction:column;align-items:center;justify-content:center;height:64px;gap:4px;font:600 12px system-ui;color:#686c67;text-decoration:none}
      #mobile-dock a[aria-current]{color:#166047;font-weight:800;background:linear-gradient(#246c5210,transparent);box-shadow:inset 0 2px #246c52}
      #mobile-dock button,#install-menu{cursor:pointer;border:none;background:none;color:inherit;font:inherit}
      #install-menu:not([hidden]){display:block;color:#285c49;padding:8px 0;font-weight:600}
      #install-tip:not([hidden]){display:flex;align-items:center;gap:8px;padding:6px 10px 6px 16px;border-bottom:1px solid #e6e3da;background:#fff}
      #install-tip button{min-height:40px;font-weight:600}
      #install-tip button:first-of-type{flex:1;text-align:left}
      #install-tip button:last-child{width:40px;font-size:21px}
    }
  </style>
  <div id="install-tip" hidden><img src="/icons/bookclub-192.png" width="32" height="32" alt=""><button>북클럽 앱 설치 안내  ›</button><button aria-label="설치 안내 닫기">×</button></div>
  <nav aria-label="모바일 주요 메뉴">${tabs.map(([label,url,path],i)=>`<a href="${url}" ${i===active?'aria-current="page"':''}><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>${label}</a>`).join('')}</nav>`;
  root.append(bar);
  const tip=bar.querySelector('#install-tip');
  const menu=document.createElement('button');
  menu.id='install-menu';menu.textContent='북클럽 앱 설치 안내';
  root.getElementById('mobile-menu').append(menu);
  const standalone=matchMedia('(display-mode: standalone)');
  let promptEvent,installed=false,dismissed=false;
  try{dismissed=localStorage.getItem('club-install-hidden')==='1';}catch{}
  const mobile=matchMedia('(max-width:920px)');
  const guide=document.getElementById('install-guide');
  const install=document.getElementById('install-now');
  const key='club-app-installed';
  let checked=false;
  tip.hidden=menu.hidden=true;
  const sync=()=>{
    const hide=installed||standalone.matches||navigator.standalone===true||!mobile.matches;
    menu.hidden=!checked||hide||!!guide;
    tip.hidden=!home||menu.hidden||dismissed;
    if(guide){
      guide.hidden=!checked||hide;
      if(hide)location.replace('/');
    }
  };
  const remember=()=>{
    installed=true;
    try{localStorage.setItem(key,'1')}catch{}
    sync();
  };
  async function detect(){
    if(standalone.matches||navigator.standalone===true){remember();return}
    try{installed=localStorage.getItem(key)==='1'}catch{}
    if(!installed&&mobile.matches&&navigator.getInstalledRelatedApps){
      try{
        const apps=await navigator.getInstalledRelatedApps();
        if(apps.some(a=>a.platform==='webapp'))installed=true;
      }catch{}
    }
    checked=true;sync();
  }
  const spacing=document.createElement('style');
  document.head.append(spacing);
  new ResizeObserver(()=>{
    const size=bar.offsetHeight;
    spacing.textContent=size?'html{scroll-padding-bottom:'+size+'px}body::after{content:"";display:block;height:'+size+'px;flex-shrink:0}':'';
  }).observe(bar);
  if(guide){
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
    document.getElementById('android-guide').hidden=apple;
    document.getElementById('apple-guide').hidden=/Android/.test(navigator.userAgent);
    document.getElementById('already').onclick=remember;
    install.onclick=async()=>{
      if(!promptEvent)return;
      const event=promptEvent;
      promptEvent=null;install.hidden=true;
      try{await event.prompt();await event.userChoice}catch{}
    };
    window.addEventListener('beforeinstallprompt',e=>{
      if(!mobile.matches)return;
      e.preventDefault();promptEvent=e;install.hidden=false;
    });
  }
  window.addEventListener('appinstalled',remember);
  window.addEventListener('storage',e=>{if(e.key===key)detect()});
  standalone.addEventListener('change',detect);
  mobile.addEventListener('change',detect);
  tip.lastElementChild.onclick=()=>{
    dismissed=true;sync();
    try{localStorage.setItem('club-install-hidden','1');}catch{}
  };
  menu.onclick=tip.querySelector('button').onclick=()=>location.assign('/install.html');
  detect();
}

class ReadersNav extends HTMLElement {
  connectedCallback() {
    // Check if we are on the index page
    const isIndexPage = window.location.pathname === '/' || window.location.pathname === '/index.html' || window.location.pathname === '';
    const prefix = isIndexPage ? '' : '/';

    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <div style="background:oklch(0.98 0.008 80 / 0.9);backdrop-filter:blur(8px);border-bottom:1px solid oklch(0.9 0.01 60);width:100%;">
        <div style="max-width:1200px;margin:0 auto;padding:20px 24px;display:flex;align-items:center;justify-content:space-between;box-sizing:border-box;">
          <a href="${prefix}#" style="font-family:'Fredoka',sans-serif;font-weight:600;font-size:24px;letter-spacing:-0.01em;color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:9px;white-space:nowrap;">
            <svg aria-hidden="true" width="38" height="34" viewBox="0 0 44 38" fill="none" stroke="#205442" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.6">
              <path d="M2 9Q12 7 22 14Q32 7 42 9V33Q31 31 22 36Q13 31 2 33Z" fill="#32755b"/>
              <path d="M22 33Q14 27 5 29V5Q15 4 22 11Z" fill="#fff6de"/>
              <path d="M22 33Q30 27 39 29V5Q29 4 22 11Z" fill="#fffcf2"/>
              <path d="M9 12Q14 12 18 15M9 17Q14 17 18 20M9 22Q13 22 16 24M26 20Q30 17 35 17M26 25Q30 22 35 22" stroke="#79a18b" stroke-width="1.3"/>
              <path d="M29 6.5Q31 5.5 34 5V15L31.5 13.5 29 16Z" fill="#df8548" stroke="#9e502c" stroke-width="1"/>
            </svg>Book Club</a>
          
          <div class="nav-links">
            <a href="${prefix}#notice" style="color:#2A6B52;text-decoration:none;">다음 모임</a>
            <a href="/topic-list.html" style="color:#2A6B52;text-decoration:none;">Topic</a>
            <a href="/discover.html" style="color:#2A6B52;text-decoration:none;">취향의 발견</a>
            <a href="${prefix}#archive" style="color:#2A6B52;text-decoration:none;">지난 모임</a>
            
            <!-- Login State Container -->
            <div id="auth-container" style="display:flex;align-items:center;gap:12px;">
              <!-- Will be populated dynamically -->
            </div>
          </div>

          <button id="club-bell" hidden type="button" aria-label="알림" aria-expanded="false" aria-controls="activity-menu">
            <svg width="23" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v2m-8 14h16l-2-3V10a6 6 0 0 0-12 0v5zM10.5 21q1.5 2 3 0"/></svg><b>0</b>
          </button>
          <section id="activity-menu" hidden aria-label="최근 알림"><header>최근 알림 <small>지난 7일</small></header><div></div></section>
          <button id="hamburger-btn" class="hamburger-btn">
            <span></span>
            <span></span>
            <span></span>
          </button>
        </div>
        
        <div id="mobile-menu" class="mobile-menu">
          <a href="${prefix}#notice">다음 모임</a>
          <a href="/topic-list.html">Topic</a>
          <a href="/discover.html">취향의 발견</a>
          <a href="${prefix}#archive">지난 모임</a>
          <div id="auth-container-mobile" style="display:flex;align-items:center;gap:12px;margin-top:8px;">
            <!-- Will be populated dynamically -->
          </div>
        </div>
      </div>

      <!-- Login Modal Overlay -->
      <div id="login-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:9999; align-items:center; justify-content:center; backdrop-filter:blur(4px);">
        <div style="background:white; padding:32px; border-radius:12px; width:360px; box-shadow:0 20px 40px rgba(0,0,0,0.2); box-sizing:border-box; font-family:'Noto Sans KR',sans-serif; position:relative; color: #333;">
          <button id="modal-close-btn" style="position:absolute; top:16px; right:16px; background:none; border:none; font-size:22px; cursor:pointer; color:#999; line-height:1;">&times;</button>
          <h3 style="margin:0 0 20px; font-size:18px; font-weight:700; color:#2A6B52;">로그인</h3>
          
          <div style="margin-bottom:16px;">
            <label style="display:block; font-size:12px; color:#666; margin-bottom:6px; font-weight:600;">사용자 ID (이름)</label>
            <input type="text" id="login-id-input" autocomplete="username" placeholder="이름을 입력하세요" style="width:100%; padding:10px; border:1px solid #ccc; border-radius:6px; box-sizing:border-box; font-size:14px; outline:none; font-family:inherit;">
          </div>
          
          <div style="margin-bottom:16px">
            <label for="login-password" style="display:block;font-size:12px;color:#666;margin-bottom:6px;font-weight:600">비밀번호</label>
            <input type="text" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" id="login-password" placeholder="초기 비밀번호는 0000입니다" required style="width:100%;padding:10px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;font-size:16px;font-family:inherit">
            <small style="display:block;margin-top:6px;color:#666;line-height:1.5">비밀번호를 설정한 회원은 본인의 비밀번호를 입력해 주세요.</small>
          </div>
          <div hidden style="display:none;">
            <input type="checkbox" id="signup-check" style="cursor:pointer; width:16px; height:16px;">
            <label for="signup-check" style="font-size:13px; cursor:pointer; user-select:none; font-weight:500;">최초 가입입니다</label>
          </div>
          
          <div id="code-field" style="display:none; margin-bottom:20px;">
            <label style="display:block; font-size:12px; color:#666; margin-bottom:6px; font-weight:600;">가입 코드</label>
            <input type="text" id="signup-code-input" placeholder="가입 코드를 입력하세요" style="width:100%; padding:10px; border:1px solid #ccc; border-radius:6px; box-sizing:border-box; font-size:14px; outline:none; font-family:inherit;">
          </div>
          
          <div id="modal-error-msg" style="color:#d93025; font-size:12px; margin-bottom:16px; display:none; line-height:1.4;"></div>
          
          <button id="modal-submit-btn" style="width:100%; background:#2A6B52; color:white; border:none; padding:12px; border-radius:6px; font-weight:600; font-size:14px; cursor:pointer; transition:background 0.2s ease;">확인</button>
        </div>
      </div>

      <!-- Admin Modal Overlay -->
      <div id="admin-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:9999; align-items:center; justify-content:center; backdrop-filter:blur(4px);">
        <div style="background:white; padding:32px; border-radius:12px; width:440px; max-width:calc(100vw - 32px); box-shadow:0 20px 40px rgba(0,0,0,0.2); box-sizing:border-box; font-family:'Noto Sans KR',sans-serif; position:relative; color: #333; max-height: 90vh; overflow-y: auto;">
          <button id="admin-modal-close-btn" style="position:absolute; top:16px; right:16px; background:none; border:none; font-size:22px; cursor:pointer; color:#999; line-height:1;">&times;</button>
          
          <style>
            #meeting-form label{display:block;margin:13px 0 0;font-size:13px;font-weight:600}
            #meeting-form :is(input:not([type=checkbox]),select,textarea){display:block;margin-top:6px;width:100%;min-width:0;padding:10px;box-sizing:border-box;border:1px solid #cbd7d0;border-radius:7px;font:inherit;font-weight:400;color:#253930;background:white}
            #meeting-form textarea{resize:vertical;line-height:1.65}
            #meeting-form .times{display:grid;grid-template-columns:1fr 1fr;gap:10px}
            #meeting-form fieldset{border:none;min-width:0;padding:0;margin:0}
            #meeting-form button{background:#2a6b52;color:white;border:0;border-radius:8px;font-weight:700;padding:13px;width:100%;cursor:pointer}
            #meeting-form button:disabled{opacity:.6}
            #meeting-form small{display:block;font-size:12px;color:#59695f;margin-top:6px}
          </style>
          <h3 style="color:#285d4b;margin:0">모임 일정 및 주제</h3>
          <form id="meeting-form">
            <label>일정 선택<select name="record"></select></label>
            <fieldset>
              <label>모임 날짜<input name="date" type="date" required></label>
              <div class="times">
                <label>시작<input type="time" name="start" required></label>
                <label>종료<input type="time" name="end" required></label>
              </div>
              <label>장소<input name="place" required></label>
              <label>지도 링크<input type="url" name="map" placeholder="https://"></label>
              <label>공지사항<textarea name="notice" rows="2"></textarea></label>
              <label>이달의 주제<input name="subject" required placeholder="도서명, 작품명 또는 자유 주제"></label>
              <label>주제 소개<textarea name="intro" rows="5" placeholder="이번 모임에서 함께 나눌 내용을 적어주세요."></textarea></label>
              <label>추가 안내<textarea name="extra" rows="3" placeholder="준비 사항이나 질문을 적어주세요."></textarea></label>
              <label>주제 이미지<input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif"></label>
              <label id="existing-photo"><input type="checkbox" name="remove"> 기존 이미지 삭제</label>
              <label>이미지 링크<input name="imageLink" type="url" placeholder="https://"></label>
              <small>첨부 이미지, 이미지 링크, 기본 독서 일러스트 순으로 표시합니다.</small>
              <label><input name="hidden" type="checkbox"> 홈페이지 미노출</label>
            </fieldset>
            <p role="status" style="color:#8b432f;font-size:14px"></p>
            <button type="submit">새 모임 등록</button>
          </form>
        </div>
      </div>



      `;

    // Add styles to Shadow Root
    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        position: fixed;
        top: 0;
        left: 0;
        z-index: 1000;
        width: 100%;
      }
      a {
        transition: color 0.2s ease;
      }
      a:hover {
        color: #1E4D3B !important;
      }
      .nav-links {
        display: flex;
        align-items: center;
        gap: 32px;
        font-size: 14px;
        font-weight: 500;
        color: oklch(0.4 0.02 60);
      }
      #club-bell{position:relative;display:grid;place-items:center;width:38px;height:38px;flex:none;background:#f1f1ee;border:none;border-radius:12px;color:#17241e;cursor:pointer;margin:-4px 0}
      #club-bell[hidden],#activity-menu[hidden]{display:none}
      #club-bell b{position:absolute;top:-9px;left:50%;transform:translateX(-50%);min-width:19px;padding:0 4px;box-sizing:border-box;font:bold 12px/19px system-ui;color:white;background:#0878ed;border-radius:20px}
      #activity-menu{position:absolute;right:max(12px,calc((100vw - 1200px)/2));top:calc(100% - 4px);width:min(375px,calc(100vw - 24px));box-sizing:border-box;border:1px solid #deded5;border-radius:15px;background:#fffef9;color:#27382e;box-shadow:0 12px 38px #28362822;font:14px/1.6 system-ui;overflow:hidden}
      #activity-menu header{padding:16px 18px 0;font-size:18px;font-weight:700}
      #activity-menu small{color:#547161;font:12px/1.6 system-ui}
      #activity-menu div{max-height:min(58vh,470px);overflow:auto;overscroll-behavior:contain;padding:12px 18px}
      #activity-menu a{display:grid;gap:3px;color:inherit;text-decoration:none;padding:12px 0;border-top:1px solid #e3e6de;overflow-wrap:anywhere}
      #activity-menu a:hover strong{text-decoration:underline}
      #activity-menu span{color:#555}
      @media(min-width:921px){.nav-links{margin-left:auto;margin-right:24px;gap:clamp(12px,2vw,30px)}}
      @media(max-width:920px){#club-bell{margin-left:auto;margin-right:20px}}
      .hamburger-btn {
        display: none;
        flex-direction: column;
        justify-content: space-between;
        width: 24px;
        height: 18px;
        background: transparent;
        border: none;
        cursor: pointer;
        padding: 0;
        z-index: 1001;
      }
      .hamburger-btn span {
        display: block;
        width: 100%;
        height: 2px;
        background-color: #2A6B52;
        border-radius: 2px;
        transition: transform 0.3s ease, opacity 0.3s ease;
      }
      .mobile-menu {
        display: none;
        width: 100%;
        background: oklch(0.98 0.008 80 / 0.95);
        backdrop-filter: blur(12px);
        border-top: 1px solid oklch(0.9 0.01 60);
        border-bottom: 1px solid oklch(0.9 0.01 60);
        box-sizing: border-box;
        padding: 20px 24px;
        flex-direction: column;
        gap: 16px;
        max-height: 0;
        overflow: hidden;
        transition: max-height 0.3s ease-in-out, opacity 0.2s ease-in-out, padding 0.3s ease-in-out;
        opacity: 0;
      }
      .mobile-menu.active {
        display: flex;
        max-height: 300px;
        opacity: 1;
      }
      .mobile-menu a {
        color: #2A6B52;
        text-decoration: none;
        font-size: 15px;
        font-weight: 600;
      }
      .hamburger-btn.active span:nth-child(1) {
        transform: translateY(8px) rotate(45deg);
      }
      .hamburger-btn.active span:nth-child(2) {
        opacity: 0;
      }
      .hamburger-btn.active span:nth-child(3) {
        transform: translateY(-8px) rotate(-45deg);
      }
      @media (max-width: 1050px) { .nav-links { gap: 16px; } }
      @media (max-width: 920px) {
        .nav-links {
          display: none;
        }
        .hamburger-btn {
          display: flex;
        }
      }
    `;
    shadow.appendChild(style);

    mountBell(shadow);
    setupMobileNav(shadow,isIndexPage);
    const authContainer = shadow.getElementById("auth-container");
    const loginModal = shadow.getElementById("login-modal");
    const closeBtn = shadow.getElementById("modal-close-btn");
    const submitBtn = shadow.getElementById("modal-submit-btn");
    const idInput = shadow.getElementById("login-id-input");
    const password = shadow.getElementById("login-password");
    for(const field of [idInput,password])field.addEventListener('keydown',e=>{
      if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(field===idInput)password.focus();else submitBtn.click();}
    });
    const signupCheck = shadow.getElementById("signup-check");
    const codeField = shadow.getElementById("code-field");
    const codeInput = shadow.getElementById("signup-code-input");
    const errorMsg = shadow.getElementById("modal-error-msg");

    const authContainerMobile = shadow.getElementById("auth-container-mobile");

    // Check login state
    const updateAuthState = () => {
      const savedUser = window.readersAccess.user?.replaceAll("&","&amp;").replaceAll("<","&lt;");
      const makeAuthHTML = (isMobile) => {
        if (savedUser) {
          return `
            <span style="color:#2A6B52; font-weight:600; font-size:${isMobile ? '14px' : '13px'};">${savedUser} 님</span>
            <a class="member-profile" href="/mypage.html" style="color:#285c49;text-decoration:none;font-weight:600;font-size:14px">MyPage</a>
            ${window.readersAccess.admin ? `<button type="button" class="admin-btn" style="background:#2A6B52;border:1px solid #2A6B52;color:white;padding:6px 12px;border-radius:6px;cursor:pointer;font-weight:600;font-size:12px;font-family:inherit;line-height:1.2;">관리자</button>` : ""}
          `;
        } else {
          return `
            <button class="login-btn" style="background:#2A6B52; color:white; border:none; padding:8px 16px; border-radius:6px; cursor:pointer; font-weight:600; font-size:13px; font-family:'Noto Sans KR',sans-serif; transition:background 0.2s ease;">로그인</button>
          `;
        }
      };

      if (authContainer) authContainer.innerHTML = makeAuthHTML(false);
      if (authContainerMobile) authContainerMobile.innerHTML = makeAuthHTML(true);

      shadow.querySelectorAll('.admin-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          hamburgerBtn.classList.remove('active');
          mobileMenu.classList.remove('active');
          window.dispatchEvent(new CustomEvent('open-admin-modal'));
        });
      });
      // Attach login listener
      shadow.querySelectorAll(".login-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          errorMsg.style.display = "none";
          idInput.value = "";
          signupCheck.checked = false;
          codeField.style.display = "none";
          codeInput.value = "";
          loginModal.style.display = "flex";
          hamburgerBtn.classList.remove("active");
          mobileMenu.classList.remove("active");
        });
      });
    };

    window.addEventListener('readers-request-login', () => {
      errorMsg.textContent = '이 내용은 로그인 후 읽을 수 있습니다.';
      errorMsg.style.display = 'block';
      signupCheck.checked = false; codeField.style.display = 'none';
      loginModal.style.display = 'flex'; idInput.focus();
    });
    window.addEventListener('readers-login', updateAuthState);
    window.addEventListener('readers-logout', updateAuthState);

    // Close Modals
    closeBtn.addEventListener("click", () => {
      password.value = ""; loginModal.style.display = "none";
    });
    // Toggle Sign-up Code field
    signupCheck.addEventListener("change", () => {
      if (signupCheck.checked) {
        codeField.style.display = "block";
      } else {
        codeField.style.display = "none";
      }
    });

    // Submit login/registration
    submitBtn.addEventListener("click", async () => {
      const idVal = idInput.value.trim();
      errorMsg.style.display = "none";

      if (!idVal) {
        errorMsg.textContent = "ID(이름)를 입력해 주세요.";
        errorMsg.style.display = "block";
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "처리 중...";

      try {
        await window.readersAccess.login(idVal, signupCheck.checked, codeInput.value.trim(), password.value);

        // Successfully logged in/registered
        localStorage.setItem("readers_user_id", window.readersAccess.user);
        password.value = ""; loginModal.style.display = "none";
        updateAuthState();
        
        window.dispatchEvent(new CustomEvent("readers-login", { detail: idVal }));
        window.readersAccess.resume();
      } catch (err) {
        errorMsg.textContent = err.message || err.toString();
        errorMsg.style.display = "block";
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "확인";
      }
    });

    const adminModal=shadow.getElementById('admin-modal');
    const form=shadow.getElementById('meeting-form');
    const record=form.elements.record, save=form.querySelector('button'), feedback=form.querySelector('[role=status]');
    const fieldset=form.querySelector('fieldset');
    const keys=['date','start','end','place','map','notice','subject','intro','extra','imageLink'];
    let meetings=[],busy=false;
    const selected=()=>meetings.find(m=>m.id===record.value);
    function fillMeeting(){
      const m=selected();
      for(const k of keys)form.elements.namedItem(k).value=m?.[k]||({start:'15:00',end:'18:00'}[k]||'');
      form.elements.namedItem('hidden').checked=!!m?.hidden;
      form.elements.photo.value='';
      form.elements.namedItem('remove').checked=false;
      shadow.getElementById('existing-photo').style.display=m?.fileName?'block':'none';
      save.textContent=m?'수정 저장':'새 모임 등록';
      feedback.textContent='';
    }
    record.onchange=fillMeeting;
    shadow.getElementById('admin-modal-close-btn').onclick=()=>{adminModal.style.display='none';};
    window.addEventListener('open-admin-modal',async()=>{
        if(!await window.readersAccess.verify(false,true))return;
      if(busy||!window.readersAccess.admin)return;
      adminModal.style.display='flex';
      adminModal.firstElementChild.scrollTop=0;
      busy=fieldset.disabled=record.disabled=save.disabled=true;
      meetings=[];record.replaceChildren(new Option('새 모임 등록',''));fillMeeting();
      feedback.textContent='일정을 불러오는 중…';
      try{
        const response=await fetch('/api/meetings?admin=1',{cache:'no-store'});
        const data=await response.json();
        if(!response.ok)throw Error(data.error);
        if(!window.readersAccess.admin)return;
        meetings=data.rows;
        for(const m of [...meetings].reverse())record.add(new Option([m.date,m.start,m.subject,m.hidden?'(미노출)':''].join(' '),m.id));
        const next=meetings.find(m=>!m.hidden&&Date.parse(m.date+'T'+m.end+':00+09:00')>Date.now());
        record.value=next?.id||'';
        fillMeeting();fieldset.disabled=record.disabled=save.disabled=false;
      }catch(e){feedback.textContent=e.message;}
      finally{busy=false;}
    });
    form.onsubmit=async event=>{
      event.preventDefault();
      if(busy||!window.readersAccess.admin)return;
      const data=Object.fromEntries(keys.map(k=>[k,form.elements.namedItem(k).value.trim()]));
      if(data.start>=data.end){feedback.textContent='종료 시간을 시작 시간보다 늦게 설정해 주세요.';return;}
      Object.assign(data,{id:record.value,version:selected()?.version,hidden:form.elements.namedItem('hidden').checked,remove:form.elements.namedItem('remove').checked});
      const file=form.elements.photo.files[0];
      busy=fieldset.disabled=record.disabled=save.disabled=true;
      feedback.textContent='저장 중…';
      try{
        if(file){
          if(!/\.(png|jpe?g|gif|webp)$/i.test(file.name))throw Error('이미지를 선택해 주세요.');
          [data.file]=await window.prepareClubFiles([file],msg=>feedback.textContent=msg);
        }
        const response=await fetch('/api/meetings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
        const result=await response.json();
        if(!response.ok||!result.success)throw Error(result.error||'저장 실패');
        adminModal.style.display='none';
        window.dispatchEvent(new CustomEvent('readers-meeting-added',{detail:result}));
        alert('모임 일정을 저장했습니다.');
      }catch(e){feedback.textContent=e.message;}
      finally{busy=fieldset.disabled=record.disabled=save.disabled=false;}
    };



    // Reset the topic view even when clicking the current section's link again.
    shadow.addEventListener('click', (event) => {
      const link = event.target.closest('a[href]');
      if (link && /#(?:notice|book|discussion|archive)?$/.test(link.getAttribute('href'))) {
        window.dispatchEvent(new CustomEvent('readers-show-topic-list'));
      }
    });

    const hamburgerBtn = shadow.getElementById("hamburger-btn");
    const mobileMenu = shadow.getElementById("mobile-menu");
    
    if (hamburgerBtn && mobileMenu) {
      hamburgerBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        hamburgerBtn.classList.toggle("active");
        mobileMenu.classList.toggle("active");
      });
      
      // Close menu when clicking outside
      document.addEventListener("click", (e) => {
        if (!this.contains(e.target)) {
          hamburgerBtn.classList.remove("active");
          mobileMenu.classList.remove("active");
        }
      });
      
      // Close menu when clicking any link inside the mobile menu
      mobileMenu.querySelectorAll("a").forEach(link => {
        link.addEventListener("click", () => {
          hamburgerBtn.classList.remove("active");
          mobileMenu.classList.remove("active");
        });
      });
    }

    updateAuthState();
  }
}

customElements.define('readers-nav', ReadersNav);
customElements.define('club-footer',class extends HTMLElement{
  connectedCallback(){
    if(this.shadowRoot)return;
    this.attachShadow({mode:'open'}).innerHTML=`
      <style>
        :host{display:block;width:100%;margin-top:auto}
        footer{text-align:center;background:#f9f7f1;color:#666257;padding:40px 16px 42px;border-top:1px solid #e2ded4;font:13px/1.7 system-ui,sans-serif;word-break:keep-all}
        strong{display:block;color:#284c3e;font:700 21px Georgia,serif;margin-bottom:8px}
        small{display:block;margin-top:8px;font-size:12px}
      </style>
      <footer><strong>Book Club</strong>매달 한 권, 함께 읽고 이야기 나누는 모임
      <small>© 2026 Book Club. All rights reserved.</small></footer>`;
  }
});
function boardURL(month,page){
  const q=new URLSearchParams();
  if(month&&/^\d{4}-\d{2}$/.test(month))q.set('month',month);
  if(Number.isSafeInteger(page)&&page>1)q.set('page',String(page));
  return '/topic-list.html'+(q.size?'?'+q:'')+'#list';
}


class ReadersArchive extends HTMLElement {
  connectedCallback() {
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          display: block;
          width: 100%;
        }
        #archive-grid {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 32px 24px;
          width: 100%;
        }
        .archive-item {
          display: flex;
          flex-direction: column;
          opacity: 0;
          transform: translateY(15px);
          transition: opacity 0.5s ease, transform 0.5s ease;
          width: min(260px, calc((100% - 96px) / 5)); min-width: 0;
        }
        .book-cover-wrap {
          width: 100%;
          aspect-ratio: 13 / 19;
          border-radius: 8px;
          overflow: hidden;
          margin-bottom: 12px;
          box-shadow: 0 8px 24px rgba(0,0,0,0.06);
          background: #fcfcfc;
        }
        .book-title {
          font-size: 14px;
          font-weight: 600;
          margin-bottom: 4px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-family: 'Noto Sans KR', sans-serif;
          text-align: left;
          width: 100%;
        }
        .book-meta {
          font-size: 12px;
          color: oklch(0.5 0.02 60);
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-family: 'Noto Sans KR', sans-serif;
          width: 100%;
        }
        @media (max-width: 767px) {
          .archive-item { width: min(260px, 100%); }
          .book-title {
            font-size: 13px;
          }
          .book-meta {
            font-size: 11px;
          }
        }
      </style>
      <div id="archive-grid">
        <div style="width: 100%; text-align: center; color: oklch(0.5 0.02 60); font-size: 14px; padding: 40px 0;">도서 목록을 불러오는 중입니다...</div>
      </div>
      <div style="text-align:center;margin-top:48px;">
        <button id="more-archive-btn" style="display:none;background:none;border:none;color:#2A6B52;font-size:15px;font-weight:700;cursor:pointer;padding:12px 28px;transition:all 0.2s ease;font-family:'Fredoka',sans-serif;letter-spacing:0.05em;border:2px solid #2A6B52;border-radius:30px;">more →</button>
      </div>
    `;

    let archiveData = [];
    const pageSize = 5;
    let visibleCount = pageSize;

    const grid = shadow.querySelector("#archive-grid");
    const btn = shadow.querySelector("#more-archive-btn");

    btn.addEventListener("mouseenter", () => {
      btn.style.background = "#2A6B52";
      btn.style.color = "#fff";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.background = "none";
      btn.style.color = "#2A6B52";
    });

    const fetchWithTimeout = (url, options = {}, timeout = 8000) => {
      return Promise.race([
        fetch(url, options),
        new Promise((_, reject) => setTimeout(() => reject(new Error('요청 시간 초과 (Timeout)')), timeout))
      ]);
    };

    const renderArchive = () => {
      grid.innerHTML = "";
      const slice = archiveData.slice(0, visibleCount);
      slice.forEach(book => {
        const dateVal = book.date || book.data;
        const dObj = new Date(dateVal);
        let monthString = "";
        if (dObj && !isNaN(dObj)) {
          monthString = `${dObj.getMonth() + 1}월 모임`;
        } else {
          monthString = dateVal || "";
        }

        const item = document.createElement("div");
        item.className = "archive-item";
        
        item.innerHTML = '<div class="book-cover-wrap"></div><div class="book-title"></div><div class="book-meta"><span></span><span style="font-size:11px;opacity:0.8"></span></div>';
        const wrap=item.querySelector('.book-cover-wrap');
        const img=new Image();
        img.alt=book.name;
        img.style.cssText='width:100%;height:100%;object-fit:cover;display:block';
        img.onerror=()=>{wrap.textContent='이미지 없음';};
        if(book.url){img.src=book.url;wrap.append(img);}else wrap.textContent='이미지 없음';
        item.querySelector('.book-title').textContent=book.name;
        item.querySelector('.book-meta span').textContent=monthString;
        item.querySelector('.book-meta span:last-child').textContent=book.author;
        grid.appendChild(item);
        
        setTimeout(() => {
          item.style.opacity = "1";
          item.style.transform = "translateY(0)";
        }, 30);
      });

      if (visibleCount < archiveData.length) {
        btn.style.display = "inline-block";
      } else {
        btn.style.display = "none";
      }
    };

    btn.addEventListener("click", () => {
      if (!window.readersAccess.require(() => btn.click())) return;
      visibleCount += pageSize;
      renderArchive();
    });

    localStorage.removeItem('readers_archive_cache');
    fetchWithTimeout('/api/archive', {cache:'no-store'}, 18000)
      .then(res => { if (!res.ok) throw Error('목록을 불러오지 못했습니다.'); return res.json(); })
      .then(data => {
        if (!Array.isArray(data)) throw Error('목록을 확인할 수 없습니다.');
        archiveData = data;
        renderArchive();
        if (!data.length) grid.textContent = '등록된 책이 없습니다.';
      })
      .catch(err => {
        console.error("Background sync failed", err);
        // If there is no cache loaded, show the error message to the user
        if (archiveData.length === 0) {
          grid.innerHTML = `
            <div style="width: 100%; text-align: center; color: #ff4d4f; font-size: 14px; padding: 40px 0; font-family:'Noto Sans KR',sans-serif;">
              목록을 불러오지 못했습니다.<br>
              <span style="font-size:12px; color:oklch(0.5 0.02 60); display:inline-block; margin-top:8px;">상세 오류: ${err.message || err.toString()}</span>
            </div>
          `;
        }
      });
  }
}
customElements.define('readers-archive', ReadersArchive);



const topicCommentCounts = new Map();
let countsRequest;
async function loadTopicCommentCount(topicId) {
  const previous=topicCommentCounts.get(topicId);
  if(!countsRequest)countsRequest=topicRequestJSON('/api/content?action=getCommentCounts',{},45000)
    .finally(()=>{countsRequest=null;});
  const counts=await countsRequest;
  if(topicCommentCounts.get(topicId)===previous)topicCommentCounts.set(topicId,{count:counts[topicId]||0});
  return topicCommentCounts.get(topicId)?.count||0;
}
function writeComment(data){
  return topicRequestJSON('/api/comment-write',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},65000);
}
const commentDrafts = new Map();
function mountTopicComments(container, topic) {
  const topicId = topic['Topic ID'];
  const state = commentDrafts.get(topicId) || {draft:'',pending:false};
  if(topicId) commentDrafts.set(topicId,state);
  const section = document.createElement('section');
  section.className='topic-comments';
  section.style.cssText='margin-top:28px;padding-top:22px;border-top:1px solid #E5E7EB';
  section.innerHTML='<style>.topic-comments textarea:focus{outline:2px solid #2A6B52;outline-offset:2px}.topic-comments button:disabled{opacity:.5;cursor:wait}.comment-entry{padding:14px 0;border-bottom:1px solid #eee;overflow-wrap:anywhere}.comment-meta{font-size:12px;color:#777;margin-bottom:8px}.comment-body{font-size:14px;line-height:1.7;white-space:pre-wrap}</style><div style="display:flex;align-items:center;justify-content:space-between"><h3 style="font-size:16px;color:#2A6B52">댓글 <span class="count"></span></h3><button type="button" class="refresh" style="background:none;border:0;color:#2A6B52;padding:8px;cursor:pointer">새로고침</button></div><div class="list" aria-live="polite">댓글을 불러오는 중입니다…</div><form style="margin-top:20px"><label style="font-size:13px">댓글 작성<textarea rows="3" maxlength="3000" required placeholder="함께 나누고 싶은 생각을 적어 주세요." style="display:block;width:100%;box-sizing:border-box;margin:8px 0;padding:12px;border:1px solid #D1D5DB;border-radius:8px;font:inherit;resize:vertical"></textarea></label><div style="display:flex;justify-content:space-between;align-items:center"><span class="limit" style="font-size:12px;color:#777"></span><button type="submit" style="background:#2A6B52;color:white;border:0;border-radius:8px;padding:10px 18px;cursor:pointer">댓글 등록</button></div></form><p class="status" role="status" style="font-size:13px;line-height:1.6;color:#777"></p>';
  container.append(section);
  const list=section.querySelector('.list'), status=section.querySelector('.status'), form=section.querySelector('form'), input=section.querySelector('textarea'), submit=form.querySelector('button'), refresh=section.querySelector('.refresh');
  let loading=false, comments=[];
  input.addEventListener('focus',()=>{if(window.readersAccess.needsSetup)window.readersAccess.verify();});
  input.value=state.draft;
  const sync=()=>{submit.disabled=loading||state.pending;refresh.disabled=loading||state.pending;input.readOnly=state.pending;submit.textContent=state.pending?'등록 중…':'댓글 등록';section.querySelector('.limit').textContent=input.value.length+' / 3000';};
  input.addEventListener('input',()=>{state.draft=input.value;sync();});
  const paint=()=>{
    topicCommentCounts.set(topicId, {count: comments.length});
    list.replaceChildren();section.querySelector('.count').textContent='('+comments.length+')';
    if(!comments.length) list.textContent='아직 댓글이 없습니다. 첫 생각을 나눠 주세요.';
    comments.forEach(c=>{const article=document.createElement('article');article.className='comment-entry';const meta=document.createElement('div');meta.className='comment-meta';meta.textContent=c.AuthorID+' · '+c.CreatedAt;const body=document.createElement('div');body.className='comment-body';body.textContent=c.Content;article.append(meta,body);list.append(article);watchComment(article,topicId,c['Comment ID']);
      if(c.AuthorID!==window.readersAccess.user||!c['Comment ID'])return;
      const controls=document.createElement('div');
      article.append(controls);
      const action=(label,fn)=>{
        const btn=document.createElement('button');
        btn.type='button';btn.textContent=label;
        btn.style.cssText='background:none;color:#285d4b;padding:8px 14px 4px 0;font:inherit;font-size:13px;border:none;cursor:pointer';
        btn.onclick=()=>{if(!state.pending&&!loading)fn();};controls.append(btn);
      };
      const change=async (remove,field)=>{
        if(!await window.readersAccess.verify())return;
        const content=field?.value.trim();
        if(remove&&!confirm('이 댓글을 삭제할까요?'))return;
        if(!remove&&!content){field.focus();return;}
        state.pending=true;sync();if(field)field.readOnly=true;
        status.textContent='처리 중…';
        try{
          const result=await writeComment({action:remove?'deleteComment':'updateComment',topicId,commentId:c['Comment ID'],content});
          if(!result.success)throw Error();
          if(remove)comments=comments.filter(item=>item!==c);
          else c.Content=content;
          paint();status.textContent=remove?'댓글을 삭제했습니다.':'댓글을 수정했습니다.';
        }catch{status.textContent='댓글 변경 결과를 확인하지 못했습니다. 새로고침해 주세요.';}
        finally{state.pending=false;sync();if(field)field.readOnly=false;}
      };
      action('수정',()=>{
        const field=document.createElement('textarea');
        field.rows=3;field.maxLength=3000;field.value=c.Content;
        field.setAttribute('aria-label','댓글 수정');field.style.cssText=input.style.cssText;
        body.replaceChildren(field);controls.replaceChildren();
        action('저장',()=>change(false,field));action('취소',paint);field.focus();
      });
      action('삭제',()=>change(true));
    });
  };
  const load=async()=>{
    if(loading||state.pending)return;
    loading=true;sync();
    try{const rows=await topicRequestJSON(NAV_API_URL+'?action=getComments&topicId='+encodeURIComponent(topicId)+'&_='+Date.now(),{},45000);if(!Array.isArray(rows))throw Error(rows?.error||'댓글 조회에 실패했습니다.');comments=rows;paint();}
    catch(e){status.textContent=e.message;list.textContent='댓글을 불러오지 못했습니다. 새로고침을 눌러 주세요.';}
    finally{loading=false;sync();}
  };
  state.onFinish=()=>{input.value=state.draft;sync();if(section.isConnected)load();};
  if(!topicId){form.hidden=true;refresh.hidden=true;list.textContent='페이지를 새로고침한 후 토픽을 다시 열어 주세요.';return;}
  refresh.addEventListener('click',()=>{status.textContent='';load();});
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(loading||state.pending)return;
    const id=localStorage.getItem('readers_user_id'),content=input.value.trim();
    if(!id||!content){status.textContent=!id?'상단에서 로그인한 후 댓글을 등록해 주세요.':'댓글 내용을 입력해 주세요.';return;}
    if(!await window.readersAccess.verify())return;
    state.pending=true;sync();status.textContent='';
    try{const result=await writeComment({action:'addComment',topicId,content});
      if(!result.success||!result.comment?.['Comment ID'])throw Error(result.error||'등록 결과를 확인하지 못했습니다.');
      comments.push(result.comment);paint();state.draft='';input.value='';status.textContent='댓글이 등록되었습니다.';
    }catch(e){status.textContent=e.message+' 저장되었을 수 있으니 새로고침으로 목록을 확인한 후 다시 등록해 주세요.';}
    finally{state.pending=false;sync();if(!section.isConnected)state.onFinish();}
  });
  sync();load();
}


function topicMonthKey(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4})(?:[-./]\s*|년\s*)?(\d{1,2})(?:[-./월]|\d{2}$)/);
  if (!match || +match[2] < 1 || +match[2] > 12) return '';
  return match[1] + '-' + match[2].padStart(2, '0');
}
function currentTopicMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  return parts.find(p=>p.type==='year').value + '-' + parts.find(p=>p.type==='month').value;
}

function pastTopicMonths(currentMonth) {
  const [year, month] = currentMonth.split('-').map(Number);
  const months = [];
  for (let index = year * 12 + month - 2; index >= 2026 * 12 + 8; index--) {
    months.push(Math.floor(index / 12) + '-' + String(index % 12 + 1).padStart(2, '0'));
  }
  return months;
}
function topicMonthLabel(month) {
  const [year, number] = month.split('-');
  return year + '년 ' + Number(number) + '월';
}

class ReadersTopics extends HTMLElement {
  disconnectedCallback() {
    this.stopRail?.();this.cleanupTopicMonth?.();
    window.removeEventListener('readers-open-topic-pdf', this.openTopicPdf);
  }
  connectedCallback() {
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          display: block;
          width: 100%;
          font-family: 'Noto Sans KR', sans-serif;
        }
        .topic-month-toolbar {
          display:grid;
          grid-template-columns:minmax(0,1fr) auto auto;
          align-items:end;
          gap:12px;
          margin-bottom:18px;
        }
        .topic-month-toolbar slot{display:block;min-width:0}
        .topic-month-select{grid-column:3;grid-row:1;justify-self:end}
        @media(max-width:960px){
          .topic-month-toolbar{grid-template-columns:minmax(0,1fr) auto}
          .topic-month-select{grid-column:2}
          .topic-month-toolbar .rail-controls{grid-column:1/-1;grid-row:2}
        }
        @media(max-width:600px){
          .topic-month-toolbar{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center}
          .topic-month-toolbar slot{flex-basis:100%}
          .topic-month-select{margin-left:auto}
        }
        .topic-month-select {
          box-sizing: border-box;
          max-width: 100%;
          padding: 10px 14px;
          border: 1px solid #CBD5D1;
          border-radius: 8px;
          background: white;
          color: #2A6B52;
          font: inherit;
          font-size: 14px;
          cursor: pointer;
        }
        .topic-month-select:focus-visible {
          outline: 2px solid #2A6B52;
          outline-offset: 2px;
        }
        .topic-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
          width: 100%;
        }
        .topic-item {
          background: #FFFFFF;
          border: 1px solid #E5E7EB;
          border-radius: 12px;
          padding: 18px 22px;
          display: flex;
          align-items: center;
          gap: 20px;
          box-sizing: border-box;
          cursor: pointer;
          transition: all 0.22s cubic-bezier(0.4, 0, 0.2, 1);
          box-shadow: 0 1px 3px rgba(0,0,0,0.03);
          user-select: none;
        }
        .topic-item:hover {
          background: #fffdf8;
          border-color: #2A6B52;
          transform: translateY(-2px);
          box-shadow: 0 6px 18px rgba(42, 107, 82, 0.08);
        }
        .topic-item:hover .topic-title {
          color: #2A6B52;
        }
        .topic-item:hover .arrow-icon {
          transform: translateX(4px);
          color: #2A6B52;
        }
        .book-badge {
          background: #f2efe8;
          color: #2A6B52;
          font-weight: 700;
          padding: 6px 14px;
          border-radius: 6px;
          font-size: 13px;
          min-width: 90px;
          max-width: 160px;
          text-align: center;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          flex-shrink: 0;
        }
        .topic-main {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }
        .topic-title {
          display: flex;
          align-items: baseline;
          gap: 6px;
          min-width: 0;
          font-size: 16px;
          color: #1F2937;
          font-weight: 600;
          line-height: 1.4;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          transition: color 0.15s ease;
        }
        .topic-subject {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .topic-comment-count {
          flex-shrink: 0;
          color: #2A6B52;
        }
        .topic-meta {
          display: flex;
          align-items: center;
          gap: 16px;
          flex-shrink: 0;
        }
        .user-id {
          font-size: 13px;
          color: #4B5563;
          white-space: nowrap;
          font-weight: 600;
        }
        .topic-date {
          font-size: 12px;
          color: #9CA3AF;
          white-space: nowrap;
        }
        .arrow-icon {
          font-size: 16px;
          color: #D1D5DB;
          font-weight: 700;
          transition: transform 0.2s ease, color 0.2s ease;
          flex-shrink: 0;
          margin-left: 4px;
        }

        /* Detail View Styles */
        .topic-detail-view {
          background: #FFFFFF;
          border: 1px solid #E5E7EB;
          border-radius: 12px;
          padding: 28px 32px;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
          animation: fadeIn 0.25s ease-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .detail-heading{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:baseline}
        .detail-heading .topic-date{font-size:14px;color:#657166;text-align:right}
        @media(max-width:580px){
          .detail-heading .topic-date{font-size:12px}
          .detail-heading .date-label{display:none}
        }
        .back-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: #F3F4F6;
          color: #374151;
          border: 1px solid #E5E7EB;
          padding: 8px 16px;
          border-radius: 6px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
          font-family: inherit;
        }
        .back-btn:hover {
          background: #2A6B52;
          color: #FFFFFF;
          border-color: #2A6B52;
        }
        .detail-meta-bar {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 16px;
        }
        .detail-badge {
          background: #E8F0ED;
          color: #2A6B52;
          font-weight: 700;
          padding: 6px 12px;
          border-radius: 6px;
          font-size: 14px;
          overflow-wrap: anywhere;
          min-width: 0;
        }
        .detail-writer-info {
          font-size: 13px;
          color: #6B7280;
        }
        .detail-writer-info strong {
          color: #1F2937;
          font-weight: 600;
        }
        .detail-title {
          font-size: 22px;
          font-weight: 700;
          color: #111827;
          line-height: 1.4;
          margin: 0;
          padding-bottom: 24px;
          overflow-wrap: anywhere;
          border-bottom: 1px solid #E5E7EB;
          font-family: 'Noto Sans KR', sans-serif;
        }
        .detail-content-box {
          padding: 28px 0;
          min-height: 160px;
        }
        .detail-body.is-empty {
          color: #9CA3AF;
          font-size: 14px;
        }
        .detail-body {
          font-size: 15px;
          line-height: 1.75;
          color: #2D3748;
          white-space: pre-wrap;
          word-break: break-word;
          margin: 0;
        }
        .detail-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding-top: 20px;
          border-top: 1px solid #F3F4F6;
          margin-top: 24px;
          flex-wrap: wrap;
        }
        .detail-action-buttons {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .action-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 16px;
          border-radius: 6px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
          font-family: inherit;
        }
        .action-btn svg {
          vertical-align: middle;
        }
        .action-btn.edit-btn {
          background: #FFFFFF;
          color: #2A6B52;
          border: 1.5px solid #2A6B52;
        }
        .action-btn.edit-btn:hover {
          background: #2A6B52;
          color: #FFFFFF;
        }
        .action-btn.delete-btn {
          background: #FFF5F5;
          color: #E53E3E;
          border: 1.5px solid #FEB2B2;
        }
        .action-btn.delete-btn:hover {
          background: #E53E3E;
          color: #FFFFFF;
          border-color: #E53E3E;
        }

        @media (max-width: 680px) {
          .topic-item {
            flex-direction: column;
            align-items: flex-start;
            gap: 10px;
            padding: 16px;
          }
          .book-badge {
            align-self: flex-start;
            min-width: unset;
            max-width: 100%;
          }
          .topic-meta {
            width: 100%;
            justify-content: space-between;
          }
          .arrow-icon {
            display: none;
          }
          .topic-detail-view {
            padding: 20px 18px;
          }
          .detail-title {
            font-size: 18px;
          }
          .detail-footer {
            flex-direction: column-reverse;
            align-items: stretch;
            gap: 12px;
          }
          .detail-action-buttons {
            width: 100%;
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
          }
          .action-btn {
            justify-content: center;
            padding: 10px;
          }
          .back-btn {
            justify-content: center;
            width: 100%;
            padding: 10px;
          }
        }
        .topic-list.cards{display:grid;grid-auto-flow:column;grid-auto-columns:calc((100% - 56px)/5);gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:5px 0 10px}
        .cards::-webkit-scrollbar{display:none}
        .cards .topic-item{color:inherit;text-decoration:none;scroll-snap-align:start;min-width:0;display:flex;flex-direction:column;align-items:stretch;padding:20px 17px;gap:17px}
        .cards .topic-item:focus-visible{outline:2px solid #285d4b;outline-offset:-3px}
        .cards .book-badge{align-self:flex-start;box-sizing:border-box;max-width:100%;min-width:0;padding:5px 10px}
        .cards .topic-main{gap:10px}
        .cards .topic-title{align-items:flex-start;font:700 18px/1.5 'Noto Serif KR',serif;white-space:normal}
        .cards .topic-subject,.cards .topic-preview{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;overflow-wrap:anywhere;white-space:normal}
        .cards .topic-preview{color:#61605b;font-size:14px;line-height:1.75}
        .cards .topic-meta{gap:5px;justify-content:space-between;border-top:1px solid #eeeae3;padding-top:12px}
        .cards .topic-date{color:#77746c}
        .cards .user-id{overflow:hidden;text-overflow:ellipsis}
        .cards .arrow-icon{display:none}
        .rail-controls{display:flex;gap:6px;margin-right:auto}
        .rail-controls[hidden]{display:none}
        .rail-controls button{border:1px solid #d3d3cd;background:white;color:#285d4b;font:inherit;font-size:13px;border-radius:20px;padding:7px 11px;cursor:pointer}
        @media(max-width:1099px){.topic-list.cards{grid-auto-columns:calc((100% - 42px)/4)}}
        @media(max-width:900px){.topic-list.cards{grid-auto-columns:calc((100% - 28px)/3)}}
        @media(max-width:700px){.topic-list.cards{grid-auto-columns:calc((100% - 14px)/2)}}
        @media(max-width:510px){.topic-list.cards{grid-auto-columns:87%}.rail-controls button{padding:7px 9px;font-size:12px}.topic-month-toolbar{gap:6px}.topic-month-select{font-size:13px;padding:8px}}
        :host([reader]){--edge:clamp(18px,3vw,46px);color:#29382e}
        :host([reader]) .topic-detail-view{padding:30px var(--edge);border-radius:0;border:0;background:#fffdf4;box-shadow:0 4px 12px #533d2010}
        :host([reader]) :is(.detail-content-box > :not(.pages),.detail-footer,.reviews){max-width:1124px;margin-inline:auto}
        :host([reader]) .reviews{padding-inline:var(--edge)}
        :host([reader]) .detail-title{font:700 clamp(24px,3vw,34px)/1.45 'Gowun Batang',serif;border:0;padding:0}
        :host([reader]) .detail-content-box{padding:22px 0 0}
        .pages{margin:0 calc(-1 * var(--edge));border-block:1px solid #e5decd}
        .pages section{display:flex;flex-direction:column;min-width:0;padding:26px var(--edge) 34px}
        .pages h3{font:700 clamp(18px,2vw,22px)/1.5 "Gowun Batang",serif;margin:0 0 16px}
        .pages b{font:italic 700 18px Georgia;color:#34725a;margin-right:10px}
        .pages .detail-body{--line:34px;font:400 18px/var(--line) 'Gowun Batang',serif;color:#283831;overflow-wrap:anywhere;flex:1;min-height:calc(4 * var(--line));background:repeating-linear-gradient(transparent 0 calc(var(--line) - 1px),#adc2bb91 calc(var(--line) - 1px) var(--line))}
        .pages .is-empty{color:#837f73;font-size:15px}
        @media(min-width:900px){
          .pages{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:linear-gradient(90deg,#fffaf0,#fffdf4 44%,#f8f3e6 48%,#eae3d2 49.7%,#cfc6b3 50%,#eae3d2 50.3%,#f8f3e6 52%,#fffdf4 56%,#fffaf0)}
          .pages .detail-body{min-height:340px}
        }
        @media(max-width:899px){.pages section+section{border-top:1px dashed #c6bfab}.pages .detail-body{font-size:17px;--line:32px}}
        .reviews{margin-top:56px}
        .reviews h2{font:700 23px 'Gowun Batang',serif;padding-bottom:16px;border-bottom:2px solid #48604f;margin:0}
        .reviews a{display:grid;grid-template-columns:20% minmax(0,1fr) auto;gap:16px;align-items:center;padding:18px 4px;border-bottom:1px solid #dad7cb;color:inherit;text-decoration:none}
        .reviews a:hover strong{color:#285d4b;text-decoration:underline}
        .reviews span,.reviews small,.reviews strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .reviews span{color:#285d4b;font-size:14px}
        .reviews small{color:#716e64}
        @media(max-width:650px){.reviews a{grid-template-columns:minmax(0,1fr) auto;gap:7px}.reviews strong{grid-row:2;grid-column:1/-1}.reviews small{max-width:130px}}
      </style>
      <div id="topics-root">
        <slot name="intro"></slot>
        <div id="topics-container" class="topic-list">
          <div style="text-align: center; color: oklch(0.5 0.02 60); font-size: 14px; padding: 40px 0;">토픽 목록을 불러오는 중입니다...</div>
        </div>
      </div>
    `;

    let topicsData = [];
    let currentDetailItem = null;
    const reader=this.hasAttribute('reader');
    const detailURL=id=>'/topic.html?id='+encodeURIComponent(id);
    const initialMonth=new URLSearchParams(location.search).get('month');
    let selectedTopicMonth=[currentTopicMonth(),...pastTopicMonths(currentTopicMonth())].includes(initialMonth)?initialMonth:''; // Empty means automatic. Respect explicit choices, including empty months.
    const activeTopicMonth = () => {
      if (selectedTopicMonth) return selectedTopicMonth;
      const current = currentTopicMonth();
      const hasPosts = month => topicsData.some(item => topicMonthKey(item.Date || item.date) === month);
      if (hasPosts(current)) return current;
      const previous = pastTopicMonths(current)[0];
      return previous && hasPosts(previous) ? previous : current;
    };
    this.openTopicPdf = () => {
      if (!window.readersAccess.require(this.openTopicPdf)) return;
      const month = activeTopicMonth();
      if(/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(month))window.open('/topics/'+month+'/', '_blank', 'noopener');
    };
    window.addEventListener('readers-open-topic-pdf', this.openTopicPdf);
    const root = shadow.getElementById("topics-root");

    const CACHE_KEY = "readers_topics_cache_v2";
    const DELETED_KEY = "readers_topics_deleted";
    const EDITED_KEY = "readers_topics_edited";

    const getDeletedList = () => {
      try {
        return JSON.parse(localStorage.getItem(DELETED_KEY) || "[]");
      } catch (e) {
        return [];
      }
    };

    const getEditedList = () => {
      try {
        return JSON.parse(localStorage.getItem(EDITED_KEY) || "[]");
      } catch (e) {
        return [];
      }
    };

    const isSameTopic = (a, b) => {
      if (!a || !b) return false;
      if (a["Topic ID"] && b["Topic ID"]) return a["Topic ID"] === b["Topic ID"];
      const aSub = String(a.Subject || a.subject || a.Title || a.title || '').trim();
      const bSub = String(b.Subject || b.subject || b.Title || b.title || '').trim();
      const aBook = String(a.Book || a.book || '').trim();
      const bBook = String(b.Book || b.book || '').trim();
      const aID = String(a.ID || a.id || a.Writer || a.writer || '').trim();
      const bID = String(b.ID || b.id || b.Writer || b.writer || '').trim();
      return aSub === bSub && aBook === bBook && aID === bID;
    };

    const applyLocalOverrides = (rawList) => {
      const deleted = getDeletedList();
      const edited = getEditedList();

      let list = rawList.filter(item => !deleted.some(d => isSameTopic(d, item)));

      list = list.map(item => {
        const editMatch = edited.find(e => isSameTopic(e.oldTopic, item));
        return editMatch ? { ...item, ...editMatch.updatedTopic } : item;
      });

      return list;
    };

    const formatDate = (val) => {
      if (!val) return '';
      const str = String(val).trim();
      if (/^\d{8}$/.test(str)) {
        return `${str.slice(0, 4)}.${str.slice(4, 6)}.${str.slice(6, 8)}`;
      }
      if (str.includes('T')) {
        const d = new Date(str);
        if (!isNaN(d.getTime())) {
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          return `${y}.${m}.${day}`;
        }
      }
      if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        return str.slice(0, 10).replace(/-/g, '.');
      }
      return str;
    };

    let pendingPushTopic = new URLSearchParams(location.search).get('topic');
    const renderList = () => {
      this.stopRail?.();
      if(!window.readersAccess.user){
        root.innerHTML='<slot name="intro"></slot>';
        root.append(topicLoginButton());
        return;
      }
      if(pendingPushTopic){location.replace(detailURL(pendingPushTopic));return;}
      currentDetailItem = null;

      root.innerHTML = `<div class="topic-month-toolbar">
        <slot name="intro"></slot>
        <select class="topic-month-select" aria-label="토픽 월 선택"></select>
      </div><div id="topics-container" class="topic-list"></div>`;
      const monthSelect = root.querySelector('.topic-month-select');
      const currentMonth = currentTopicMonth();
      [currentMonth, ...pastTopicMonths(currentMonth)].forEach(month => {
        const option = document.createElement('option');
        option.value = month;
        option.textContent = topicMonthLabel(month);
        monthSelect.append(option);
      });
      const activeMonth = activeTopicMonth();
      monthSelect.value = activeMonth;
      monthSelect.addEventListener('change', () => {
        selectedTopicMonth = monthSelect.value;
        renderList();
      });
      const container = root.querySelector("#topics-container");

      const visibleTopics = topicsData.filter(item => topicMonthKey(item.Date || item.date) === activeMonth);
      if (visibleTopics.length === 0) {
        container.innerHTML = `<div style="text-align: center; color: oklch(0.5 0.02 60); font-size: 14px; padding: 40px 0;">${activeMonth !== currentMonth ? topicMonthLabel(activeMonth) + '에 등록된 토픽이 없습니다.' : '이번 달에 등록된 토픽이 없습니다. 첫 번째 토픽을 등록해 보세요!'}</div>`;
        return;
      }

      container.classList.add("cards");
      visibleTopics.forEach((item) => {
        const bookText = item.Book || item.book || '자유 도서/이슈';
        const subjectText = String(item.Subject ?? '').trim() || '제목 없음';
        const writerText = item.ID || item.id || item.Writer || item.writer || '익명';
        const dateText = formatDate(item.Date || item.date);

        const row = document.createElement("a");
        row.className = "topic-item";
        row.href = detailURL(item['Topic ID']);
        row.title = "클릭하여 내용 보기";
        row.innerHTML = `
          <div class="book-badge"></div>
          <div class="topic-main">
            <div class="topic-title"></div>
          </div>
          <div class="topic-meta">
            ${dateText ? `<span class="topic-date">${dateText}</span>` : ''}
            <span class="user-id"></span>
            <span class="arrow-icon">→</span>
          </div>
        `;

        const badge=row.querySelector('.book-badge');
        badge.textContent=badge.title=bookText;
        row.querySelector('.user-id').textContent='— '+writerText;
        if(window.readersAccess.user&&item.Preview){
          const preview=document.createElement('div');
          preview.className='topic-preview';preview.textContent=item.Preview;
          row.querySelector('.topic-main').append(preview);
        }
        const title = row.querySelector(".topic-title");
        const subject = document.createElement('span');
        subject.className = 'topic-subject';
        subject.textContent = subjectText;
        const countLabel = document.createElement('span');
        countLabel.className = 'topic-comment-count';
        title.append(subject, countLabel);
        const showCount = count => {
          countLabel.textContent = count > 0 ? '('+count+')' : '';
          countLabel.hidden = !(count > 0);
          if (count > 0) countLabel.setAttribute('aria-label', '댓글 '+count+'개');
          else countLabel.removeAttribute('aria-label');
        };
        const topicId = item['Topic ID'];
        showCount(topicCommentCounts.get(topicId)?.count);
        if (topicId) {
          loadTopicCommentCount(topicId).then(showCount).catch(error => {
            console.warn('Failed to load topic comment count', error);
          });
        }

        container.appendChild(row);
      });
      if(visibleTopics.length<2)return;
      const controls=document.createElement('div');
      controls.className='rail-controls';
      controls.innerHTML='<button aria-label="이전 토픽">←</button><button>자동 넘김 정지</button><button aria-label="다음 토픽">→</button>';
      monthSelect.before(controls);
      const [prev,toggle,next]=controls.children;
      const reduced=matchMedia('(prefers-reduced-motion: reduce)');
      let running=visibleTopics.length>5&&!reduced.matches,hover=false,touch=false;
      function sync(){
        controls.hidden=container.scrollWidth<=container.clientWidth+1;
        toggle.hidden=visibleTopics.length<=5;
        toggle.textContent=running?'자동 넘김 정지':'자동 넘김 시작';
      }
      const resize=new ResizeObserver(sync);
      resize.observe(container);sync();
      function move(direction){
        const max=container.scrollWidth-container.clientWidth;
        const step=container.children[1].offsetLeft-container.children[0].offsetLeft;
        const pos=container.scrollLeft;
        const left=direction>0&&pos>=max-2?0:direction<0&&pos<=2?max:pos+direction*step;
        container.scrollTo({left,behavior:reduced.matches?'instant':'smooth'});
      }
      prev.onclick=()=>move(-1);
      next.onclick=()=>move(1);
      toggle.onclick=()=>{running=!running;sync();};
      container.onmouseenter=()=>hover=true;
      container.onmouseleave=()=>hover=false;
      container.ontouchstart=()=>{touch=true;};
      // Returning false from ontouchend cancels the tap that follows.
      container.ontouchend=container.ontouchcancel=()=>{touch=false;};
      const timer=visibleTopics.length>5?setInterval(()=>{
        if(!running||controls.hidden||hover||touch||document.hidden||container.matches(':focus-within'))return;
        const box=container.getBoundingClientRect();
        if(box.top<innerHeight&&box.bottom>0)move(1);
      },5000):null;
      this.stopRail=()=>{clearInterval(timer);resize.disconnect();this.stopRail=null;};
    };

    const renderDetail = async (item) => {
      await window.readersAccess.ready;
      if(!reader){
        const open=()=>location.assign(detailURL(item['Topic ID']));
        if(window.readersAccess.require(open))open();
        return;
      }
      const detailUser = window.readersAccess.user;
      if (!Object.prototype.hasOwnProperty.call(item, 'Topic')) {
        try {
          const rows = await topicRequestJSON(NAV_API_URL+'?action=getTopics&topicId='+encodeURIComponent(item['Topic ID']));
          item = rows.find(row => isSameTopic(row,item));
          if (!item || !Object.prototype.hasOwnProperty.call(item,'Topic')) throw Error('로그인을 다시 해 주세요.');
        } catch (err) { alert(err.message); return; }
      }
      if (window.readersAccess.user !== detailUser) return;

      if (topicMonthKey(item.Date || item.date) !== activeTopicMonth()) { renderList(); return; }
      this.stopRail?.();
      currentDetailItem = item;

      const bookText = item.Book || item.book || '자유 도서/이슈';
      const subjectText = String(item.Subject ?? '').trim() || '제목 없음';
      const topicText = String(item.Topic ?? '');
      const writerText = item.ID || item.id || item.Writer || item.writer || '익명';
      const dateText = formatDate(item.Date || item.date);

      const currentUser = localStorage.getItem("readers_user_id");
      const isAuthor = currentUser && (
        String(currentUser).trim().toLowerCase() === String(writerText).trim().toLowerCase() ||
        window.readersAccess.admin
      );

      root.innerHTML = `
        <div class="topic-detail-view">
          <div class="detail-meta-bar">
            <span class="detail-badge"></span>
            <span class="detail-writer-info">등록자: <strong></strong> 님</span>
          </div>

          <div class="detail-heading">
            <h2 class="detail-title"></h2>
            <div class="topic-date"></div>
          </div>

          <div class="detail-content-box">
            <div class="pages">
              <section><h3><b>01</b>리뷰 · 나의 독서 기록</h3><div class="detail-body detail-review"></div></section>
              <section><h3><b>02</b>토픽 · 함께 나눌 이야기</h3><div class="detail-body detail-topic"></div></section>
            </div>
          </div>

          <div class="detail-footer">
            <div class="detail-action-buttons">
              ${isAuthor ? `
                <button type="button" class="action-btn edit-btn" id="detail-edit-btn">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                  수정
                </button>
                <button type="button" class="action-btn delete-btn" id="detail-delete-btn">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    <line x1="10" y1="11" x2="10" y2="17"></line>
                    <line x1="14" y1="11" x2="14" y2="17"></line>
                  </svg>
                  삭제
                </button>
              ` : ''}
            </div>
            <button type="button" class="back-btn" id="detail-back-btn-bottom">
              ← 전체 목록 보기
            </button>
          </div>
        </div>
      `;

      // Render post values as text and preserve the body\'s line breaks.
      const bookBadge = root.querySelector(".detail-badge");
      bookBadge.textContent = bookText;
      const bookURL = topicLinkURL(item.URL);
      if (bookURL) {
        const link = document.createElement("a");
        link.href = bookURL;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = bookText;
        link.style.color = "inherit";
        link.style.textDecoration = "underline";
        bookBadge.replaceChildren(link);
      }
      const stamp=root.querySelector('.detail-heading .topic-date');
      if(dateText){
        const label=document.createElement('span');
        label.className='date-label';label.textContent='등록일 ';
        stamp.append(label,dateText);
        stamp.setAttribute('aria-label','등록일 '+dateText);
      }else stamp.remove();
      const reviewBody = root.querySelector(".detail-review");
      reviewBody.textContent = String(item.Review ?? "").trim() ? item.Review : "등록된 리뷰가 없습니다.";
      reviewBody.classList.toggle("is-empty", !String(item.Review ?? "").trim());
      root.querySelector(".detail-writer-info strong").textContent = writerText;
      root.querySelector(".detail-title").textContent = subjectText;
      const detailBody = root.querySelector(".detail-topic");
      detailBody.textContent = String(topicText).trim() ? topicText : "본문이 비어 있습니다.";
      detailBody.classList.toggle("is-empty", !String(topicText).trim());

      const box=root.querySelector('.detail-content-box');
      if(item.files?.length){
        const group=document.createElement('section'),title=document.createElement('h3');
        title.textContent='첨부파일 ('+item.files.length+')';group.append(title);
        for(const f of item.files){
          const url=topicLinkURL(f.url);
          if(!url)continue;
          const a=document.createElement('a');
          a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=f.name;
          a.style.cssText='display:block;margin:14px 0;color:#285d4b;overflow-wrap:anywhere';
          if(/\.(jpe?g|png|gif|webp)$/i.test(f.name)){
            const img=document.createElement('img');img.alt='';img.referrerPolicy='no-referrer';img.src=f.display||url;
            img.style.cssText='display:block;max-width:100%;max-height:72vh;margin:8px auto;border-radius:8px';a.prepend(img);
          }
          group.append(a);
        }
        box.append(group);
      }
      viewed(item['Topic ID']);
      mountTopicComments(box,item);

      const backBtnBottom = root.querySelector("#detail-back-btn-bottom");
      const editBtn = root.querySelector("#detail-edit-btn");
      const deleteBtn = root.querySelector("#detail-delete-btn");

      const from=new URLSearchParams(location.search).get("from");
      const listURL=boardURL(from||selectedTopicMonth,Number(new URLSearchParams(location.search).get('page')));
      const handleBack = () => {
        location.assign(listURL);
      };


      if (backBtnBottom) backBtnBottom.addEventListener("click", handleBack);

      if (editBtn) {
        editBtn.addEventListener("click", () => {
          location.assign('/topic-write.html?edit='+encodeURIComponent(item['Topic ID']));
        });
      }

      if (deleteBtn) {
        deleteBtn.addEventListener("click", async () => {
          if (!await window.readersAccess.verify(false,currentUser.toLowerCase()!==String(writerText).toLowerCase()) || deleteBtn.disabled || !confirm("삭제하시겠습니까?")) return;
          deleteBtn.disabled = true;
          try {
            const res = await fetch('/api/topic-write', {
              method: "POST",
              mode: "cors",
              headers: { "Content-Type": "text/plain" },
              body: JSON.stringify({
                action: "deleteTopic",
                topicId: item["Topic ID"], version:item.version,
                id: localStorage.getItem("readers_user_id"),
                author: item.ID ?? item.id ?? item.Writer ?? item.writer ?? "",
                book: item.Book ?? item.book ?? "",
                subject: item.Subject ?? item.subject ?? "",
                topic: item.Topic ?? item.topic ?? "",
                oldURL: item.URL ?? "",
                oldReview: item.Review ?? "",
                date: item.Date ?? item.date ?? ""
              })
            });
            if (!res.ok) throw new Error("HTTP " + res.status);
            const result = await res.json();
            if (!result.success) throw new Error(result.error || "토픽 삭제에 실패했습니다.");
            
            topicsData = topicsData.filter(t => t['Topic ID'] !== item['Topic ID']);
            localStorage.setItem(CACHE_KEY, JSON.stringify(topicsData.map(({Topic,Review,Preview,URL,files,version,...summary}) => summary)));
            window.dispatchEvent(new CustomEvent("readers-topic-deleted", { detail: item }));
            location.replace(listURL);
          } catch (err) {
            alert(err.message || "토픽 삭제에 실패했습니다.");
          } finally {
            deleteBtn.disabled = false;
          }
        });
      }
    };

    let topicLoadVersion = 0;
    const loadData = () => {
      const version = ++topicLoadVersion;
      const actions=document.getElementById('topic-actions');
      if(actions)actions.style.display=window.readersAccess.user?'flex':'none';
      if(!window.readersAccess.user){topicsData=[];renderList();return;}
      topicRequestJSON(NAV_API_URL + "?action=getTopics&_=" + Date.now())
        .then(data => {
          if (version !== topicLoadVersion) return;
          if (!Array.isArray(data)) throw new Error(data?.error || "토픽 조회 응답 형식이 올바르지 않습니다.");
          // Reversing the array places the latest registered topics at the top
          data.reverse();

          // A successful server response takes precedence over stale local edits.
          const processed = data;
          const hasUpdates = JSON.stringify(processed) !== JSON.stringify(topicsData);
          if (hasUpdates || !root.querySelector(".topic-item, .topic-detail-view")) {
            topicsData = processed;
            localStorage.setItem(CACHE_KEY, JSON.stringify(topicsData.map(({Topic,Review,Preview,URL,files,version,...summary}) => summary)));
            if (!currentDetailItem) {
              renderList();
            } else {
              const matched = topicsData.find(t => isSameTopic(t, currentDetailItem));
              if (matched) {
                currentDetailItem = matched;
                renderDetail(matched);
              } else {
                renderList();
              }
            }
          }
        })
        .catch(err => {
          if (version !== topicLoadVersion) return;
          console.error("Failed to load topics in background", err);
          if (topicsData.length === 0) {
            root.textContent = "토픽을 불러오지 못했습니다. 새로고침하여 다시 시도해 주세요.";
          }
        });
    };

    if(reader){
      const access=window.readersAccess;
      const message=text=>{
        const link=document.createElement('a');
        link.href='/topic-list.html';link.textContent='토픽 목록으로 돌아가기';
        root.replaceChildren(text,document.createElement('br'),link);
      };
      const read=async()=>{
        const id=new URLSearchParams(location.search).get('id');
        if(!id)return message('토픽 주소를 확인해 주세요.');
        if(!access.user){
          message('로그인 후 읽을 수 있습니다.');
          access.require(read);return;
        }
        const owner=access.user;
        try{
          const [item]=await topicRequestJSON('/api/content?action=getTopics&topicId='+encodeURIComponent(id));
          if(owner!==access.user)return;
          if(!item||!Object.hasOwn(item,'Topic'))throw Error();
          selectedTopicMonth=topicMonthKey(item.Date);
          await renderDetail(item);
          if(owner!==access.user)return;
          document.title=(item.Subject||'토픽')+' · Book Club';
          const list=document.createElement('section'),heading=document.createElement('h2');
          list.className='reviews';
          heading.textContent=topicMonthLabel(selectedTopicMonth)+' · 다른 리뷰';
          list.append(heading);root.append(list);
          try{
            const rows=await topicRequestJSON('/api/content?action=getTopics');
            for(const r of rows.reverse()){
              if(r['Topic ID']===id||topicMonthKey(r.Date)!==selectedTopicMonth)continue;
              const link=document.createElement('a');
              link.href=detailURL(r['Topic ID']);
              for(const [tag,value] of [['span',r.Book||'자유 주제'],['strong',r.Subject||'제목 없음'],['small',r.ID]]){
                const node=document.createElement(tag);node.textContent=value;link.append(node);
              }
              list.append(link);
            }
            if(list.children.length===1)list.append('이번 달에는 다른 리뷰가 없습니다.');
          }catch{list.append('다른 리뷰를 불러오지 못했습니다.');}
        }catch{if(owner===access.user)message('토픽을 찾을 수 없거나 불러오지 못했습니다.');}
      };
      window.addEventListener('readers-logout',()=>{root.replaceChildren();location.replace('/#discussion');});
      access.ready.then(read);
      return;
    }
    window.readersAccess.ready.then(()=>{if(!topicLoadVersion)loadData();});

    window.addEventListener('readers-show-topic-list', () => {
      selectedTopicMonth = '';
      renderList();
    });

    let displayedMonth = currentTopicMonth();
    const checkTopicMonth = () => {
      if (!this.isConnected) return;
      const month = currentTopicMonth();
      if (month !== displayedMonth) { displayedMonth = month; selectedTopicMonth = ''; renderList(); loadData(); }
    };
    const monthTimer = setInterval(checkTopicMonth, 60000);
    document.addEventListener('visibilitychange', checkTopicMonth);
    this.cleanupTopicMonth = () => { clearInterval(monthTimer); document.removeEventListener('visibilitychange', checkTopicMonth); };

    // Listen to custom event when a new topic is added
    window.addEventListener("readers-topic-added", (e) => {
      if (e.detail) {
        // Optimistic UI Update: Prepend newly added topic immediately
        topicsData = [e.detail, ...topicsData.filter(item => !isSameTopic(item, e.detail))];
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(topicsData.map(({Topic,Review,Preview,URL,files,version,...summary}) => summary))); } catch (err) { console.warn("Topic cache:", err); }
        selectedTopicMonth = '';
        renderDetail(e.detail);
      }
      loadData();
    });

    // Listen to custom event when a topic is updated
    window.addEventListener("readers-topic-updated", (e) => {
      if (e.detail) {
        const { oldTopic, updatedTopic } = e.detail;
        const edited = getEditedList().filter(ed => !isSameTopic(ed.oldTopic, oldTopic));
        edited.push({ oldTopic, updatedTopic });
        localStorage.setItem(EDITED_KEY, JSON.stringify(edited));

        topicsData = topicsData.map(item => isSameTopic(item, oldTopic) ? updatedTopic : item);
        localStorage.setItem(CACHE_KEY, JSON.stringify(topicsData.map(({Topic,Review,Preview,URL,files,version,...summary}) => summary)));

        if (currentDetailItem && isSameTopic(currentDetailItem, oldTopic)) {
          currentDetailItem = updatedTopic;
          renderDetail(updatedTopic);
        } else {
          renderList();
        }
      }
    });

    // Re-fetch protected fields after login; clear them immediately on logout.
    window.addEventListener("readers-login", () => { loadData(); });
    window.addEventListener("readers-logout", () => {
      ++topicLoadVersion;
      topicsData=[];
      currentDetailItem = null; topicCommentCounts.clear();commentDrafts.clear();
      loadData();
    });
  }
}
customElements.define('readers-topics', ReadersTopics);
// ============================================================
// The hero and Next section always render from the same Notion record.
function mountMeeting(){
  const el=id=>document.getElementById(id);
  if(!board&&!document.body.hasAttribute('data-club-home'))return;
  let version=0,lastResult,showHome;
  // The homepage template can replace the entire notice after the request finishes.
  if(!board){
    let mounted;
    const sync=(force=false)=>{
      const date=el('notice-date');
      if(!date||date.closest('x-dc')||!el('meeting-image')||!el('notice-memo'))return;
      if(lastResult&&(force===true||mounted!==date||date.textContent.includes('로딩 중'))){
        mounted=date;
        render(...lastResult);
      }
    };
    new MutationObserver(sync).observe(document.body,{childList:true,subtree:true});
    showHome=sync;
  }
  function show(m,error=false){
    lastResult=[m,error];
    if(board)render(m,error);
    else showHome(true);
  }
  const put=(id,s)=>{if(el(id))el(id).textContent=s;};
  const time=t=>{
    const [h,min]=t.split(':');
    return (Number(h)<12?'오전 ':'오후 ')+(Number(h)%12||12)+':'+min;
  };
  function render(m,error=false){
    const fallback=error?'모임 정보를 불러오지 못했습니다.':'다음 모임 준비 중';
    const d=m&&new Date(m.date+'T00:00:00Z');
    const date=d?(d.getUTCMonth()+1)+'월 '+d.getUTCDate()+'일 ('+'일월화수목금토'[d.getUTCDay()]+')':fallback;
    const start=m?time(m.start):'',end=m?time(m.end):'';
    const range=start+'~'+(start.slice(0,3)===end.slice(0,3)?end.slice(3):end);
    put('notice-date',date);put('notice-time',m?range:'—');put('notice-place',m?.place||'—');
    if(!board){
    const map=el('notice-map-icon');map.replaceChildren();
    if(m?.map){
      const link=document.createElement('a');
      link.href=m.map;link.target='_blank';link.rel='noopener noreferrer';link.title='지도 보기';
      link.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';
      map.append(link);
    }
    put('notice-memo',m?.notice?'📌 '+m.notice:'📌 특별한 공지사항이 없습니다.');
    el('notice-memo').hidden=!m;
    }
    put('meeting-title',m?.subject||fallback);
    put('meeting-intro',m?.intro||'');
    put('meeting-extra',m?.extra||'');
    const copy=el('meeting-extra').parentElement;
    copy.querySelector('.meeting-book-link')?.remove();
    if(m?.bookLink){
      const a=document.createElement('a');
      a.href=m.bookLink;a.target='_blank';a.rel='noopener noreferrer';
      a.className='meeting-book-link';
      a.textContent=(a.hostname==='product.kyobobook.co.kr'?'교보문고에서 책 보기':'도서 정보 보기')+' ↗';
      a.style.cssText='display:inline-block;margin-top:12px;color:#285d4b;font-size:15px;font-weight:700;text-decoration:underline;text-underline-offset:5px';
      if(board)copy.append(a);else el('notice-memo').before(a);
    }
    const img=el('meeting-image');
    img.hidden=!!board&&!m;
    img.onerror=()=>{img.onerror=null;img.src='/monthly_reading_doodle.png';};
    img.src=m?.image||'/monthly_reading_doodle.png';
    img.alt=m?.image?m.subject+' 주제 이미지':'책과 메모, 대화를 그린 일러스트';
  }
  async function refresh(){
    const current=++version;
    for(let attempt=0;attempt<2&&current===version;attempt++){
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),12000);
      let data;
      try{
        const r=await fetch('/api/meetings',{cache:'no-store',signal:controller.signal});
        if(!r.ok)throw Error();
        data=await r.json();
      }catch{
        if(current!==version)return;
        if(attempt===1){show(null,true);return;}
        await new Promise(resolve=>setTimeout(resolve,800));
        continue;
      }finally{clearTimeout(timeout);}
      if(current===version)show(data.meeting);
      return;
    }
  }
  window.addEventListener('readers-meeting-added',e=>{version++;show(e.detail.meeting);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  setInterval(()=>{if(!document.hidden)refresh();},300000);
  refresh();
}
const board=document.getElementById('topic-board');
if(board){
  const access=window.readersAccess;
  const status=document.getElementById('board-status');
  const filter=document.getElementById('topic-filter');
  const list=document.getElementById('titles');
  window.addEventListener('readers-logout',()=>{board.hidden=true;list.replaceChildren();location.replace('/');});
  async function loadBoard(){
    if(!access.user){
      status.replaceChildren(topicLoginButton());return;
    }
    board.hidden=false;status.hidden=true;
    mountMeeting();
    list.textContent='목록을 불러오는 중…';
    try{
      const data=await topicRequestJSON('/api/content?action=getTopics',{},25000);
      if(!access.user)return;
      const counts=topicRequestJSON('/api/content?action=getCommentCounts',{},45000).catch(()=>({}));
      const rows=data.reverse();
      const months=new Set(rows.map(r=>topicMonthKey(r.Date)).filter(Boolean));
      for(const m of months)filter.add(new Option(topicMonthLabel(m),m));
      const month=new URLSearchParams(location.search).get('month');
      if(months.has(month))filter.value=month;
      const pager=document.getElementById('pager'),size=10;
      let page=Number(new URLSearchParams(location.search).get('page'));
      const changePage=n=>{
        page=n;
        draw();
        history.replaceState(null,'',boardURL(filter.value,page));
        document.getElementById('list').scrollIntoView();
      };
      const draw=()=>{
        const filtered=rows.filter(r=>!filter.value||topicMonthKey(r.Date)===filter.value);
        const pages=Math.ceil(filtered.length/size);
        page=Number.isSafeInteger(page)&&page>0?Math.min(page,pages||1):1;
        pager.replaceChildren();pager.hidden=pages<2;
        if(pages>1){
          const add=(label,n,current=false)=>{
            const button=document.createElement('button');
            button.type='button';button.textContent=label;
            button.disabled=n<1||n>pages||current;
            if(current)button.setAttribute('aria-current','page');
            button.onclick=()=>changePage(n);
            pager.append(button);
          };
          add('이전',page-1);
          const start=Math.max(1,Math.min(page-2,pages-4));
          for(let i=start;i<=Math.min(pages,start+4);i++)add(String(i),i,page===i);
          add('다음',page+1);
        }
        list.replaceChildren();
        for(const r of filtered.slice((page-1)*size,page*size)){
          const li=document.createElement('li'),a=document.createElement('a');
          const book=document.createElement('span'),title=document.createElement('span');
          const author=document.createElement('span'),date=document.createElement('time');
          book.className='list-book';book.textContent=r.Book?.trim()||'자유 주제';
          title.className='list-title';title.textContent=r.Subject?.trim()||'제목 없음';
          author.className='list-author';author.textContent=r.ID||'익명';
          date.dateTime=(r.Date||'').slice(0,10);date.textContent=date.dateTime.replaceAll('-','.');
          a.append(book,title,author,date);
          counts.then(values=>{
            const count=values[r['Topic ID']];
            if(count>0){
              const badge=document.createElement('b');
              badge.textContent='('+count+')';badge.setAttribute('aria-label','댓글 '+count+'개');
              title.append(badge);
            }
          });
          a.href='/topic.html?id='+encodeURIComponent(r['Topic ID'])+'&from='+(filter.value||'all')+'&page='+page;
          li.append(a);list.append(li);
        }
        if(!list.children.length)list.textContent='아직 등록된 토픽이 없습니다.';
      };
      filter.onchange=()=>changePage(1);
      draw();
      if(location.hash==='#list')document.getElementById('list').scrollIntoView();
    }catch{list.textContent='목록을 불러오지 못했습니다. 새로고침해 주세요.';}
  }
  access.ready.then(()=>{
    loadBoard();
    window.addEventListener('readers-login',loadBoard);
  });
}
else if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountMeeting);
else mountMeeting();
})();


