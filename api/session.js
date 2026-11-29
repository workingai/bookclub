const {API,session,setCookie,noStore,sameOrigin,upstream}=require('../lib/access');
module.exports=async(req,res)=>{
  noStore(res);
  if(req.method==='GET')return res.status(200).json({user:session(req)?.user||null});
  if(!sameOrigin(req))return res.status(403).end();
  if(req.method==='DELETE'){setCookie(res,null);return res.status(200).json({success:true});}
  if(req.method!=='POST')return res.status(405).end();
  try{
    const data=typeof req.body==='string'?JSON.parse(req.body):req.body;
    const id=String(data?.id||'').trim();
    if(!id||id.length>80)return res.status(400).json({error:'닉네임을 입력해 주세요.'});
    if(data.signup){
      if(data.code!=='bookclub')return res.status(403).json({error:'가입 코드가 올바르지 않습니다.'});
      const response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({action:'addMember',id}),signal:AbortSignal.timeout(20000)});
      const result=await response.json();if(!result.success)return res.status(400).json({error:result.error||'가입에 실패했습니다.'});
    }
    const member=await upstream({action:'checkMember',id});
    if(!member.exists)return res.status(401).json({error:'등록된 회원 닉네임이 아닙니다.'});
    setCookie(res,id);return res.status(200).json({success:true,user:id});
  }catch(_){return res.status(503).json({error:'로그인 확인에 실패했습니다. 잠시 후 다시 시도해 주세요.'});}
};
