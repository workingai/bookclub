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
  function shareButton(r){
    const title=panel.querySelector('h1'),row=el('div',null,'share-heading');
    const notice=el('div',null,'share-notice');
    notice.setAttribute('role','status');
    let timer;
    const share=button('',async()=>{
      clearTimeout(timer);
      notice.replaceChildren();
      const url=new URL(r.sharePath,location.origin).href;
      try{
        await navigator.clipboard.writeText(url);
        notice.textContent='공유 주소가 복사 됐습니다.';
        timer=setTimeout(()=>notice.replaceChildren(),2600);
      }catch{
        const input=el('input');
        input.readOnly=true;input.value=url;input.setAttribute('aria-label','공유 주소');
        notice.append('아래 주소를 직접 복사해 주세요.',input);
        input.focus();input.select();
      }
    },'share-post');
    share.title='공유 주소 복사';
    share.setAttribute('aria-label',share.title);
    share.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="5" cy="12" r="3.5"/><circle cx="18.5" cy="4.5" r="3.5"/><circle cx="18.5" cy="19.5" r="3.5"/><path d="M8 10.3 15.5 6.2M8 13.7l7.5 4.1"/></svg>';
    title.replaceWith(row);row.append(title,share);panel.append(notice);
  }
  async function detail(id){
    open('불러오는 중…');
    const token=panel.firstChild;
    try{
      const r=await api('?id='+id);
      if(panel.hidden||token!==panel.firstChild||!access.user)return;
      if(editing){if(r.owner)edit(r);else open('작성자만 수정할 수 있습니다.');return;}
      open(r.title);
      if(r.sharePath)shareButton(r);
      panel.append(el('small',[r.category,r.author,r.date].filter(Boolean).join(' · ')));
      diary(r);
      window.clubActivity?.viewed('discover:'+r.id);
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
    input.addEventListener('focus',()=>{if(access.needsSetup)access.verify();});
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
        list.append(row);window.clubActivity?.watchComment(row,'discover:'+post,c['Comment ID']);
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
  function pdfButtons(r,files){
    const group=el('div',null,'pdf-buttons');
    for(const file of files){
      const label=el('span','다운로드');
      const b=button('',async()=>{
        if(b.disabled)return;
        b.disabled=true;label.textContent='받는 중…';
        try{
          const get=async url=>{
            const res=await fetch(url,{referrerPolicy:'no-referrer'});
            if(!res.ok)throw Error();
            const blob=await res.blob();
            if(await blob.slice(0,5).text()!=='%PDF-')throw Error();
            return blob;
          };
          let blob;
          try{blob=await get(file.url);}
          catch{
            const fresh=await api('?id='+encodeURIComponent(r.id));
            const updated=fresh.files[r.files.indexOf(file)];
            if(updated?.name!==file.name)throw Error();
            blob=await get(updated.url);
          }
          const a=el('a');a.download=file.name;a.href=URL.createObjectURL(blob);
          a.hidden=true;document.body.append(a);a.click();a.remove();
          setTimeout(()=>URL.revokeObjectURL(a.href),60000);
          label.textContent='다운로드';
        }catch{label.textContent='다시 시도';}
        finally{b.disabled=false;}
      },'pdf-download');
      b.title=file.name+' 다운로드';
      b.innerHTML='<svg width="31" height="35" viewBox="0 0 32 36" aria-hidden="true"><path d="M6 2h13l8 8v22H6Z M19 2v8h8" fill="white" stroke="#b53b32" stroke-width="1.6" stroke-linejoin="round"/><rect x="1" y="14" width="29" height="14" rx="3" fill="#b53b32"/><text x="15.5" y="24.5" fill="white" font-family="Arial,sans-serif" text-anchor="middle" font-size="10" font-weight="bold">PDF</text></svg>';
      b.append(el('strong',file.name),label);
      b.insertAdjacentHTML('beforeend','<svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v11m-4-4 4 4 4-4M3 13v4h14v-4"/></svg>');
      group.append(b);
    }
    return group;
  }
  function diary(r){
    const spread=el('div',null,'diary');
    const photos=[],links=[],pdfs=[];
    if(r.imageLink)photos.push({display:r.lead,url:r.imageLink});
    for(const f of r.files||[]){
      if(f.url&&/\.pdf$/i.test(f.name)){pdfs.push(f);continue;}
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
    const pdfOnly=pdfs.length&&!photos.length&&!links.length&&!r.body?.trim();
    if(pdfs.length&&!pdfOnly)panel.append(pdfButtons(r,pdfs));
    if(r.body?.trim()||links.length||!photos.length){
      const note=el('div',null,'journal');
      if(pdfOnly)note.append(pdfButtons(r,pdfs));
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
    if(!await access.verify()){if(access.needsSetup)return;location.replace(board);return;}
    open(r.id?'글 수정':'취향 나누기');
    const form=el('form');
    panel.classList.add('composer');
    const cancelURL=r.id?postUrl(r.id):board;
    panel.querySelector('.back').textContent='← 취향의 발견 목록';
    form.innerHTML=`
      <div class="leaves">
        <section class="photo-page">
          <div class="bar"><em>Photo</em><small data-count></small></div>
          <div class="preview"></div>
          <div class="strip"></div>
          <h3>이미지를 주소나 파일로 등록할 수 있습니다.</h3>
          <small>최대 5장까지 등록할 수 있어요. 첫 번째 사진이 대표 이미지가 됩니다.</small>
          <input hidden type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp" id="photos">
          <button type="button" class="choose green">＋　이미지 파일 선택</button>
          <div class="or">또는</div>
          <div class="bar"><input id="address" aria-label="이미지 주소" type="url" maxlength="2000" placeholder="이미지 주소 붙여넣기"><button type="button" class="add">추가</button></div>
          <small class="feedback" role="alert"></small>
        </section>
        <section class="text-page">
          <div class="bar"><em>Note</em><select aria-label="분류" name="category" required><option value="">분류 선택</option></select></div>
          <input aria-label="제목" name="title" placeholder="제목을 입력해 주세요" maxlength="150" required>
          <textarea aria-label="이야기" name="body" placeholder="어떤 순간이 마음에 남았나요?" rows="8" maxlength="20000"></textarea>
          <div class="bar"><button type="button" class="link">＋ 관련 링크</button><button type="button" class="pdf">＋ PDF 첨부</button></div>
          <input name="url" aria-label="관련 링크" type="url" maxlength="2000" placeholder="https://" hidden>
          <input hidden id="docs" type="file" multiple accept="application/pdf">
          <div class="docs"></div>
        </section>
      </div>
      <div class="bar actions"><small>이미지와 글 중 하나만으로도 등록할 수 있어요.</small>
        <button type="button" class="cancel">취소</button><button class="green" type="submit">${r.id?'수정 완료':'등록하기'}</button>
      </div><div role="status"></div>`;
    panel.append(form);
    const q=s=>form.querySelector(s),fields=form.elements,body=fields.namedItem('body');
    cats.forEach(c=>fields.category.add(new Option(c,c)));
    for(const k of ['category','title','body','url'])fields.namedItem(k).value=r[k]||'';
    const url=fields.url,address=q('#address'),feedback=q('.feedback'),message=q('[role=status]');
    url.hidden=!url.value;
    q('.link').onclick=()=>{url.hidden=false;url.focus();};
    q('.cancel').onclick=()=>location.assign(cancelURL);
    const entries=(r.files||[]).map((f,index)=>({index,name:f.name,src:f.display||f.url,pdf:/\.pdf$/i.test(f.name)}));
    if(r.imageLink)entries.unshift({src:r.lead||r.imageLink,lead:r.imageLink});
    const remove=new Set(),images=()=>entries.filter(e=>!e.pdf);
    let current=images()[0];
    function discard(e){
      if(e.index!=null)remove.add(e.index);
      if(e.file&&e.src)URL.revokeObjectURL(e.src);
      entries.splice(entries.indexOf(e),1);
      if(current===e)current=images()[0];
      feedback.textContent=message.textContent='';render();
    }
    function render(){
      const pics=images(),preview=q('.preview'),strip=q('.strip'),docs=q('.docs');
      q('[data-count]').textContent=pics.length+' / 5';
      preview.replaceChildren();strip.replaceChildren();docs.replaceChildren();
      if(!current)preview.innerHTML=`<svg width="350" height="226" viewBox="0 0 350 226" fill="none" stroke="#3d594b" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
<g transform="rotate(10 185 110)"><rect x="99" y="32" width="184" height="164" fill="#e2ddcb"/><rect x="108" y="42" width="166" height="124" fill="#f9f6eb"/></g>
<g transform="rotate(-8 161 118)"><path d="M71 36L251 37 250 203 68 201Z" fill="#fffef9"/><path d="M81 47H240V167H81Z" fill="#f1f0e6"/><circle cx="193" cy="81" r="17" fill="#ead2a0" stroke="none"/><path d="M82 127Q114 92 151 115T240 105V167H82Z" fill="#c8d1bd"/><path d="M82 140Q120 146 161 129T240 125V167H82Z" fill="#638374"/><path d="M173 126Q150 135 172 142T139 166H183Q205 154 181 144T177 125" fill="#fdf8eb" stroke="none"/><path d="M111 81q6 -4 10 3q4 -7 10 -5M132 71q5 -3 8 2q4 -6 9 -4M121 184h78"/><path d="M130 26h64l-3 6 4 6-3 9h-64l3-6-3-6Z" fill="#e6d9b8" stroke="none" opacity=".9"/></g>
<path d="M48 91l-12 -5m17 -7 -7 -11m-1 34 -14 2M272 179Q307 155 306 105M299 143Q278 138 283 116Q301 127 299 143M304 128Q328 122 325 103Q309 111 304 128M286 166Q306 168 319 145Q301 145 286 166" fill="#819884"/>
</svg>`;
      else{
        const img=picture(current.src);
        img.alt='선택한 사진';img.onerror=()=>img.replaceWith(el('p','이미지를 불러올 수 없습니다. 주소를 확인해 주세요.'));
        const selected=current;
        preview.append(img,button('사진 삭제',()=>discard(selected)));
        pics.forEach((e,i)=>{
          const b=button('',()=>{current=e;render();});
          b.setAttribute('aria-label',(i?'사진 '+(i+1):'대표 사진')+' 보기');
          b.setAttribute('aria-pressed',String(e===current));
          const thumb=picture(e.src);thumb.onerror=()=>b.textContent=String(i+1);
          b.append(thumb);strip.append(b);
        });
      }
      for(const e of entries.filter(e=>e.pdf)){
        const line=el('div',null,'bar');
        line.append(el('small',e.name),button('삭제',()=>discard(e)));docs.append(line);
      }
    }
    function room(n){
      feedback.textContent=message.textContent='';
      if(entries.length+n<=5)return true;
      feedback.textContent=message.textContent='이미지와 PDF를 합쳐 최대 5개까지 첨부할 수 있습니다.';
      return false;
    }
    for(const [selector,picker,pdf] of [['.choose','#photos',false],['.pdf','#docs',true]]){
      const input=q(picker);
      q(selector).onclick=()=>{if(room(1))input.click();};
      input.onchange=()=>{
        const list=[...input.files];input.value='';
        if(!room(list.length))return;
        for(const file of list){
          if(pdf?!/\.pdf$/i.test(file.name):! /\.(jpg|jpeg|png|webp|gif)$/i.test(file.name)){
            message.textContent=feedback.textContent=pdf?'PDF를 선택해 주세요.':'JPG, PNG, GIF, WebP 이미지를 선택해 주세요.';return;
          }
          if(pdf&&file.size>20*1024*1024){message.textContent='PDF는 파일당 20MB까지 가능합니다.';return;}
        }
        for(const file of list){
          const e={file,name:file.name,pdf,src:pdf?'':URL.createObjectURL(file)};
          entries.push(e);if(!pdf&&!current)current=e;
        }
        render();
      };
    }
    function addAddress(){
      if(!room(1))return false;
      let src;
      try{
        const u=new URL(address.value.trim());
        if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.href.length>2000)throw Error();
        src=u.href;
      }catch{feedback.textContent='올바른 이미지 주소를 입력해 주세요.';address.focus();return false;}
      const e=images().length?{src,external:src}:{src,lead:src};
      entries.push(e);current||=e;address.value='';render();return true;
    }
    q('.add').onclick=addAddress;
    address.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addAddress();}};
    render();
    function resizePaper(){
      body.style.height='auto';body.style.height=body.scrollHeight+'px';
    }
    body.oninput=resizePaper;window.addEventListener('resize',resizePaper);
    document.fonts.ready.then(resizePaper);resizePaper();
    form.onsubmit=async event=>{
      event.preventDefault();
      if(form.inert||address.value.trim()&&!addAddress())return;
      const data=Object.fromEntries(new FormData(form));
      data.imageLink=entries.find(e=>e.lead)?.lead||'';
      form.inert=true;message.textContent='저장 중…';
      try{
        const uploads=await window.prepareClubFiles(entries.filter(e=>e.file).map(e=>e.file),msg=>message.textContent=msg);
        const files=entries.filter(e=>e.file||e.external).map(e=>e.file?uploads.shift():{external:e.external});
        if(!form.isConnected||!access.user)return;
        await api('',{...data,action:'save',id:r.id,remove:[...remove],files});
        if(form.isConnected)location.replace(cancelURL);
      }catch(e){message.textContent=e.message;form.inert=false;}
    };
  }
  window.addEventListener('open-book-modal',write);
  window.addEventListener('readers-logout',load);
  access.ready.then(()=>{window.addEventListener('readers-login',standalone?()=>location.reload():load);load();});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();

