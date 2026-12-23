const snapshot=require('../lib/archive-snapshot.json');
const source='2500a874-f524-8037-bbfa-000b45f2ce6e';
const plain=values=>(values||[]).map(v=>v.plain_text).join('').trim();
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='GET')return res.status(405).end();
  const key=process.env.NOTION_TOKEN?.trim();
  if(!key){res.setHeader('X-Archive-Source','notion-snapshot');return res.status(200).json(snapshot);}
  try{
    const books=[];let cursor;
    do{
      const response=await fetch('https://api.notion.com/v1/data_sources/'+source+'/query',{
        method:'POST',headers:{Authorization:'Bearer '+key,'Notion-Version':'2025-09-03','Content-Type':'application/json'},
        body:JSON.stringify({page_size:100,start_cursor:cursor,filter:{property:'미노출',checkbox:{equals:false}},sorts:[{property:'날짜',direction:'descending'}]}),
        signal:AbortSignal.timeout(12000)
      });
      if(response.status===404){
        const db=await fetch('https://api.notion.com/v1/databases/2500a874-f524-80c1-9c49-cd4e5f38aff7',{headers:{Authorization:'Bearer '+key,'Notion-Version':'2025-09-03'}});
        res.setHeader('X-Archive-Database',String(db.status));
      }
      if(!response.ok){res.setHeader('X-Archive-Status',String(response.status));throw Error('Notion '+response.status);}
      const page=await response.json();
      for(const row of page.results){
        const p=row.properties;
        if(p?.미노출?.checkbox!==false||row.archived||row.in_trash)continue;
        const name=plain(p.이름?.title);if(!name)continue;
        const cover=p.커버?.files?.[0];
        const url=cover?.external?.url||cover?.file?.url||'';
        books.push({name,author:plain(p.저자?.rich_text),date:p.날짜?.date?.start||'',url:url.startsWith('https://')?require('../lib/pictures').picture(url,'public',800,row,'커버'):''});
      }
      cursor=page.has_more?page.next_cursor:null;
    }while(cursor);
    res.setHeader('X-Archive-Source','notion-live');return res.status(200).json(books);
  }catch(e){console.error('Archive query failed',e.name);res.setHeader('X-Archive-Error',e.name);res.setHeader('X-Archive-Source','notion-snapshot');return res.status(200).json(snapshot);}
};
