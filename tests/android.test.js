const test=require('node:test'),assert=require('node:assert/strict');
const {token}=require('../lib/access'),meetings=require('../api/meetings');
test('APK responds only to a current verified administrator and never caches the response',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='x'.repeat(40);
 const p={상태:{select:{name:'활동 중'}},권한:{select:{name:'일반회원'}}};
 t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>({results:[{properties:p}]})}));
 const call=async(rights,site='same-origin')=>{
 const res={headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(x){this.body=x},end(x){this.body=x}};
 await meetings({method:'GET',headers:{'sec-fetch-site':site,cookie:rights?'readers_session='+token('test',Date.now(),rights):''},query:{admin:'apk'}},res);
 assert.match(res.headers['Cache-Control'],/no-store/);return res;
 };
 const admin={admin:true,write:true};
 for(const rights of [null,{write:true},{admin:true},admin])assert.equal((await call(rights)).code,403);
 p.권한.select.name='관리자';
 assert.equal((await call(admin,'cross-site')).code,403);
 delete process.env.BOOKCLUB_APK_KEY;
 assert.equal((await call(admin)).code,503);
 const fixture=process.env.BOOKCLUB_TEST_BUILD;
 if(fixture){
 const fs=require('fs');
 process.env.BOOKCLUB_APK_KEY=fs.readFileSync(fixture+'/download.key','utf8');
 const result=await call(admin);assert.equal(result.code,200);
 assert.match(result.headers['Content-Disposition'],/attachment/);
 assert(result.body.equals(fs.readFileSync(fixture+'/BookClub.apk')));
 }
});
