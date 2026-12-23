(() => {
const cats=['책','영화·공연','전시·문화','여행·공간','일상','기타'];
function start(){
  const root=document.getElementById('apply');
  const standalone=root?.hasAttribute('data-board');
  if(!standalone&&!root?.hasAttribute('data-dc-tpl')){
    const observer=new MutationObserver(()=>{
      if(document.querySelector('#apply[data-dc-tpl]')){observer.disconnect();start();}
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-dc-tpl']});
    return;
  }
  if(root.dataset.loaded)return;
  root.dataset.loaded='1';
  const access=window.readersAccess;
  const panel=document.createElement('section');
  panel.id='taste-view';
  panel.hidden=true;
  const el=(tag,value,cls)=>{
    const n=document.createElement(tag);
    if(value!=null)n.textContent=value;
    if(cls)n.className=cls;
    return n;
  };
  function button(label,fn,cls){
    const n=el('button',label,cls);
    n.type='button';n.onclick=fn;return n;
  }
  function picture(url){
    const n=el('img');n.loading='lazy';n.referrerPolicy='no-referrer';n.alt='';
    n.onerror=()=>n.remove();n.src=url;return n;
  }
  async function api(path='',data){
    const r=await fetch('/api/discover'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
    const v=await r.json();
    if(!r.ok)throw Error(v.error||'잠시 후 다시 시도해 주세요.');
    return v;
  }
  let category='전체',limit=5,rows=[],serial=0;
  const filters=el('div',null,'taste-tabs'),grid=el('div',null,'taste-grid'),bottom=el('div',null,'taste-more');
  const params=new URLSearchParams(location.search);
  const id=standalone?params.get('id'):null;
  const writing=standalone&&params.has('write');
  const editing=id&&params.has('edit');
  const board='/discover.html';
  const postUrl=value=>board+'?id='+encodeURIComponent(value);
  const write=async()=>{await access.ready;if(access.require(write))location.assign(board+'?write=1');};
  const head=el('div',null,'taste-head');
  head.append(el('h2','취향의 발견'),button('＋ 글쓰기',write,'primary'));
  const inner=el('div',null,'taste-inner');
  inner.append(head,el('p','책, 영화, 전시, 여행부터 일상의 작은 발견까지. 좋았던 것을 자유롭게 나눠주세요.'),filters,grid,bottom);
    if(id||writing){
    inner.replaceChildren(el('h2','다른 글'),grid,bottom);
    inner.hidden=true;
  }
  if(!id&&!writing){
    inner.classList.add('taste-feed');
    const intro=el('aside',null,'taste-intro');
    intro.append(el('div','Discovery','taste-kicker'),head,inner.querySelector('p'),filters);
    const stream=el('div',null,'taste-stream');
    stream.append(grid,bottom);
    inner.replaceChildren(intro,stream);
  }
  function feedEntry(r){
    const entry=el('a',null,'feed-entry');
    entry.href=postUrl(r.id);
    const meta=el('div',null,'feed-meta');
    meta.append(el('b',r.author),el('span',r.category),el('time',r.date.replaceAll('-','.')));
    entry.append(meta,el('h3',r.title));
    if(r.excerpt)entry.append(el('div',r.excerpt,'feed-copy'));
    const photos=r.photos||[r.image].filter(Boolean);
    if(photos.length){
      const media=el('div',null,'feed-media');
      function layout(){
        const tiles=[...media.children];
        if(!tiles.length){media.remove();return;}
        media.dataset.count=tiles.length;
        media.classList.toggle('feed-book',tiles.length===1&&r.category==='책');
        for(const tile of tiles)tile.querySelector('span')?.remove();
        if(r.extra)tiles.at(-1).append(el('span','+'+r.extra));
      }
      for(const src of photos){
        const tile=el('div'),img=picture(src);
        img.onerror=()=>{tile.remove();layout();};
        tile.append(img);media.append(tile);
      }
      layout();entry.append(media);
    }
    if(r.documents)entry.append(el('small','첨부파일 '+r.documents+'개','feed-files'));
    return entry;
  }
  root.replaceChildren(panel,inner);
  function draw(){
    filters.replaceChildren();grid.replaceChildren();bottom.replaceChildren();
    for(const c of ['전체',...cats]){
      const tab=button(c,()=>{category=c;limit=5;draw();});
      tab.setAttribute('aria-pressed',String(category===c));filters.append(tab);
    }
    const active=rows.filter(r=>r.id!==id).filter(r=>category==='전체'||category===r.category);
    for(const r of active.slice(0,limit)){
      if(!standalone&&grid.childElementCount){
        const line=el('a',null,'feed-line');
        line.href=postUrl(r.id);
        line.append(el('small',r.category),el('strong',r.title),el('span',r.author),el('time',r.date.replaceAll('-','.')));
        grid.append(line);continue;
      }
      if(!id){grid.append(feedEntry(r));continue;}
      const card=el('a',null,'taste-card');
      card.href=postUrl(r.id);
      const cover=el('div',null,'taste-cover');
      cover.append(el('span',r.category));
      if(r.image){const img=picture(r.image);if(r.category==='책')img.style.objectFit='contain';cover.append(img);}
      card.append(cover,el('small',r.category),el('strong',r.title),el('footer',[r.author,r.date.replaceAll('-','.')].filter(Boolean).join(' · ')));
      grid.append(card);
    }
    if(id&&!active.length)inner.hidden=true;
    else if(!active.length)bottom.append('아직 글이 없습니다. 첫 번째 취향을 나눠주세요.');
    if(!standalone){
      const all=el('a','전체 보기 →','feed-all');
      all.href=board;
      bottom.append(all);
    }else if(active.length>limit)bottom.append(button('더 보기 ＋',()=>{limit+=5;draw();}));
  }
  async function load(){
    const current=++serial;
    filters.replaceChildren();grid.replaceChildren();rows=[];
    if(!access.user){
      panel.hidden=true;panel.replaceChildren();inner.hidden=false;
      document.title="Book Club";
      if(standalone&&(id||writing))inner.replaceChildren(el('h2','취향의 발견'),bottom);
      bottom.replaceChildren(button('로그인하고 둘러보기',()=>access.require()));return;
    }
    if(writing){edit({});return;}
    if(id){
      detail(id);
      if(editing)return;
      inner.hidden=false;
    }
    bottom.textContent='불러오는 중…';
    try{
      let cursor;
      do{
        const v=await api(cursor?'?cursor='+encodeURIComponent(cursor):'');
        if(current!==serial)return;
        for(const row of v.rows)if(row.commentCount)row.title+=' ('+row.commentCount+')';
        rows.push(...v.rows);cursor=v.next;
      }while(cursor);
      draw();
    }catch{if(current===serial)bottom.replaceChildren(button('다시 불러오기',load));}
  }
  function open(title){
    document.title=title+' · 취향의 발견';
    const list=el('a','← 취향의 발견','back');
    list.href=board;
    panel.replaceChildren(list,el('h1',title));
    panel.hidden=false;
  }
  async function detail(id){
    open('불러오는 중…');
    const token=panel.firstChild;
    try{
      const r=await api('?id='+id);
      if(panel.hidden||token!==panel.firstChild||!access.user)return;
      if(editing){if(r.owner)edit(r);else open('작성자만 수정할 수 있습니다.');return;}
      open(r.title);
      panel.append(el('small',[r.category,r.author,r.date].filter(Boolean).join(' · ')));
      diary(r);
      if(r.owner)panel.append(button('수정',()=>location.assign(postUrl(id)+'&edit=1')),button('삭제',async e=>{
        if(!await access.verify()||!confirm('이 글을 노션 휴지통으로 옮길까요?'))return;
        const b=e.currentTarget;b.disabled=true;
        try{await api('',{action:'delete',id});location.replace(board);}catch(err){alert(err.message);b.disabled=false;}
      }));
      discussion(r.id);
    }catch(e){if(!panel.hidden&&token===panel.firstChild)open(e.message);}
  }
  async function discussion(post){
    const box=el('section',null,'discussion'),heading=el('h2','댓글'),list=el('div'),form=el('form');
    const input=el('textarea'),status=el('div','댓글을 불러오는 중…');
    status.setAttribute('role','status');
    input.rows=3;input.maxLength=3000;input.required=true;
    input.placeholder='댓글을 남겨 주세요.';input.setAttribute('aria-label','댓글 내용');
    const save=el('button','댓글 등록'),cancel=button('취소',()=>reset());
    form.append(input,status,cancel,save);
    box.append(heading,list,form);panel.append(box);
    let items=[],editing=null,busy=false;
    function reset(c){
      editing=c||null;input.value=c?.Content||'';cancel.hidden=!c;
      save.textContent=c?'수정 완료':'댓글 등록';status.textContent='';
      if(c)input.focus();
    }
    function drawComments(){
      heading.textContent='댓글 '+items.length;list.replaceChildren();
      for(const c of items){
        const row=el('article');
        row.append(el('strong',c.AuthorID),el('time',c.CreatedAt.slice(0,16)),el('p',c.Content));
        if(c.AuthorID===access.user)row.append(button('수정',()=>reset(c)),button('삭제',()=>submit(c)));
        list.append(row);
      }
    }
    async function submit(remove){
      if(busy||(!remove&&!input.value.trim()))return;
      if(remove&&!confirm('이 댓글을 삭제할까요?'))return;
      busy=true;
      const content=input.value.trim(),target=remove||editing;
      const disable=v=>box.querySelectorAll('button,textarea').forEach(n=>n.disabled=v);
      disable(true);status.textContent='';
      try{
        if(!await access.verify()||!box.isConnected)return;
        status.textContent='저장 중…';
        const data=await api('',{action:remove?'deleteComment':editing?'updateComment':'addComment',id:post,commentId:target?.['Comment ID'],content});
        if(remove)items=items.filter(c=>c!==remove);
        else if(editing)editing.Content=content;
        else items.push(data.comment);
        if(!remove||editing===remove)reset();
        drawComments();status.textContent=remove?'삭제했습니다.':'저장했습니다.';
      }catch(e){status.textContent=e.message;}
      finally{disable(false);busy=false;}
    }
    form.onsubmit=e=>{e.preventDefault();submit();};
    form.hidden=true;
    try{
      items=await api('?comments=1&id='+encodeURIComponent(post));
      reset();drawComments();form.hidden=false;
    }catch(e){box.append(el('p',e.message),button('댓글 다시 불러오기',()=>{box.remove();discussion(post);}));}
  }
  function diary(r){
    const spread=el('div',null,'diary');
    const photos=[],links=[];
    if(r.imageLink)photos.push({display:r.lead,url:r.imageLink});
    for(const f of r.files||[]){
      if(f.url)(f.display||/\.(png|jpe?g|gif|webp)$/i.test(f.name)?photos:links).push(f);
    }
    if(r.url)links.push({name:'관련 링크 ↗',url:r.url});
    if(photos.length){
      const page=el('div',null,'album');
      const frame=el('a',null,'print'),strip=el('div',null,'strip');
      frame.target='_blank';frame.rel='noopener noreferrer';
      function select(i){
        const f=photos[i],img=picture(f.display||f.url);
        img.alt=r.title+' 사진 '+(i+1);
        img.loading='eager';
        img.onerror=()=>{if(img.src!==new URL(f.url,location.href).href){img.onerror=null;img.src=f.url;}};
        frame.href=f.url;frame.replaceChildren(img);
        [...strip.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
      }
      page.append(frame);
      if(photos.length>1){
        photos.forEach((f,i)=>{
          const b=button('',()=>select(i));
          b.setAttribute('aria-label','사진 '+(i+1)+' 보기');
          const thumb=picture(f.thumb||f.display||f.url);
          thumb.onerror=()=>b.textContent=String(i+1);
          b.append(thumb);strip.append(b);
        });
        page.append(strip);
      }
      select(0);spread.append(page);
    }
    if(r.body?.trim()||links.length||!photos.length){
      const note=el('div',null,'journal');
      if(r.body?.trim())note.append(el('p',r.body));
      for(const f of links){
        const a=el('a',f.name);a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';note.append(a);
      }
      spread.append(note);
    }
    panel.classList.add('diary-view');
    if(spread.children.length===2)panel.classList.add('spread');
    panel.append(spread);
  }
  async function edit(r){
    if(!await access.verify()){location.replace(board);return;}
    open(r.id?'글 수정':'취향 나누기');
    const form=el('form');
    panel.classList.add('notebook');
    form.innerHTML=`
      <div class="note-meta">
        <select aria-label="분류" name="category"></select>
        <time></time>
      </div>
      <input aria-label="제목" name="title" placeholder="제목을 적어주세요" maxlength="150" required>
      <textarea aria-label="이야기" name="body" placeholder="어떤 순간이 마음에 남았나요?" rows="8" maxlength="20000"></textarea>
      <details class="note-links">
        <summary>관련 링크 · 이미지 링크</summary>
        <label>관련 링크<input name="url" type="url" placeholder="https://"></label>
        <label>이미지 링크<input name="imageLink" type="url" placeholder="https://"></label>
      </details>
      <label>사진·파일 추가<input name="uploads" type="file" accept="image/jpeg,image/png,image/gif,image/webp,application/pdf" multiple></label>
      <small>JPG, PNG, GIF, WebP, PDF · 최대 5개 · PDF는 파일당 20MB · 이미지는 한 장당 3MB까지 자동 압축 (GIF 제외)</small>`;
    const date=r.date||new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
    form.querySelector('time').textContent=date.replaceAll('-',' . ');
    const links=form.querySelector('details');
    links.open=Boolean(r.url||r.imageLink);
    links.addEventListener('invalid',()=>{links.open=true;},true);
    const fields=form.elements;
    cats.forEach(c=>fields.category.add(new Option(c,c)));
    for(const k of ['category','title','body','url','imageLink'])fields.namedItem(k).value=r[k]||(k==='category'?(category==='전체'?'책':category):'');
    const remove=new Set();
    (r.files||[]).forEach((f,i)=>{
      const label=el('label'),box=el('input');box.type='checkbox';
      box.onchange=()=>box.checked?remove.add(i):remove.delete(i);
      label.append(box,' 삭제 · '+f.name);form.append(label);
    });
    const save=el('button',r.id?'수정 완료':'등록하기','primary'),message=el('p');
    message.role='alert';form.append(message,save);panel.append(form);
    const body=fields.namedItem('body');
    function resizePaper(){
      const line=parseFloat(getComputedStyle(body).lineHeight);
      body.style.height='auto';
      body.style.height=Math.ceil(body.scrollHeight/line)*line+'px';
    }
    body.addEventListener('input',resizePaper);
    window.addEventListener('resize',resizePaper);
    document.fonts.ready.then(resizePaper);
    resizePaper();
    form.onsubmit=async event=>{
      event.preventDefault();if(save.disabled)return;
      save.disabled=true;message.textContent='저장 중…';
      try{
        const selected=[...fields.uploads.files];
        if(selected.length+(r.files?.length||0)-remove.size>5)throw Error('첨부는 최대 5개까지 가능합니다.');
        const files=await window.prepareClubFiles(selected,msg=>message.textContent=msg);
        if(!form.isConnected)return;
        message.textContent='저장 중…';
        const data=Object.fromEntries(new FormData(form));delete data.uploads;
        if(!form.isConnected||!access.user)return;
        await api('',{...data,action:'save',id:r.id,remove:[...remove],files});
        if(form.isConnected)location.replace(r.id?postUrl(r.id):board);
      }catch(e){message.textContent=e.message;save.disabled=false;}
    };
  }
  window.addEventListener('open-book-modal',write);
  window.addEventListener('readers-logout',load);
  access.ready.then(()=>{window.addEventListener('readers-login',standalone?()=>location.reload():load);load();});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();

