const {session,sameOrigin,noStore}=require('../lib/access');
const {upload,pdfProof,parseFiles}=require('../lib/attachments');
const {createHash}=require('node:crypto');
const partSize=1250000, limit=20*1024*1024;
module.exports=async(req,res)=>{
  noStore(res);
  const fail=(code,error)=>res.status(code).json({error});
  if(req.method!=='POST')return res.status(405).end();
  const auth=session(req);
  const user=sameOrigin(req)&&await require('../lib/board-member').boardMember(auth);
  if(!user||!sameOrigin(req))return fail(403,'다시 로그인해 주세요.');
  if(req.body?.photo){
    const {name,data}=req.body.photo;
    let photo;
    try{
      [photo]=parseFiles([{name,data}]);
      if(!photo.type.startsWith('image/'))throw Error();
    }catch{return fail(400,'사진은 한 장당 3MB까지 가능합니다.');}
    try{
      const file=await upload(photo);
      const receipt={name:photo.name,uploadId:file.file_upload.id,expires:Date.now()+3000000};
      return res.json({...receipt,proof:pdfProof(user,receipt)});
    }catch{return fail(502,'사진을 저장하지 못했습니다. 다시 시도해 주세요.');}
  }
  const {id,index,size,name,data,hash}=req.body||{};
  if(!Number.isSafeInteger(size)||size<5||size>limit)return fail(400,'PDF는 한 파일당 20MB까지 가능합니다.');
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id)||typeof name!=='string'||!/^.{1,115}\.pdf$/i.test(name)||/[\\/\x00-\x1f]/.test(name))return fail(400,'PDF 파일 이름을 확인해 주세요.');
  const count=Math.ceil(size/partSize);
  const prefix=createHash('sha256').update(JSON.stringify(['pdf',user,id,name,size])).digest('hex');
  const key=i=>'pdf-'+prefix+'-'+i;
  try{
    let bytes;
    if(count===1){
      if(typeof data!=='string')return fail(400,'파일이 없습니다.');
      bytes=Buffer.from(data,'base64');
    }else{
      const cache=require('@vercel/functions').getCache();
      if(index!==undefined){
        if(!Number.isInteger(index)||index<0||index>=count||typeof data!=='string'||data.length>1666668)return fail(400,'파일 조각 오류');
        const part=Buffer.from(data,'base64');
        if(part.length!==Math.min(partSize,size-index*partSize)||(!index&&part.toString('ascii',0,5)!=='%PDF-'))return fail(400,'PDF 파일을 확인해 주세요.');
        await cache.set(key(index),data,{ttl:600});
        return res.json({ok:true});
      }
      const parts=await Promise.all(Array.from({length:count},async(_,i)=>{
        const value=await cache.get(key(i));
        return typeof value==='string'?Buffer.from(value,'base64'):null;
      }));
      const missing=parts.flatMap((v,i)=>v?[]:[i]);
      if(missing.length)return res.json({missing});
      bytes=Buffer.concat(parts);
    }
    if(bytes.length!==size||bytes.toString('ascii',0,5)!=='%PDF-'||createHash('sha256').update(bytes).digest('hex')!==hash)return fail(400,'PDF가 올바르게 전송되지 않았습니다.');
    const file=await upload({name,type:'application/pdf',data:bytes});
    const receipt={name,uploadId:file.file_upload.id,expires:Date.now()+3000000};
    return res.json({...receipt,proof:pdfProof(user,receipt)});
  }catch(e){
    console.error('PDF upload',/^Notion \d+$/.test(e.message)?e.message:e.name);
    return fail(502,'PDF를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
};
