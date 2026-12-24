const {preview,sharePath}=require('../lib/discovery-share');
const {picture}=require('../lib/pictures');
const {session,noStore,sameOrigin}=require('../lib/access');
const comments=require('../lib/comments');
const source='43f0a874-f524-81e4-b1db-000b094354cd';
const categories=['책','영화·공연','전시·문화','여행·공간','일상','기타'];
const text=p=>(p?.title||p?.rich_text||[]).map(x=>x.plain_text).join('');
const link=s=>/^https?:\/\//i.test(s||'')?s:'';
const rich=s=>Array.from(s.matchAll(/[\s\S]{1,950}/gu),m=>({text:{content:m[0]}}));
const {call,parseFiles,upload}=require('../lib/attachments');
function item(page,user,full=false){
  const p=page.properties;
  const files=p['첨부파일'].files.map(f=>({name:f.name,url:link(f.file?.url||f.external?.url)}));
  files.forEach((f,i)=>{
    if(/\.(png|jpe?g|webp|gif)$/i.test(f.name))f.display=picture(f.url,'member',full?1600:800,page,'첨부파일',i);
  });
  if(full&&files.filter(f=>f.display).length+Number(!!p['이미지 링크'].url)>1){
    files.forEach((f,i)=>{if(f.display)f.thumb=picture(f.url,'member',160,page,'첨부파일',i);});
  }
  const lead=picture(link(p['이미지 링크'].url),'member',full?1600:800);
  const images=files.filter(f=>/\.(png|jpe?g|webp|gif)$/i.test(f.name));
  const photos=[...new Set([lead,...images.map(f=>f.display)].filter(Boolean))];
  const author=text(p['작성자']);
  return {id:page.id,title:text(p['제목']),category:p['분류'].select?.name||'기타',
    date:p['작성일'].date?.start||'',author,
    image:photos[0]||'',photos:photos.slice(0,3),extra:Math.max(0,photos.length-3),documents:files.length-images.length,
    excerpt:Array.from(text(p['본문']).trim()).slice(0,420).join(''),
    ...(full?{sharePath:sharePath(page.id),lead,body:text(p['본문']),url:link(p['관련 링크'].url),imageLink:link(p['이미지 링크'].url),files,owner:user===author}:{})};
}
module.exports=async(req,res)=>{
  noStore(res);
  if(req.query?.share&&['GET','HEAD'].includes(req.method))return preview(req,res);
  const auth=session(req);
  const user=req.method==='GET'?auth?.user:sameOrigin(req)&&await require('../lib/board-member').boardMember(auth);
  const fail=(n,error)=>res.status(n).json({error});
  const get=req.method==='GET';
  if(!get&&req.method!=='POST')return res.status(405).end();
  if(!sameOrigin(req)||!user)return fail(401,'로그인이 필요합니다.');
  const d=get?req.query:req.body;
  try{
    if(get&&!d.id){
      const result=await call('data_sources/'+source+'/query',{
        filter:{property:'미노출',checkbox:{equals:false}},
        sorts:[{property:'작성일',direction:'descending'},{timestamp:'created_time',direction:'descending'}],
        page_size:50,...d.cursor?{start_cursor:d.cursor}:{}
      });
      const counts=await comments.counts(true).catch(()=>({}));
      return res.json({rows:result.results.map(p=>({...item(p,user),commentCount:counts['discover:'+p.id]||0})),next:result.next_cursor});
    }
    let page;
    if(d.id){
      if(!/^[a-f0-9-]{36}$/i.test(d.id))return fail(400,'잘못된 글 번호입니다.');
      page=await call('pages/'+d.id);
      if(page.parent.data_source_id!==source||page.in_trash||page.archived||page.properties['미노출'].checkbox)return fail(404,'게시글을 찾을 수 없습니다.');
      const topicId='discover:'+page.id;
      if(get&&d.comments==='1')return res.json(await comments.list(topicId));
      if(get)return res.json(item(page,user,true));
      if(['addComment','updateComment','deleteComment'].includes(d.action)){
        const value=typeof d.content==='string'?d.content.trim():'';
        if(d.action!=='deleteComment'&&(!value||value.length>3000))return fail(400,'댓글은 1~3000자로 입력해 주세요.');
        if(d.action==='addComment'){
          const comment={'Topic ID':topicId,'Comment ID':require('node:crypto').randomUUID(),AuthorID:user,Content:value,
            CreatedAt:new Date().toLocaleString('sv-SE',{timeZone:'Asia/Seoul'})};
          await comments.insert(comment,null);
          return res.json({comment});
        }
        if(typeof d.commentId!=='string'||!d.commentId||d.commentId.length>120)return fail(400,'댓글을 확인해 주세요.');
        if(!await comments.change(user,{topicId,action:d.action,commentId:d.commentId,content:value}))return fail(403,'본인의 댓글만 변경할 수 있습니다.');
        return res.json({ok:true});
      }
      if(text(page.properties['작성자'])!==user)return fail(403,'작성자만 변경할 수 있습니다.');
      if(d.action==='delete'){
        await call('pages/'+page.id,{in_trash:true},'PATCH');
        return res.json({ok:true});
      }
    }
    if(d.action!=='save'||!categories.includes(d.category)||typeof d.title!=='string'||!d.title.trim()||d.title.length>150||
      typeof d.body!=='string'||d.body.length>20000||[d.url,d.imageLink].some(v=>v&&(typeof v!=='string'||v.length>2000||!link(v))))return fail(400,'제목과 링크를 확인해 주세요.');
    let additions;
    try{
      const incoming=d.files||[];
      if(!Array.isArray(incoming)||incoming.length>5)throw Error();
      const uploads=parseFiles(incoming.filter(f=>!f.external),user);
      additions=incoming.map(f=>{
        if(!f.external)return uploads.shift();
        if(typeof f.external!=='string'||f.external.length>2000||!link(f.external))throw Error();
        const u=new URL(f.external);
        if(u.username||u.password)throw Error();
        return {name:'photo-'+require('node:crypto').randomUUID()+'.jpg',type:'external',external:{url:u.href}};
      });
    }catch{return fail(400,'PDF는 파일당 20MB, 이미지는 한 장당 3MB까지 첨부할 수 있습니다.');}
    const props={'제목':{title:rich(d.title.trim())},'분류':{select:{name:d.category}},'본문':{rich_text:rich(d.body)},
      '관련 링크':{url:d.url||null},'이미지 링크':{url:d.imageLink||null}};
    if(additions.length||d.remove?.length||d.imageLink){
      const files=(page?.properties['첨부파일'].files||[]).filter((_,i)=>!d.remove?.includes(i));
      if(files.length+additions.length+Number(!!d.imageLink)>5&&(!page||additions.length||!page.properties['이미지 링크'].url))return fail(400,'첨부는 5개까지 가능합니다.');
      for(const f of additions)files.push(f.external?f:await upload(f));
      if(additions.length||d.remove?.length)props['첨부파일']={files};
    }
    if(page)await call('pages/'+page.id,{properties:props},'PATCH');
    else{
      props['작성자']={rich_text:rich(user)};
      props['작성일']={date:{start:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})}};
      await call('pages',{parent:{type:'data_source_id',data_source_id:source},properties:props});
    }
    return res.json({ok:true});
  }catch(e){console.error('Discover',/^Notion \d+$/.test(e.message)?e.message:'request failed');return fail(502,'노션 응답을 확인하지 못했습니다. 목록을 새로고침해 주세요.');}
};
