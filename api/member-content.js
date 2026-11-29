const fs=require('node:fs');
const path=require('node:path');
const {session,noStore}=require('../lib/access');
module.exports=async(req,res)=>{
  noStore(res);
  if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
  const raw=String(req.query.path||'');
  const normalized=/^2026-(?:10|11)$/.test(raw)?raw+'/':raw;
  const target=normalized.endsWith('/')?normalized+'index.html':normalized;
  if(!/^(?:2026-(?:10|11)\/(?:index\.html|article-[1-5]\.(?:svg|webp))|bookclub-2026-10\.pdf)$/.test(target))return res.status(404).end();
  if(!session(req)){
    const dest='/topics/'+normalized;
    res.setHeader('Location','/?login=1&returnTo='+encodeURIComponent(dest));
    return res.status(303).end();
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
