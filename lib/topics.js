const {source,notion}=require('./topic-mirror');
const read=p=>(p.title||p.rich_text).map(x=>x.plain_text).join('');
const query=data=>notion('data_sources/'+source+'/query',data);
async function find(id){
  const {results}=await query({filter:{property:'원본 글 ID',rich_text:{equals:id}},page_size:2});
  if(results.length>1)throw Error('Duplicate source ID');
  return results[0];
}
function row(page,full=false){
  const p=page.properties;
  const item={'Topic ID':read(p['원본 글 ID']),ID:read(p['작성자']),Book:read(p['도서·주제 메모']),
    Date:p['작성일'].date?.start||'',Subject:read(p['제목'])};
  if(full)Object.assign(item,{Topic:read(p['토픽']),Review:read(p['리뷰']),URL:p['관련 링크'].url||'',
    version:page.last_edited_time,files:p['첨부파일'].files.map(f=>({name:f.name,url:f.file?.url||f.external?.url}))});
  return item;
}
async function list(previews=false){
  const rows=[];
  let cursor;
  do{
    const result=await query({filter:{property:'미노출',checkbox:{equals:false}},
      sorts:[{property:'작성일',direction:'ascending'},{timestamp:'created_time',direction:'ascending'}],start_cursor:cursor});
    rows.push(...result.results.map(p=>{
      const item=row(p);
      if(previews){
        const preview=(read(p.properties['리뷰']).trim()||read(p.properties['토픽']).trim()).replace(/\s+/g,' ');
        item.Preview=Array.from(preview).slice(0,260).join('');
      }
      return item;
    }).filter(r=>r['Topic ID']));
    cursor=result.has_more?result.next_cursor:null;
  }while(cursor);
  return rows;
}
module.exports={row,list,find};
