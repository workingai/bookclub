const source='43f0a874-f524-819f-b9e8-000b17864ff7';
async function notion(path,body,method='POST'){
  const r=await fetch('https://api.notion.com/v1/'+path,{
    method,headers:{Authorization:'Bearer '+process.env.NOTION_TOKEN,'Notion-Version':'2025-09-03','Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(9000)
  });
  if(!r.ok)throw Error('Notion '+r.status);
  return r.json();
}
function chunks(value){
  const parts=[];
  let content='';
  for(const c of String(value??'')){
    if(content.length+c.length>2000){parts.push({text:{content}});content='';}
    content+=c;
  }
  if(content)parts.push({text:{content}});
  return parts;
}
function properties(row){
  const rich=v=>({rich_text:chunks(v)});
  const date=String(row.Date||'').match(/^(\d{4})[-. /]*(\d{1,2})[-. /]*(\d{1,2})/);
  const url=String(row.URL||'').trim();
  return {
    '제목':{title:chunks(row.Subject)},'작성자':rich(row.ID),
    '원본 글 ID':rich(row['Topic ID']),'도서·주제 메모':rich(row.Book),
    '리뷰':rich(row.Review),'토픽':rich(row.Topic),
    '관련 링크':{url:/^https?:\/\//i.test(url)?url:null},
    ...(date?{'작성일':{date:{start:[date[1],date[2].padStart(2,'0'),date[3].padStart(2,'0')].join('-')}}}:{})
  };
}
async function mirror(id,row){
  if(!id||row&&row['Topic ID']!==id)throw Error('Missing or mismatched topic ID');
  const {results,has_more}=await notion('data_sources/'+source+'/query',{
    filter:{property:'원본 글 ID',rich_text:{equals:id}},page_size:2
  });
  if(has_more||results.length>1)throw Error('Duplicate topic ID');
  const page=results[0];
  if(page)return notion('pages/'+page.id,row?{properties:properties(row)}:{in_trash:true},'PATCH');
  if(row)return notion('pages',{parent:{type:'data_source_id',data_source_id:source},properties:properties(row)});
}
module.exports={mirror,properties,notion,source,chunks};
