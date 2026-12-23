const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const crypto=require('node:crypto');
process.env.BOOKCLUB_PUSH_SECRET='test-only-secret-'.repeat(4);
const {token,session,publicTopics}=require('../lib/access');
const content=require('../api/content'),files=require('../api/member-content'),auth=require('../api/session');
const req=(more={})=>({method:'GET',headers:{},query:{},...more});
const response=()=>({headers:{},code:200,setHeader(k,v){this.headers[k]=v;},status(c){this.code=c;return this;},json(data){this.data=data;return this;},end(){return this;}});
test('signed session rejects forged and expired cookies',()=>{
 const value=token('정훈');assert.equal(session(req({headers:{cookie:'readers_session='+value}})).user,'정훈');
 assert.equal(session(req({headers:{cookie:'readers_session='+value+'x'}})),null);
 assert.equal(session(req({headers:{cookie:'readers_session='+token('정훈',0)}})),null);
 assert.equal(session(req()),null);
});
test('public lists contain no review, topic, URL or unknown fields',()=>{assert.deepEqual(publicTopics([{'Topic ID':'t',Subject:'title',Review:'private',Topic:'private',URL:'private',Secret:'private'}]),[{'Topic ID':'t',Subject:'title'}]);});
test('anonymous comment bodies are denied',async()=>{let r=response();await content(req({query:{action:'getComments',topicId:'t'}}),r);assert.equal(r.code,401);});
test('webzine, image and PDF direct paths redirect without a session; traversal is denied',async()=>{
 for(const file of ['latest/','2026-10/','2026-11/index.html','bookclub-2026-10.pdf','2026-10/article-1.webp','2026-11/article-1.svg']){const r=response();await files(req({query:{path:file}}),r);assert.equal(r.code,303,file);assert.match(r.headers.Location,/^\/\?login=1/);assert.match(r.headers['Cache-Control'],/no-store/);}
 const r=response();await files(req({query:{path:'../lib/access.js'}}),r);assert.equal(r.code,404);
});
test('cross-site login is rejected and logout expires the cookie',async()=>{
 let r=response();await auth(req({method:'POST',headers:{host:'bookclub.workingai.kr',origin:'https://evil.example'},body:{id:'정훈'}}),r);assert.equal(r.code,403);
 r=response();await auth(req({method:'DELETE'}),r);assert.match(r.headers['Set-Cookie'],/Max-Age=0/);
});
test('Apps Script strips anonymous data, allows signed member reads and rejects expired proofs',()=>{
 const rows=[{'Topic ID':'t',Subject:'title',Review:'private',Topic:'private',Content:'comment'}];
 const ctx={Date,PropertiesService:{getScriptProperties:()=>({getProperty:()=>process.env.BOOKCLUB_PUSH_SECRET})},Utilities:{Charset:{UTF_8:'utf8'},computeHmacSha256Signature:(v,s,charset)=>crypto.createHmac('sha256',s).update(v,charset||'ascii').digest(),base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url')},checkMemberExists:u=>u==='정훈',jsonOutput:x=>({getContent:()=>JSON.stringify(x)}),doGetWithoutMemberAccess:()=>({getContent:()=>JSON.stringify(rows)})};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('apps-script-access.gs','utf8'),ctx);
 const read=p=>JSON.parse(ctx.doGet({parameter:p}).getContent());
 assert.equal(read({action:'getTopics'})[0].Review,undefined);assert.deepEqual(read({action:'getComments'}),[{}]);
 const accessTime=String(Date.now()),accessUser='정훈',accessProof=crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET).update('readers-read-v1:'+accessTime+':'+accessUser).digest('base64url');
 assert.equal(read({action:'getTopics',accessTime,accessUser,accessProof})[0].Review,'private');
 assert.equal(read({action:'getTopics',accessTime:'0',accessUser,accessProof})[0].Review,undefined);
});

test('latest journal follows publication changes without caching',async t=>{
 const journal=require('../lib/journal');
 const issues=[{month:'2026-11'},{month:'2026-10'}];
 t.mock.method(journal,'published',async()=>issues);
 for(const month of ['2026-11','2026-10',null]){
  const r=response();
  await files(req({query:{path:'latest/'},headers:{cookie:'readers_session='+token('tester')}}),r);
  assert.equal(r.code,month?302:404);
  if(month)assert.equal(r.headers.Location,'/topics/'+month+'/');
  assert.match(r.headers['Cache-Control'],/no-store/);
  issues.shift();
 }
});
