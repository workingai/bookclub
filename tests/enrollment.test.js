const test=require('node:test'),assert=require('node:assert/strict');
const {boardMember}=require('../lib/board-member');
const {token,session}=require('../lib/access');
test('board enrollment survives verification expiry without granting admin or profile rights',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='x'.repeat(40);
 const p={상태:{select:{name:'활동 중'}},권한:{select:{name:'일반회원'}},인증값:{rich_text:[]}};
 t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>({results:[{properties:p}]})}));
 const auth=session({headers:{cookie:'readers_session='+token('sample',Date.now()-13*3600000,{write:true})}});
 assert.equal(auth.write,false);
 assert.equal(await boardMember(null),null);
 assert.equal(await boardMember(auth),null);
 p.인증값.rich_text=[{plain_text:'registered'}];
 assert.equal(await boardMember(auth),'sample');assert.equal(auth.write,false);assert(!auth.profileKey);
 p['PIN 등록']={checkbox:false};assert.equal(await boardMember(auth),null);
 p.권한.select.name='관리자';assert.equal(await boardMember(auth),'sample');
 p.상태.select.name='휴면';assert.equal(await boardMember(auth),null);
});
test('login verifies enrolled passwords without opening profile or updating phone',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='x'.repeat(40);
 const handler=require('../api/session');
 const p={닉네임:{title:[{plain_text:'sample'}]},상태:{select:{name:'활동 중'}},권한:{select:{name:'일반회원'}},인증값:{rich_text:[]},실패:{number:0},잠금:{date:null}};
 t.mock.method(global,'fetch',async(url,opt)=>({ok:true,json:async()=>({results:[{id:'43f0a874f52481009558e7775139b3f7',properties:p}]})}));
 async function login(pin){
 const r={setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},status(n){this.code=n;return this},json(x){this.body=x}};
 await handler({method:'POST',body:{id:'sample',pin,profile:true,phone:'01012345678'},headers:{}},r);return r;
 }
 assert.equal((await login()).code,403);
 const crypto=require('node:crypto');
 const input=crypto.createHmac('sha256',process.env.BOOKCLUB_PUSH_SECRET).update('member-pin:43f0a874f52481009558e7775139b3f7:test12').digest();
 p.인증값.rich_text=[{plain_text:'salt.'+crypto.scryptSync(input,'salt',32,{N:131072,r:8,p:1,maxmem:192*1024*1024}).toString('hex')}];
 assert.equal((await login()).code,400);
 assert.equal((await login('0000')).code,403);assert.equal((await login('wrong')).code,403);
 const r=await login('test12');assert.equal(r.code,200);
 const auth=session({headers:{cookie:r.cookie}});assert(auth.write);assert(!auth.profileKey);
});
