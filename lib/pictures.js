const crypto=require('node:crypto');
const {getCache,waitUntil}=require('@vercel/functions');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const sign=s=>crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET).update('photos-v1:'+s).digest('base64url');
const keyOf=(url,internal)=>digest(internal?url.split('?')[0]:url);
function picture(url,scope='member',width=800,page,field,index=0){
  if(!url||!process.env.BOOKCLUB_PUSH_SECRET||!/^https:\/\//i.test(url))return url;
  const path=url.split('?')[0];
  if(/\.(gif|svg)$/i.test(path)||path.startsWith('https://bookclub.workingai.kr/topics/'))return url;
  const internal=!!page?.properties?.[field]?.files?.[index]?.file;
  const key=keyOf(url,internal);
  if(internal){
    try{waitUntil(Promise.resolve(getCache().set('photo-src-'+key,url,{ttl:2400})).catch(()=>{}));}catch{}
  }
  const src=internal?[page.id,field,index]:url;
  const token=Buffer.from(JSON.stringify([scope,width,key,src])).toString('base64url');
  return '/api/photo?t='+token+'.'+sign(token);
}
function decode(t){
  if(typeof t!=='string'||t.length>6000)return;
  const [body,sig,...other]=t.split('.');
  if(other.length||!sig||sign(body)!==sig)return;
  return JSON.parse(Buffer.from(body,'base64url').toString());
}
module.exports={picture,decode,keyOf};

