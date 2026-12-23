const {session,noStore,sameOrigin}=require('../lib/access');
const source='43f0a874-f524-81e4-b1db-000b094354cd';
const categories=['책','영화·공연','전시·문화','여행·공간','일상','기타'];
const text=p=>(p?.title||p?.rich_text||[]).map(x=>x.plain_text).join('');
const link=s=>/^https?:\/\//i.test(s||'')?s:'';
const rich=s=>Array.from(s.matchAll(/[\s\S]{1,950}/gu),m=>({text:{content:m[0]}}));
async function call(path,body,method=body?'POST':'GET'){
  const form=body instanceof FormData;
  const r=await fetch('https://api.notion.com/v1/'+path,{method,headers:{
    Authorization:'Bearer '+process.env.NOTION_TOKEN,'Notion-Version':'2025-09-03',
    ...form?{}:{'Content-Type':'application/json'}
  },body:form?body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Notion '+r.status);
  return r.json();
}
function item(page,user,full=false){
  const p=page.properties;
  const files=p['첨부파일'].files.map(f=>({name:f.name,url:link(f.file?.url||f.external?.url)}));
  const author=text(p['작성자']);
  return {id:page.id,title:text(p['제목']),category:p['분류'].select?.name||'기타',
    date:p['작성일'].date?.start||'',author,
    image:link(p['이미지 링크'].url)||files.find(f=>/\.(png|jpe?g|webp|gif)$/i.test(f.name))?.url||'',
    ...(full?{body:text(p['본문']),url:link(p['관련 링크'].url),imageLink:link(p['이미지 링크'].url),files,owner:user===author}:{})};
}
function parseFiles(files){
  let total=0;
  if(!Array.isArray(files)||files.length>5)throw Error('invalid');
  return files.map(f=>{
    const name=String(f.name).replace(/[\\/\x00-\x1f]/g,'_').slice(-120);
    const ext=name.split('.').pop().toLowerCase();
    const type=new Map([['jpg','image/jpeg'],['jpeg','image/jpeg'],['png','image/png'],['webp','image/webp'],['gif','image/gif'],['pdf','application/pdf']]).get(ext);
    const data=Buffer.from(f.data,'base64');
    total+=data.length;
    const sig={jpg:'ffd8ff',jpeg:'ffd8ff',png:'89504e470d0a1a0a',gif:'47494638',webp:'52494646',pdf:'25504446'};
    if(!type||!data.toString('hex',0,8).startsWith(sig[ext])||total>3000000)throw Error('invalid');
    return {name,type,data};
  });
}
async function upload({name,type,data}){
  const {id}=await call('file_uploads',{filename:name,content_type:type});
  const form=new FormData();
  form.append('file',new Blob([data],{type}),name);
  const sent=await call('file_uploads/'+id+'/send',form);
  if(sent.status!=='uploaded')throw Error('upload');
  return {name,type:'file_upload',file_upload:{id}};
}
module.exports=async(req,res)=>{
  noStore(res);
  const user=session(req)?.user;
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
      return res.json({rows:result.results.map(p=>item(p,user)),next:result.next_cursor});
    }
    let page;
    if(d.id){
      if(!/^[a-f0-9-]{36}$/i.test(d.id))return fail(400,'잘못된 글 번호입니다.');
      page=await call('pages/'+d.id);
      if(page.parent.data_source_id!==source||page.in_trash||page.archived||page.properties['미노출'].checkbox)return fail(404,'게시글을 찾을 수 없습니다.');
      if(get)return res.json(item(page,user,true));
      if(text(page.properties['작성자'])!==user)return fail(403,'작성자만 변경할 수 있습니다.');
      if(d.action==='delete'){
        await call('pages/'+page.id,{in_trash:true},'PATCH');
        return res.json({ok:true});
      }
    }
    if(d.action!=='save'||!categories.includes(d.category)||typeof d.title!=='string'||!d.title.trim()||d.title.length>150||
      typeof d.body!=='string'||d.body.length>20000||[d.url,d.imageLink].some(v=>v&&(typeof v!=='string'||v.length>2000||!link(v))))return fail(400,'제목과 링크를 확인해 주세요.');
    let additions;
    try{additions=parseFiles(d.files||[]);}catch{return fail(400,'이미지와 PDF를 합계 3MB까지 첨부할 수 있습니다.');}
    const props={'제목':{title:rich(d.title.trim())},'분류':{select:{name:d.category}},'본문':{rich_text:rich(d.body)},
      '관련 링크':{url:d.url||null},'이미지 링크':{url:d.imageLink||null}};
    if(additions.length||d.remove?.length){
      const files=(page?.properties['첨부파일'].files||[]).filter((_,i)=>!d.remove?.includes(i));
      if(files.length+additions.length>5)return fail(400,'첨부는 5개까지 가능합니다.');
      for(const f of additions)files.push(await upload(f));
      props['첨부파일']={files};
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
