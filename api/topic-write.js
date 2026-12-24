const {session,noStore,sameOrigin}=require('../lib/access');
const {source,properties,notion}=require('../lib/topic-mirror');
const {find,row}=require('../lib/topics');
const {parseFiles,upload}=require('../lib/attachments');
const crypto=require('node:crypto');
module.exports=async(req,res)=>{
  noStore(res);
  if(req.method!=='POST')return res.status(405).end();
  const auth=session(req);
  const user=sameOrigin(req)&&await require('../lib/board-member').boardMember(auth);
  if(!user||!sameOrigin(req))return res.status(403).json({success:false,error:'다시 로그인해 주세요.'});
  const fail=error=>res.json({success:false,error});
  let d;
  try{d=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{}
  if(!['addTopic','updateTopic','deleteTopic'].includes(d?.action)||d.id!==user)return fail('로그인 정보를 확인해 주세요.');
  const adding=d.action==='addTopic';
  const id=adding?'n-'+(d.requestId||crypto.randomUUID()):d.topicId;
  if(typeof id!=='string'||!id||id.length>120||adding&&!/^n-[a-f0-9-]{36}$/i.test(id))return fail('글 정보를 확인해 주세요.');
  try{
    const page=await find(id);
    const prev=page&&row(page,true);
    if(page&&(page.properties['미노출'].checkbox||(prev.ID.toLowerCase()!==user.toLowerCase()&&!(auth.admin&&auth.write))))return fail('본인 글만 변경할 수 있습니다.');
    if(!adding&&!page)return fail('글을 찾을 수 없습니다.');
    if(page&&adding)return res.json({success:true,topic:prev});
    if(page&&d.version&&d.version!==prev.version)return fail('글이 변경되었습니다. 입력 내용을 복사한 뒤 새로고침해 주세요.');
    if(d.action==='deleteTopic'){
      await notion('pages/'+page.id,{in_trash:true},'PATCH');
      return res.json({success:true});
    }
    if(![d.subject,d.book].every(v=>typeof v==='string'&&v.trim()))return fail('글 제목과 책·작품명을 확인해 주세요.');
    if(typeof d.review!=='string'||typeof d.topic!=='string'||(!d.review.trim()&&!d.topic.trim()))return fail('리뷰와 토픽 중 한 가지 이상 작성해 주세요.');
    if(d.url&&(!/^https?:\/\//i.test(d.url)||d.url.length>2000))return fail('관련 링크를 확인해 주세요.');
    const item={'Topic ID':id,ID:prev?.ID||user,Date:prev?.Date||new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}),
      Subject:d.subject,Book:d.book,Topic:d.topic,Review:d.review,URL:d.url||''};
    const fields=properties(item);
    if(prev){
      for(const name of ['작성일','작성자','원본 글 ID'])delete fields[name];
      for(const [name,key] of Object.entries({'제목':'Subject','토픽':'Topic','리뷰':'Review','도서·주제 메모':'Book','관련 링크':'URL'}))
        if(item[key]===prev[key])delete fields[name];
    }
    let files;
    try{files=parseFiles(d.files||[],user);}catch{return fail('PDF는 파일당 20MB, 이미지는 한 장당 3MB까지 첨부할 수 있습니다.');}
    if(files.length||d.remove?.length){
      if(prev&&(!d.version||!Array.isArray(d.remove)))return fail('첨부 목록을 다시 확인해 주세요.');
      const keep=(page?.properties['첨부파일'].files||[]).filter((_,i)=>!d.remove.includes(i));
      if(keep.length+files.length>5)return fail('최대 5개까지 첨부할 수 있습니다.');
      for(const f of files)keep.push(await upload(f));
      fields['첨부파일']={files:keep};
    }
    if(!page)await notion('pages',{parent:{type:'data_source_id',data_source_id:source},properties:fields});
    else if(Object.keys(fields).length)await notion('pages/'+page.id,{properties:fields},'PATCH');
    return res.json({success:true,topic:item});
  }catch{return fail('저장 결과를 확인하지 못했습니다. 목록을 확인한 후 다시 시도해 주세요.');}
};
