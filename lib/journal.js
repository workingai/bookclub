const {notion}=require('./topic-mirror');
const fs=require('node:fs'),path=require('node:path');
const issues='43f0a874-f524-810d-9b48-000b2da9b4c4',articles='43f0a874-f524-8144-ab14-000bcf0c6299';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const text=p=>(p?.rich_text||p?.title||[]).map(x=>x.plain_text).join('');
const lines=v=>esc(v).replace(/\r?\n/g,'<br>');
function asset(p,key,link,id){
  const f=p[key]?.files?.[0];
  const url=f?.file?.url||f?.external?.url||p[link]?.url;
  if(id&&url)return esc(require('./pictures').picture(url,'member',1600,{id,properties:p},key));
  return /^https:\/\//i.test(url||'')?esc(url):'';
}
async function query(id,params){
  const rows=[];let cursor;
  do{
    const result=await notion('data_sources/'+id+'/query',{...params,start_cursor:cursor});
    rows.push(...result.results);cursor=result.next_cursor;
  }while(cursor);
  return rows;
}
async function published(){
  const rows=await query(issues,{filter:{property:'발행 여부',checkbox:{equals:true}},sorts:[{property:'발행월',direction:'descending'}]});
  return rows.map(r=>({...r,month:r.properties.발행월.date?.start?.slice(0,7)})).filter(r=>r.month);
}
const label=m=>m.slice(0,4)+'년 '+Number(m.slice(5))+'월';
const image=(url,alt='')=>url?'<img src="'+url+'" alt="'+esc(alt)+'" width="600" height="400" loading="lazy">':'';
async function render(month){
  const all=await published(),issue=all.find(r=>r.month===month);
  if(!issue)return null;
  const prev=all.find(r=>r.month<month);
  const rows=await query(articles,{filter:{property:'발행호',relation:{contains:issue.id}},sorts:[{property:'순서',direction:'ascending'}]});
  if(!rows.length)return null;
  const p=issue.properties,book=text(p.주제),title=text(p.제목)||book;
  const pdf=asset(p,'PDF','PDF 링크');
  let toc='',body='';
  rows.forEach(({properties:q},index)=>{
    const i=index+1,n=String(i).padStart(2,'0');
    const work=esc(text(q.작품)||book),subject=esc(text(q.제목)),author=esc(text(q.작성자));
    const date=q.작성일.date?.start?.slice(0,10).split('-');
    const items=text(q.토픽).trim().split(/\n\s*\n/).filter(Boolean);
    const illustration=asset(q,'일러스트','그림 링크',rows[index].id);
    toc+=`<a class="contents-item" href="#article-${i}"><span class="small-number">${n}</span><span>${subject}<small>${author} · ${work}</small></span><span>↗</span></a>`;
    body+=`<article id="article-${i}" class="article${items.length?'':' review-only'}"><header class="article-head"><div><div class="eyebrow">READING NOTE / ${n}</div><h2>${work}</h2>${text(q.부제)?'<p class="subtitle">'+esc(text(q.부제))+'</p>':''}<p class="byline">${author} <span>${date?'· '+Number(date[1])+'월 '+Number(date[2])+'일':''}</span></p></div>${image(illustration)}</header><h3 class="story-title">${subject}</h3><div class="article-body"><section class="review"><h4>리뷰 요약</h4><p>${lines(text(q['리뷰 요약']))}</p></section>${items.length?'<section class="discussion"><h4>함께 나눌 토픽</h4><ol>'+items.map(t=>'<li>'+lines(t)+'</li>').join('')+'</ol></section>':''}</div><a class="back-top" href="#contents">목차로 돌아가기 ↑</a></article>`;
  });
  const template=fs.readFileSync(path.join(process.cwd(),'topics','2026-11','index.html'),'utf8');
  const head=template.slice(0,template.indexOf('<h1>')).replace(/<meta name="description"[^>]*>/,'').replace(/<title>.*?<\/title>/,'<title>'+label(month)+'호 | Book Club</title>');
  const navHead=head.replace(/<nav class="topbar"[^]*?<\/nav>/,'<readers-nav></readers-nav>').replace('</head>',`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600&amp;display=swap"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="/icons/book-touch.png"><style>body{padding-top:74px}html{scroll-padding-top:92px}readers-nav{font-family:"Noto Sans KR",sans-serif}.progress{top:74px}</style><script defer src="/access.js?v=11"></script><script defer src="/photos.js?v=3"></script><script defer src="/navigation.js?v=68"></script><script>addEventListener('readers-logout',()=>{document.body.replaceChildren();location.replace('/')})</script></head>`);
  const cover=asset(p,'표지','표지 링크',issue.id)||asset(rows[0].properties,'일러스트','그림 링크',rows[0].id);
  return navHead+`<h1>${lines(title)}</h1><p class="intro">${lines(text(p['표지 소개']))}</p><div class="issue"><strong>${month.replace('-','.')}</strong><span>${esc(book)} · ${rows.length}개의 읽기 노트</span></div></div>${image(cover,book)}</header>
<nav class="contents" id="contents"><h2>IN THIS ISSUE / 이달의 이야기</h2><div class="contents-grid">${toc}</div></nav>${body}
<footer class="footer"><strong>${label(month)}호</strong><br>${lines(text(p['발행 노트']))}<div class="footer-links"><a href="/?month=${month}#discussion">북클럽 게시판으로 돌아가기</a>${prev?'<a href="/topics/'+prev.month+'/">지난호 · '+label(prev.month)+'</a>':''}${pdf?'<a href="'+pdf+'" target="_blank" rel="noopener">PDF 보기 ↗</a>':''}</div></footer></main><club-footer></club-footer>`+template.slice(template.lastIndexOf('<script>'));
}
module.exports={render,published};

