const {session,noStore,publicTopics}=require('../lib/access');
module.exports=async(req,res)=>{
  noStore(res);
  if(req.method!=='GET')return res.status(405).end();
  const action=String(req.query.action||'');
  if(!['getTopics','getComments','getCommentCounts'].includes(action))return res.status(400).end();
  const user=session(req)?.user;
  if(action==='getComments'&&!user&&req.query.count!=='1')return res.status(401).json({error:'로그인 후 읽을 수 있습니다.'});
  try{
    if(action==='getCommentCounts')return res.json(await require('../lib/comments').counts());
    if(action==='getComments'){
      const id=req.query.topicId;
      if(typeof id!=='string'||!id||id.startsWith('discover:')||id.length>120)return res.status(400).end();
      const comments=await require('../lib/comments').list(id);
      return res.status(200).json(req.query.count==='1'?comments.map(()=>({})):comments);
    }
    const topics=require('../lib/topics');
    if(req.query.topicId){
      if(!user)return res.status(401).end();
      if(typeof req.query.topicId!=='string'||req.query.topicId.length>120)return res.status(400).end();
      const page=await topics.find(req.query.topicId);
      if(!page||page.properties['미노출'].checkbox)return res.status(404).end();
      const detail=topics.row(page,true);
      detail.files.forEach((f,i)=>{
        if(/\.(jpe?g|png|gif|webp)$/i.test(f.name))f.display=require('../lib/pictures').picture(f.url,'member',1600,page,'첨부파일',i);
      });
      return res.json([detail]);
    }
    const rows=await topics.list(!!user);
    return res.json(user?rows:publicTopics(rows));
  }catch(_){return res.status(503).json({error:'잠시 후 다시 시도해 주세요.'});}
};
