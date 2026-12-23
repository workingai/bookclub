const {API,session,noStore,sameOrigin,upstream}=require('../lib/access');
const {mirror}=require('../lib/topic-mirror');
const crypto=require('node:crypto');

// A receipt permits retrying just the mirror, never the original write.
function receipt(user,id,deleted){
  return crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET)
    .update(JSON.stringify(['topic-sync-v1',user,id,deleted])).digest('base64url');
}
async function sync(user,id,deleted,row){
  try{
    if(!deleted&&!row){
      const rows=await upstream({action:'getTopics'},user);
      row=rows.find(item=>item['Topic ID']===id);
      if(!row)return null; // Already deleted after this save.
      if(!('Review' in row&&'Topic' in row))throw Error('Incomplete row');
    }
    await mirror(id,deleted?null:row);
    return null;
  }catch(e){
    console.error('Topic sync pending',e.message.startsWith('Notion ')?e.message:'unavailable');
    return {action:'retry',topicId:id,deleted,proof:receipt(user,id,deleted)};
  }
}
module.exports=async(req,res)=>{
  noStore(res);
  if(req.method!=='POST')return res.status(405).end();
  const user=session(req)?.user;
  if(!user||!sameOrigin(req))return res.status(403).json({success:false,error:'다시 로그인해 주세요.'});
  let data;
  try{data=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{}
  const {action,topicId}=data||{};
  const fail=error=>res.status(200).json({success:false,error});
  if(action==='retry'){
    if(typeof topicId!=='string'||typeof data.deleted!=='boolean'||data.proof!==receipt(user,topicId,data.deleted))return res.status(403).end();
    return res.json({success:true,pending:await sync(user,topicId,data.deleted)});
  }
  if(!['addTopic','updateTopic','deleteTopic'].includes(action)||data.id!==user)return fail('로그인 정보를 확인해 주세요.');
  if(action!=='addTopic'&&(!topicId||typeof topicId!=='string'||typeof data.author!=='string'||
    (data.author.toLowerCase()!==user.toLowerCase()&&!['admin','관리자'].includes(user))))return fail('작성자와 글 정보를 확인해 주세요.');
  try{
    const response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(data),signal:AbortSignal.timeout(40000)});
    if(!response.ok)throw Error('Upstream unavailable');
    const result=await response.json();
    if(!result.success)return res.json(result);
    const added=action==='addTopic';
    const id=added?result.topic?.['Topic ID']:topicId;
    if(!id)return res.json({...result,missingId:true});
    const pending=await sync(user,id,action==='deleteTopic',added?result.topic:null);
    return res.json({...result,pending});
  }catch{return res.status(502).json({error:'저장 결과를 확인하지 못했습니다.'});}
};
