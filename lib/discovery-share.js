const source='43f0a874-f524-81e4-b1db-000b094354cd';
const text=p=>(p?.title||p?.rich_text||[]).map(x=>x.plain_text).join('');
const link=s=>/^https?:\/\//i.test(s||'')?s:'';
const {call}=require('./attachments');
const crypto=require('node:crypto');
const origin='https://bookclub.workingai.kr';
function sharePath(id){
  const signature=crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET).update('discovery-share-v1:'+id).digest('base64url');
  return '/share/'+id+'.'+signature;
}
function escapeHTML(s){
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
async function preview(req,res){
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  const match=/^([a-f0-9-]{36})\.([\w-]{43})(\.jpg)?$/.exec(req.query.share);
  if(!match||sharePath(match[1])!=='/share/'+match[1]+'.'+match[2])return res.status(404).end();
  const id=match[1],path=sharePath(id);
  let page;
  try{page=await call('pages/'+id);}
  catch(e){return res.status(e.message==='Notion 404'?404:503).end();}
  const p=page.properties;
  if(page.parent?.data_source_id!==source||page.in_trash||page.archived||p['미노출']?.checkbox!==false)return res.status(404).end();
  const file=p['첨부파일'].files.find(f=>/\.(png|jpe?g|webp|gif)$/i.test(f.name));
  const image=link(p['이미지 링크'].url)||link(file?.file?.url||file?.external?.url);
  if(match[3]){
    if(!image)return res.status(404).end();
    res.setHeader('Content-Type','image/jpeg');
    if(req.method==='HEAD')return res.status(200).end();
    try{
      const bytes=await require('./download-image')(image);
      const photo=require('sharp')(bytes,{limitInputPixels:50000000,failOn:'error'});
      if(!['jpeg','png','webp','gif','avif','heif'].includes((await photo.metadata()).format))return res.status(404).end();
      const thumb=await photo.rotate().resize(800,600,{fit:'contain',background:'#fffaf0'}).flatten({background:'#fffaf0'}).jpeg({quality:82}).toBuffer();
      return res.status(200).end(thumb);
    }catch{return res.status(502).end();}
  }
  const title=escapeHTML(text(p['제목'])),url=origin+path;
  const dest='/discover.html?id='+id;
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.status(200).end(req.method==='HEAD'?undefined:`<!doctype html><html lang="ko"><head>
<meta charset="utf-8"><title>${title} · Book Club</title>
<meta property="og:type" content="article"><meta property="og:site_name" content="Book Club">
<meta property="og:title" content="${title}"><meta property="og:url" content="${url}">
<meta name="twitter:card" content="${image?'summary_large_image':'summary'}">
${image?'<meta property="og:image" content="'+url+'.jpg"><meta property="og:image:width" content="800"><meta property="og:image:height" content="600"><meta property="og:image:type" content="image/jpeg">':''}
</head><body><a href="${dest}">취향의 발견에서 보기</a><script>location.replace('${dest}')</script></body></html>`);
}
module.exports={preview,sharePath};
