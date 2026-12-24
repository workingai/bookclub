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
