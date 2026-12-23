(() => {
const cats=['책','영화·공연','전시·문화','여행·공간','일상','기타'];
async function shrink(file,budget){
  const bitmap=await createImageBitmap(file).catch(()=>{throw Error(file.name+' 이미지를 읽을 수 없습니다.');});
  const canvas=document.createElement('canvas');
  try{
    const context=canvas.getContext('2d');
    const format=file.type==='image/jpeg'?'image/jpeg':'image/webp';
    let scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
    for(let i=0;i<10;i++){
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,format,Math.max(.68,.88-i*.06)));
      if(!blob)break;
      if(blob.size<=budget){
        const ext=blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':'png';
        return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+ext,{type:blob.type});
      }
      scale*=Math.min(.86,Math.sqrt(budget/blob.size)*.96);
    }
    throw Error('사진 용량을 충분히 줄이지 못했습니다. 첨부 수를 줄여주세요.');
  }finally{bitmap.close();canvas.width=canvas.height=0;}
}
async function fitPhotos(files,status){
  const result=files.slice();
  let left=3000000;
  const photos=[];
  files.forEach((file,i)=>{
    if(/\.(jpe?g|png|webp)$/i.test(file.name))photos.push(i);
    else left-=file.size;
  });
  if(left<0)throw Error('GIF와 PDF는 압축되지 않습니다. 합계를 3MB 이하로 줄여주세요.');
  if(files.reduce((sum,f)=>sum+f.size,0)<=3000000)return result;
  photos.sort((a,b)=>files[a].size-files[b].size);
  for(const [n,i] of photos.entries()){
    const budget=Math.floor(left/(photos.length-n));
    if(files[i].size>budget){
      if(budget<20000)throw Error('사진을 넣을 공간이 부족합니다. GIF 또는 PDF 용량을 줄여주세요.');
      status('사진 압축 중… '+(n+1)+' / '+photos.length);
      result[i]=await shrink(files[i],budget);
    }
    left-=result[i].size;
  }
  return result;
}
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
  root.replaceChildren(panel,inner);
  function draw(){
    filters.replaceChildren();grid.replaceChildren();bottom.replaceChildren();
    for(const c of ['전체',...cats]){
      const tab=button(c,()=>{category=c;limit=5;draw();});
      tab.setAttribute('aria-pressed',String(category===c));filters.append(tab);
    }
    const active=rows.filter(r=>r.id!==id).filter(r=>category==='전체'||category===r.category);
    for(const r of active.slice(0,limit)){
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
    if(active.length>limit)bottom.append(button('더 보기 ＋',()=>{limit+=5;draw();}));
  }
  async function load(){
    const current=++serial;
    filters.replaceChildren();grid.replaceChildren();rows=[];
    if(!access.user){
      panel.hidden=true;panel.replaceChildren();inner.hidden=false;
      document.title="Book Club";
      if(standalone)inner.replaceChildren(el('h2','취향의 발견'),bottom);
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
      if(r.imageLink)panel.append(picture(r.imageLink));
      panel.append(el('p',r.body));
      for(const f of [...r.files,{name:'관련 링크 ↗',url:r.url}]){
        if(!f.url)continue;
        if(/\.(png|jpe?g|gif|webp)$/i.test(f.name))panel.append(picture(f.url));
        const a=el('a',f.name);a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';panel.append(a);
      }
      if(r.owner)panel.append(button('수정',()=>location.assign(postUrl(id)+'&edit=1')),button('삭제',async e=>{
        if(!confirm('이 글을 노션 휴지통으로 옮길까요?'))return;
        const b=e.currentTarget;b.disabled=true;
        try{await api('',{action:'delete',id});location.replace(board);}catch(err){alert(err.message);b.disabled=false;}
      }));
    }catch(e){if(!panel.hidden&&token===panel.firstChild)open(e.message);}
  }
  function edit(r){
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
      <small>JPG, PNG, GIF, WebP, PDF · 최대 5개 · 총 3MB 초과 시 사진 자동 압축 (GIF·PDF 제외)</small>`;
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
        const ready=await fitPhotos(selected,msg=>message.textContent=msg);
        if(!form.isConnected)return;
        message.textContent='저장 중…';
        const data=Object.fromEntries(new FormData(form));delete data.uploads;
        const files=await Promise.all(ready.map(f=>new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve({name:f.name,data:reader.result.split(',')[1]});
          reader.onerror=()=>reject(Error('파일을 읽을 수 없습니다.'));reader.readAsDataURL(f);
        })));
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

