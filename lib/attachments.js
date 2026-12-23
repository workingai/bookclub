async function call(path,body,method=body?'POST':'GET'){
  const form=body instanceof FormData;
  const r=await fetch('https://api.notion.com/v1/'+path,{method,headers:{
    Authorization:'Bearer '+process.env.NOTION_TOKEN,'Notion-Version':'2025-09-03',
    ...form?{}:{'Content-Type':'application/json'}
  },body:form?body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});
  if(!r.ok)throw Error('Notion '+r.status);
  return r.json();
}
function pdfProof(user,file){
  return require('node:crypto').createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET)
    .update(JSON.stringify(['pdf-v1',user,file.name,file.uploadId,file.expires])).digest('base64url');
}
function parseFiles(files,user){
  let total=0;
  if(!Array.isArray(files)||files.length>5)throw Error('invalid');
  return files.map(f=>{
    const name=String(f.name).replace(/[\\/\x00-\x1f]/g,'_').slice(-120);
    const ext=name.split('.').pop().toLowerCase();
    const type=new Map([['jpg','image/jpeg'],['jpeg','image/jpeg'],['png','image/png'],['webp','image/webp'],['gif','image/gif'],['pdf','application/pdf']]).get(ext);
    if(f.uploadId){
      if(!user||ext!=='pdf'||name!==f.name||!Number.isSafeInteger(f.expires)||f.expires<=Date.now()||f.proof!==pdfProof(user,f))throw Error('invalid receipt');
      return {name,uploadId:f.uploadId};
    }
    const data=Buffer.from(f.data,'base64');
    total+=data.length;
    const sig={jpg:'ffd8ff',jpeg:'ffd8ff',png:'89504e470d0a1a0a',gif:'47494638',webp:'52494646',pdf:'25504446'};
    if(!type||!data.toString('hex',0,8).startsWith(sig[ext])||total>3000000)throw Error('invalid');
    return {name,type,data};
  });
}
async function upload({name,type,data,uploadId}){
  if(uploadId)return {name,type:'file_upload',file_upload:{id:uploadId}};
  const {id}=await call('file_uploads',{filename:name,content_type:type});
  const form=new FormData();
  form.append('file',new Blob([data],{type}),name);
  const sent=await call('file_uploads/'+id+'/send',form);
  if(sent.status!=='uploaded')throw Error('upload');
  return {name,type:'file_upload',file_upload:{id}};
}
module.exports={call,parseFiles,upload,pdfProof};
