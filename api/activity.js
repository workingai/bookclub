const {session,noStore,sameOrigin}=require('../lib/access');
const {notion,source,chunks}=require('../lib/topic-mirror');
const {createHash}=require('node:crypto');
const discovery='43f0a874-f524-81e4-b1db-000b094354cd',comments='43f0a874-f524-811e-b111-000bac954788',members='43f0a874-f524-8159-9820-000b04800797';
const text=p=>(p?.rich_text||p?.title||[]).map(x=>x.plain_text).join('');
const query=(id,body)=>notion('data_sources/'+id+'/query',body);
async function rows(id,filter){
  const pages=[];let cursor;
  do{
    const data=await query(id,{filter,start_cursor:cursor});
    pages.push(...data.results);cursor=data.next_cursor;
  }while(cursor);
  return pages;
}
let cache,expires=0;
async function feed(){
  if(cache&&Date.now()<expires)return cache;
  const since=new Date(Date.now()-7*86400000).toISOString();
  const firstDay=new Date(Date.now()+9*3600000-6*86400000).toISOString().slice(0,10);
  // A Notion import may be newer than the original post or comment.
  function eventTime(page){
    const original=page.properties.작성일?.date?.start;
    if(!original)return page.created_time;
    if(original.slice(0,10)<firstDay)return '';
    if(original.length>10)return new Date(original).toISOString();
    const createdDay=new Date(Date.parse(page.created_time)+9*3600000).toISOString().slice(0,10);
    return createdDay===original?page.created_time:new Date(original+'T00:00:00+09:00').toISOString();
  }
  const visible={property:'미노출',checkbox:{equals:false}};
  expires=Date.now()+30000;
  cache=Promise.all([rows(source,visible),rows(discovery,visible),rows(comments,{and:[
    {property:'삭제됨',checkbox:{equals:false}},{timestamp:'created_time',created_time:{on_or_after:since}}
  ]})]).then(([topics,posts,replies])=>{
    const parents=new Map(),events=[];
    for(const group of [topics,posts]){
      for(const page of group){
        const p=page.properties,post=group===topics?text(p['원본 글 ID']):'discover:'+page.id;
        if(!post||p.미노출?.checkbox!==false)continue;
        const title=text(p.제목)||'제목 없음';
        parents.set(post,title);
        const time=eventTime(page);
        if(time>=since)events.push({post,title,author:text(p.작성자),time});
      }
    }
    for(const page of replies){
      const p=page.properties,post=text(p['원본 글 ID']),comment=text(p['원본 댓글 ID']);
      if(!comment||!parents.has(post)||p.삭제됨?.checkbox!==false)continue;
      const time=eventTime(page);
      if(time<since)continue;
      events.push({post,comment,title:parents.get(post),author:text(p.작성자),time,excerpt:text(p.댓글).slice(0,80)});
    }
    return events.sort((a,b)=>b.time.localeCompare(a.time)).map(e=>({...e,
      key:createHash('sha256').update(JSON.stringify([e.post,e.comment])).digest('hex').slice(0,24)}));
  }).catch(e=>{cache=null;throw e;});
  return cache;
}
module.exports=async(req,res)=>{
  noStore(res);
  const user=session(req)?.user;
  if(!user||!sameOrigin(req))return res.status(401).end();
  const write=req.method==='POST';
  if(!write&&req.method!=='GET')return res.status(405).end();
  const keys=req.body?.keys;
  if(write&&(req.body?.user!==user||!Array.isArray(keys)||keys.length>100||!keys.every(k=>typeof k==='string'&&/^[a-f0-9]{24}$/.test(k))))return res.status(400).end();
  try{
    const {results}=await query(members,{filter:{property:'닉네임',title:{equals:user}},page_size:2});
    const member=results[0],p=member?.properties;
    if(results.length!==1||p.상태.select?.name!=='활동 중')return res.status(403).end();
    const read=new Set(text(p['읽은 알림']).split(' ').filter(Boolean));
    if(write){
      // Preserve reads made on other devices, including events outside this instance's cache.
      const merged=[...new Set([...read,...keys])].slice(-3000);
      if(keys.some(k=>!read.has(k)))await notion('pages/'+member.id,{properties:{'읽은 알림':{rich_text:chunks(merged.join(' '))}}},'PATCH');
      return res.json({ok:true});
    }
    const events=await feed();
    return res.json({user,events:events.filter(e=>e.author!==user&&!read.has(e.key))});
  }catch{return res.status(503).json({error:'알림을 불러오지 못했습니다.'});}
};
