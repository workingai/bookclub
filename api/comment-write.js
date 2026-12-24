const {session,noStore,sameOrigin}=require('../lib/access');
const db=require('../lib/comments');
const crypto=require('node:crypto');
module.exports=async(req,res)=>{
  noStore(res);
  const fail=(code,error)=>res.status(code).json({success:false,error});
  if(req.method!=='POST')return res.status(405).end();
  const auth=session(req);
  const user=sameOrigin(req)&&await require('../lib/board-member').boardMember(auth);
  if(!user||!sameOrigin(req))return fail(403,'다시 로그인해 주세요.');
  const {action,topicId,commentId,content,proof}=req.body||{};
  const valid=id=>typeof id==='string'&&id.length>0&&id.length<=120;
  if(!valid(topicId)||topicId.startsWith('discover:')||!['addComment','updateComment','deleteComment'].includes(action)||
    (action!=='addComment'&&!valid(commentId)))return fail(400,'글 정보를 확인해 주세요.');
  const value=typeof content==='string'?content.trim():'';
  if(['addComment','updateComment'].includes(action)&&(!value||value.length>3000))return fail(400,'댓글은 1~3000자로 입력해 주세요.');
  try{
    if(action!=='addComment'){
      if(!await db.change(user,{action,topicId,commentId,content:value}))return fail(403,'본인이 작성한 댓글만 변경할 수 있습니다.');
      return res.json({success:true});
    }
    const parent=await db.parent(topicId);
    {
      const comment={'Topic ID':topicId,'Comment ID':crypto.randomUUID(),AuthorID:user,Content:value,
        CreatedAt:new Date().toLocaleString('sv-SE',{timeZone:'Asia/Seoul'})};
      await db.insert(comment,parent);
      return res.json({success:true,comment});
    }
  }catch{return fail(503,'댓글 처리 결과를 확인하지 못했습니다.');}
};
