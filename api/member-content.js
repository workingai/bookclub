const fs=require('node:fs');
const path=require('node:path');
const {session,noStore}=require('../lib/access');
module.exports=async(req,res)=>{
  noStore(res);
  if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
  const raw=String(req.query.path||'');
  const normalized=/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(raw)?raw+'/':raw;
  const target=normalized.endsWith('/')?normalized+'index.html':normalized;
  const issue=/^(20\d{2}-(?:0[1-9]|1[0-2]))\/index\.html$/.exec(target);
  const latest=raw==='latest/';
  if(!latest&&!issue&&!/^(?:2026-(?:10|11)\/(?:index\.html|article-[1-5]\.(?:svg|webp))|bookclub-2026-10\.pdf)$/.test(target))return res.status(404).end();
  if(!session(req)){
    const dest='/topics/'+normalized;
    res.setHeader('Location','/?login=1&returnTo='+encodeURIComponent(dest));
    return res.status(303).end();
  }
  if(latest){
    try{
      const [issue]=await require('../lib/journal').published();
      if(!issue){
        res.setHeader('Content-Type','text/html; charset=utf-8');
        return res.status(404).end('<p>토픽 저널은 아직 준비 중입니다.</p><a href="/#discussion">게시판으로 돌아가기</a>');
      }
      res.setHeader('Location','/topics/'+issue.month+'/');
      return res.status(302).end();
    }catch{return res.status(503).end('저널을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');}
  }
  if(issue){
    try{
      const html=await require('../lib/journal').render(issue[1]);
      res.setHeader('Content-Type','text/html; charset=utf-8');
      if(!html)return res.status(404).end('<p>이달의 토픽 저널은 아직 준비 중입니다.</p><a href="/#discussion">게시판으로 돌아가기</a>');
      return res.status(200).end(req.method==='HEAD'?undefined:html);
    }catch{return res.status(503).end('저널을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');}
  }
  if(target.endsWith('.pdf')){
    try{
      const rows=await require('../lib/journal').published();
      if(!rows.some(r=>r.month==='2026-10'&&r.properties['PDF 링크']?.url?.endsWith('/'+target)&&!r.properties.PDF.files.length))return res.status(404).end();
    }catch{return res.status(503).end();}
  }
  const file=path.join(process.cwd(),'topics',target);
  const mime={'.html':'text/html; charset=utf-8','.pdf':'application/pdf','.webp':'image/webp','.svg':'image/svg+xml'}[path.extname(file)];
  try{
    const stat=fs.statSync(file);res.setHeader('Content-Type',mime);
    if(req.method==='HEAD')return res.status(200).end();
    // Stream the existing PDF without buffering the full issue in a response.
    const stream=fs.createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);
  }catch(_){return res.status(404).end();}
};
