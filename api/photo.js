const {session}=require('../lib/access');
const {decode,keyOf}=require('../lib/pictures');
const {getCache}=require('@vercel/functions');
const sharp=require('sharp');
const download=require('../lib/download-image');
async function optimize(bytes,width){
  const image=sharp(bytes,{limitInputPixels:50000000,failOn:'error'});
  const meta=await image.metadata();
  if(!['png','jpeg','webp','avif','heif','gif'].includes(meta.format)||meta.pages>1)throw Error('format');
  const target=width===800?150000:500000;
  let out;
  for(const quality of [82,70,58]){
    out=await image.clone().rotate().resize({width,height:width*2,fit:'inside',withoutEnlargement:true}).webp({quality}).toBuffer();
    if(out.length<=target)break;
  }
  return out;
}
const pending=new Map();
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET')return res.status(405).end();
  const args=decode(req.query.t);
  if(!args)return res.status(404).end();
  const [scope,width,key,src]=args;
  if(scope!=='public'&&!session(req))return res.status(401).end();
  const cache=getCache(),id='photo-v1-'+scope+'-'+width+'-'+key;
  const etag='"'+id+'"';
  res.setHeader('Vary','Cookie');
  if(req.headers['if-none-match']===etag)return res.status(304).end();
  let url=typeof src==='string'?src:null;
  try{
    const cached=await cache.get(id).catch(()=>null);
    let bytes;
    if(typeof cached==='string')bytes=Buffer.from(cached,'base64');
    else{
      if(!url){
        url=await cache.get('photo-src-'+key).catch(()=>null);
        if(!url){
          const [page,field,index]=src;
          const row=await require('../lib/topic-mirror').notion('pages/'+page,undefined,'GET');
          url=row.properties[field].files[index].file.url;
          if(keyOf(url,true)!==key||row.in_trash||row.properties.미노출?.checkbox)return res.status(404).end();
        }
      }
      if(!pending.has(id))pending.set(id,(async()=>{
        const out=await optimize(await download(url),width);
        if(out.length<1400000)await cache.set(id,out.toString('base64'),{ttl:604800}).catch(()=>{});
        return out;
      })().finally(()=>pending.delete(id)));
      bytes=await pending.get(id);
    }
    res.setHeader('ETag',etag);
    res.setHeader('X-Photo-Cache',cached?'hit':'miss');
    res.setHeader('Cache-Control',scope==='public'?'public, max-age=3600':'private, no-cache');
    res.setHeader('Content-Type','image/webp');
    return res.status(200).end(bytes);
  }catch{
    if(url){res.setHeader('Location',url);return res.status(302).end();}
    return res.status(502).end();
  }
};
module.exports.optimize=optimize;

