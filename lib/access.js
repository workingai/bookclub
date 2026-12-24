const crypto = require('node:crypto');
const COOKIE = 'readers_session';
const AGE = 60 * 60 * 24 * 30;
function sign(value, secret=process.env.BOOKCLUB_PUSH_SECRET) {
  if (!secret || secret.length < 32) throw new Error('Session service unavailable');
  return crypto.createHmac('sha256',secret).update('readers-access-v1:'+value).digest('base64url');
}
function token(user, now=Date.now(),rights={}) {
  const body=Buffer.from(JSON.stringify({user,loginVersion:2,profileKey:rights.profileKey,profileUntil:rights.profileKey?now+600000:0,writeUntil:rights.write?now+12*3600000:0,admin:!!rights.admin,exp:now+AGE*1000})).toString('base64url');
  return body+'.'+sign(body);
}
function session(req, now=Date.now()) {
  try {
    const cookie=String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));
    if(!cookie)return null;
    const [body,sig,...extra]=cookie.slice(COOKIE.length+1).split('.');
    if(extra.length||!body||!sig)return null;
    const expected=Buffer.from(sign(body)),actual=Buffer.from(sig);
    if(expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual))return null;
    const data=JSON.parse(Buffer.from(body,'base64url').toString());
    if(!data.writeUntil&&data.loginVersion!==2)return null;
    data.write=data.writeUntil>now;
    return typeof data.user==='string'&&data.user&&data.exp>now?data:null;
  } catch (_) { return null; }
}
function setCookie(res,user,rights) {
  res.setHeader('Set-Cookie',`${COOKIE}=${user?token(user,Date.now(),rights):''}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${user?AGE:0}`);
}
function noStore(res) {res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Vary','Cookie');res.setHeader('X-Content-Type-Options','nosniff');}
function sameOrigin(req) {
  if(req.headers['sec-fetch-site']==='cross-site')return false;
  const origin=req.headers.origin;
  if(!origin)return true;
  try{return new URL(origin).host===req.headers.host;}catch(_){return false;}
}
function publicTopics(rows){return rows.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>['Topic ID','ID','id','Writer','writer','Date','date','Book','book','Subject','CommentCount'].includes(key))));}
module.exports={token,session,setCookie,noStore,sameOrigin,publicTopics};
