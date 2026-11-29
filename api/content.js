const {session,noStore,upstream,publicTopics}=require('../lib/access');
module.exports=async(req,res)=>{
  noStore(res);
  if(req.method!=='GET')return res.status(405).end();
  const action=String(req.query.action||'');
  if(!['getTopics','getComments'].includes(action))return res.status(400).end();
  const user=session(req)?.user;
  if(action==='getComments'&&!user&&req.query.count!=='1')return res.status(401).json({error:'로그인 후 읽을 수 있습니다.'});
  try{
    const rows=await upstream({action,topicId:req.query.topicId},user);
    if(!Array.isArray(rows))return res.status(502).json({error:'내용을 불러오지 못했습니다.'});
    return res.status(200).json(action==='getTopics'&&!user?publicTopics(rows):action==='getComments'&&req.query.count==='1'?rows.map(()=>({})):rows);
  }catch(_){return res.status(503).json({error:'잠시 후 다시 시도해 주세요.'});}
};
