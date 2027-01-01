const crypto=require('node:crypto');
const {notion}=require('./topic-mirror');
module.exports=async function downloadBeta(auth,res){
  if(!auth?.admin||!auth.write)return res.status(403).end();
  const {results}=await notion('data_sources/43f0a874-f524-8159-9820-000b04800797/query',{
    filter:{property:'닉네임',title:{equals:auth.user}},page_size:2
  });
  const p=results[0]?.properties;
  if(results.length!==1||p?.상태?.select?.name!=='활동 중'||p?.권한?.select?.name!=='관리자')return res.status(403).end();
  const {iv,tag,data,digest}=require('./android-build.json');
  const decode=v=>Buffer.from(v,'base64');
  const open=crypto.createDecipheriv('aes-256-gcm',decode(process.env.BOOKCLUB_APK_KEY.trim()),decode(iv));
  open.setAuthTag(decode(tag));
  const apk=Buffer.concat([open.update(decode(data)),open.final()]);
  if(crypto.createHash('sha256').update(apk).digest('hex')!==digest)throw Error('APK checksum mismatch');
  res.setHeader('Content-Type','application/vnd.android.package-archive');
  res.setHeader('Content-Length',String(apk.length));
  res.setHeader('Content-Disposition','attachment; filename="BookClub-1.0.0-beta.1.apk"');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  return res.status(200).end(apk);
};
