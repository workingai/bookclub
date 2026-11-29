const crypto = require('node:crypto');
const API = 'https://script.google.com/macros/s/AKfycbxAOsg5g3sr2w4HrbpSMXc51hbC96h0cYnzoZoEq3v4-4lOjrWi2DnMuMY_CSG82XfNJA/exec';
const COOKIE = 'readers_session';
const AGE = 60 * 60 * 24 * 30;
function sign(value, secret=process.env.BOOKCLUB_PUSH_SECRET) {
  if (!secret || secret.length < 32) throw new Error('Session service unavailable');
  return crypto.createHmac('sha256',secret).update('readers-access-v1:'+value).digest('base64url');
}
function token(user, now=Date.now()) {
  const body=Buffer.from(JSON.stringify({user,exp:now+AGE*1000})).toString('base64url');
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
    return typeof data.user==='string'&&data.user&&data.exp>now?data:null;
  } catch (_) { return null; }
}
function setCookie(res,user) {
  res.setHeader('Set-Cookie',`${COOKIE}=${user?token(user):''}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${user?AGE:0}`);
}
function noStore(res) {res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Vary','Cookie');res.setHeader('X-Content-Type-Options','nosniff');}
function sameOrigin(req) {
  if(req.headers['sec-fetch-site']==='cross-site')return false;
  const origin=req.headers.origin;
  if(!origin)return true;
  try{return new URL(origin).host===req.headers.host;}catch(_){return false;}
}
async function upstream(params, user) {
  const url=new URL(API);
  for(const [key,value] of Object.entries(params))if(value!=null)url.searchParams.set(key,String(value));
  if(user){
    const stamp=String(Date.now());
    const proof=crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET).update('readers-read-v1:'+stamp+':'+user).digest('base64url');
    url.searchParams.set('accessUser',user);url.searchParams.set('accessTime',stamp);url.searchParams.set('accessProof',proof);
  }
  const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Upstream unavailable');
  return response.json();
}
function publicTopics(rows){return rows.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>['Topic ID','ID','id','Writer','writer','Date','date','Book','book','Subject','CommentCount'].includes(key))));}
module.exports={API,token,session,setCookie,noStore,sameOrigin,upstream,publicTopics};
