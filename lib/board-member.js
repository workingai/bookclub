const {notion}=require('./topic-mirror');
const members='43f0a874-f524-8159-9820-000b04800797';
function enrolled(p){
  return (p.권한.select?.name==='관리자'||p['PIN 등록']?.checkbox!==false)&&
    !!p.인증값?.rich_text?.some(v=>v.plain_text);
}
// Board eligibility never grants admin or profile verification.
async function boardMember(auth){
  if(!auth?.user||auth.initial)return null;
  if(auth.write)return auth.user;
  try{
    const {results}=await notion('data_sources/'+members+'/query',{filter:{property:'닉네임',title:{equals:auth.user}},page_size:2});
    const p=results[0]?.properties;
    if(results.length===1&&p.상태.select?.name==='활동 중'&&
      ['관리자','일반회원'].includes(p.권한.select?.name)&&enrolled(p))return auth.user;
  }catch{}
  return null;
}
module.exports={boardMember,enrolled};
