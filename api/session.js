const {session,setCookie,noStore,sameOrigin}=require('../lib/access');
const {notion,chunks}=require('../lib/topic-mirror');
const crypto=require('node:crypto');
const derive=require('node:util').promisify(crypto.scrypt);
const source='43f0a874-f524-8159-9820-000b04800797';
const initialMembers=new Set(["43f0a874f524811990f8f509ef6189b2","43f0a874f52481629d32d945edbb66cd","43f0a874f52481708944e25d7a2525f6","43f0a874f52481af87ede26298db7018"]);
const rich=p=>p.rich_text.map(x=>x.plain_text).join('');
const equal=(a,b)=>a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
async function hash(pin,salt,id){
  const input=crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET).update('member-pin:'+id+':'+pin).digest();
  return (await derive(input,salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024})).toString('hex');
}
module.exports=async(req,res)=>{
  noStore(res);
  const fail=(status,error)=>res.status(status).json({error});
  if(!sameOrigin(req))return res.status(403).end();
  if(req.method==='DELETE'){setCookie(res,null);return res.status(200).json({success:true});}
  if(!['GET','POST'].includes(req.method))return res.status(405).end();
  try{
    const current=session(req),get=req.method==='GET';
    if(get&&!current)return res.status(200).json({user:null});
    const data=get?{}:typeof req.body==='string'?JSON.parse(req.body):req.body||{};
    const verify=data.action==='verify';
    const update=data.action==='updateProfile';
    const id=get||verify||update?current?.user:String(data.id||'').trim();
    if((verify||update)&&data.id!==id)return fail(403,'다시 로그인해 주세요.');
    if(!id||id.length>80||data.signup)return fail(400,'로그인 정보를 확인해 주세요.');
    const {results}=await notion('data_sources/'+source+'/query',{filter:{property:'닉네임',title:{equals:id}},page_size:2});
    const page=results[0],p=page?.properties;
    if(results.length!==1||p.상태.select?.name!=='활동 중'){
      if(get)setCookie(res,null);
      return fail(401,'활동 중인 회원의 닉네임을 확인해 주세요.');
    }
    const user=p.닉네임.title.map(x=>x.plain_text).join('');
    const role=p.권한.select?.name;
    if(!['관리자','일반회원'].includes(role))return fail(403,'회원 권한을 확인해 주세요.');
    const admin=role==='관리자';
    // Only members can be reset by unchecking PIN registration in Notion.
    const reset=!admin&&p['PIN 등록']?.checkbox===false&&!!rich(p.인증값);
    const stored=require('../lib/board-member').enrolled(p)?rich(p.인증값):'';
    const memberKey=page.id.replaceAll('-','');
    const requiresContact=initialMembers.has(memberKey);
    if(!requiresContact&&!['43f0a874f52481009558e7775139b3f7','43f0a874f52481a5851cdf9a1e1e0e8a'].includes(memberKey))return fail(403,'신규 가입이 종료되었습니다.');
    const initial=requiresContact&&!admin&&!stored&&!rich(p.인증값);
    if(!stored&&!initial)return fail(403,'가입이 종료되었습니다. 관리자에게 문의해 주세요.');
    if((get||verify||update)&&((initial&&current?.initial!==memberKey)||(!initial&&current?.initial))){
      setCookie(res,null);return fail(401,'다시 로그인해 주세요.');
    }
    const result={requiresContact,success:true,user,admin,setup:!stored,write:!!(get&&current.write&&stored&&current.admin===admin)};
    const unlocked=!!(stored&&current?.write&&current.profileKey===stored.split('.')[0]&&current.profileUntil>Date.now()&&current.admin===admin);
    const profile=()=>({hasPhone:!!p.전화번호?.phone_number,unlocked,
      ...(unlocked?{remaining:current.profileUntil-Date.now(),phone:p.전화번호?.phone_number||''}:{})});
    if(get&&req.query?.profile==='1')result.profile=profile();
    if(update&&!unlocked)return fail(403,'PIN 확인 시간이 지났습니다. 다시 확인해 주세요.');
    const login=!get&&!verify&&!update;
    if(login&&!data.pin)return fail(400,'비밀번호를 입력해 주세요.');
    if(verify||update||login){
      const pin=String(data.pin||'').normalize('NFC');
      if(!update&&!/^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]{4,12}$/u.test(pin))return fail(400,'비밀번호는 한글, 영문, 숫자로 4~12자 입력해 주세요.');
      if(!reset&&Date.parse(p.잠금.date?.start)>Date.now())return fail(429,'잠시 후 다시 시도해 주세요. 잠금은 15분 후 해제됩니다.');
      const patch=properties=>notion('pages/'+page.id,{properties},'PATCH');
      const [salt,digest]=stored.split('.');
      if(!update&&(stored?!equal(await hash(pin,salt,page.id),digest):login&&pin!=='0000')){
        const n=(p.실패.number||0)+1;
        await patch({실패:{number:n>=5?0:n},잠금:{date:n>=5?{start:new Date(Date.now()+900000).toISOString()}:null}});
        return fail(403,n>=5?'5회 오류로 15분간 잠겼습니다.':'비밀번호를 확인해 주세요.');
      }
      const changes={실패:{number:0},잠금:{date:null}};
      if(login&&initial){
        if(p.실패.number||p.잠금.date)await patch(changes);
        setCookie(res,user,{initial:memberKey});
        return res.status(200).json(result);
      }
      let profileKey=salt;
      const next=update?String(data.newPin||'').normalize('NFC'):pin;
      if(!stored||(update&&(next||data.confirm))){
        if(!/^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]{4,12}$/u.test(next))return fail(400,'새 PIN은 한글, 영문, 숫자로 4~12자 입력해 주세요.');
        if(next==='0000')return fail(400,'초기 비밀번호와 다른 비밀번호를 입력해 주세요.');
        if(next!==String(data.confirm||'').normalize('NFC'))return fail(400,'두 PIN이 일치하지 않습니다.');
        const random=crypto.randomBytes(16).toString('hex');
        profileKey=random;
        changes.인증값={rich_text:chunks(random+'.'+await hash(next,random,page.id))};
        changes.등록키={rich_text:[]};
        changes['PIN 등록']={checkbox:true};
      }
      if(update||(verify&&data.profile)||!stored){
        const phone=String(data.phone||'').trim();
        if(requiresContact&&!phone&&(!stored||data.clearPhone||(update&&data.phone!==undefined)))return fail(400,'글 작성을 위해 전화번호를 입력해 주세요.');
        if(phone&&!/^\+?[\d -]{7,22}$/.test(phone)||phone&&!/^\d{7,15}$/.test(phone.replace(/\D/g,'')))return fail(400,'전화번호를 확인해 주세요.');
        if(phone||data.clearPhone||(update&&data.phone!==undefined))changes.전화번호={phone_number:phone||null};
      }
      if(!login||p.실패.number||p.잠금.date)await patch(changes);
      result.write=true;result.setup=false;
      setCookie(res,user,{...result,profileKey:!!stored&&verify&&data.profile===true?profileKey:undefined});
      return res.status(200).json(result);
    }
    if(!get)setCookie(res,user,result);
    return res.status(200).json(result);
  }catch{return fail(503,'회원 정보를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.');}
};
