const {session,noStore,sameOrigin,API,upstream}=require('../lib/access');
const db=require('../lib/comments');
const crypto=require('node:crypto');
function sign(user,topicId,id){
  return crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET)
    .update(JSON.stringify(['sync-comment',user,topicId,id])).digest('base64url');
}
module.exports=async(req,res)=>{
  noStore(res);
  const fail=(code,error)=>res.status(code).json({success:false,error});
  if(req.method!=='POST')return res.status(405).end();
  const user=session(req)?.user;
  if(!user||!sameOrigin(req))return fail(403,'다시 로그인해 주세요.');
  const {action,topicId,commentId,content,proof}=req.body||{};
  const valid=id=>typeof id==='string'&&id.length>0&&id.length<=120;
  if(!valid(topicId)||!['addComment','updateComment','deleteComment','retryComment'].includes(action)||
    (action!=='addComment'&&!valid(commentId)))return fail(400,'글 정보를 확인해 주세요.');
  const value=typeof content==='string'?content.trim():'';
  if(['addComment','updateComment'].includes(action)&&(!value||value.length>3000))return fail(400,'댓글은 1~3000자로 입력해 주세요.');
  try{
    if(action==='retryComment'){
      if(proof!==sign(user,topicId,commentId))return fail(403,'잘못된 요청입니다.');
      if(!await db.byId(commentId)){
        const rows=await upstream({action:'getComments',topicId},user);
        const c=rows.find(r=>r['Comment ID']===commentId&&r['Topic ID']===topicId&&r.AuthorID===user);
        if(!c)return fail(404,'원본 댓글이 없습니다.');
        await db.insert(c,await db.parent(topicId));
      }
      return res.json({success:true});
    }
    if(action!=='addComment'){
      if(!await db.change(user,{action,topicId,commentId,content:value}))return fail(403,'본인이 작성한 댓글만 변경할 수 있습니다.');
      return res.json({success:true});
    }
    const parent=await db.parent(topicId);
    if(topicId.startsWith('n-')){
      const comment={'Topic ID':topicId,'Comment ID':crypto.randomUUID(),AuthorID:user,Content:value,
        CreatedAt:new Date().toLocaleString('sv-SE',{timeZone:'Asia/Seoul'})};
      await db.insert(comment,parent);
      return res.json({success:true,comment});
    }
    const r=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain'},
      body:JSON.stringify({action,id:user,topicId,content:value}),signal:AbortSignal.timeout(40000)});
    const result=await r.json();
    const c=result.comment,id=c?.['Comment ID'];
    if(!result.success||!valid(id)||c.AuthorID!==user||c['Topic ID']!==topicId)return fail(502,'등록 결과를 확인하지 못했습니다.');
    try{await db.insert(c,parent);}
    catch{
      return res.json({success:true,comment:c,pending:{action:'retryComment',topicId,commentId:id,proof:sign(user,topicId,id)}});
    }
    return res.json({success:true,comment:c});
  }catch{return fail(503,'댓글 처리 결과를 확인하지 못했습니다.');}
};
