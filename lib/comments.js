const {source,notion,chunks}=require('./topic-mirror');
const comments='43f0a874-f524-811e-b111-000bac954788';
const read=prop=>(prop.title||prop.rich_text).map(p=>p.plain_text).join('');
const eq=(property,equals)=>({property,rich_text:{equals}});
async function query(db,filter){
  const pages=[];
  let cursor;
  do{
    const result=await notion('data_sources/'+db+'/query',{filter,start_cursor:cursor});
    pages.push(...result.results);
    cursor=result.has_more?result.next_cursor:null;
  }while(cursor);
  return pages;
}
async function one(db,filter){
  const pages=await query(db,filter);
  if(pages.length>1)throw Error('Duplicate ID');
  return pages[0];
}
function row(page){
  const p=page.properties;
  return {'Comment ID':read(p['원본 댓글 ID']),'Topic ID':read(p['원본 글 ID']),
    AuthorID:read(p['작성자']),Content:read(p['댓글']),CreatedAt:read(p['원본 작성시각'])};
}
const byId=id=>one(comments,eq('원본 댓글 ID',id));
async function parent(topicId){
  const page=await one(source,eq('원본 글 ID',topicId));
  if(!page||page.properties['미노출']?.checkbox)throw Error('Missing parent');
  return page.id;
}
async function insert(c,pageId){
  const rich=value=>({rich_text:chunks(value)});
  const date=c.CreatedAt.replace(/ (\d):/,' 0$1:').replace(' ','T')+'+09:00';
  const properties={'댓글':{title:chunks(c.Content)},'작성자':rich(c.AuthorID),
    ...(pageId?{'게시글':{relation:[{id:pageId}]}}:{}),'원본 글 ID':rich(c['Topic ID']),
    '원본 댓글 ID':rich(c['Comment ID']),'원본 작성시각':rich(c.CreatedAt),
    '작성일':{date:{start:date}}};
  await notion('pages',{parent:{type:'data_source_id',data_source_id:comments},properties});
}
const active={property:'삭제됨',checkbox:{equals:false}};
async function list(topicId){
  const pages=await query(comments,{and:[active,eq('원본 글 ID',topicId)]});
  return pages.map(row).sort((a,b)=>a.CreatedAt.localeCompare(b.CreatedAt,'en',{numeric:true}));
}
async function counts(discovery=false){
  const result=Object.create(null);
  for(const page of await query(comments,active)){
    const id=read(page.properties['원본 글 ID']);
    if(id.startsWith('discover:')!==discovery)continue;
    result[id]=(result[id]||0)+1;
  }
  return result;
}
async function change(user,data){
  const page=await byId(data.commentId);
  if(!page||page.properties['삭제됨'].checkbox)return false;
  const c=row(page);
  if(c.AuthorID!==user||c['Topic ID']!==data.topicId)return false;
  const properties=data.action==='deleteComment'?{'삭제됨':{checkbox:true}}:{'댓글':{title:chunks(data.content)}};
  await notion('pages/'+page.id,{properties},'PATCH');
  return true;
}
module.exports={list,counts,change,insert,parent,byId};
