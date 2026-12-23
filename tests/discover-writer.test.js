const test=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/discover'),{token}=require('../lib/access');
test('Discovery writer keeps external images in order and enforces five attachments',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='test'.repeat(12);
 let stored;
 t.mock.method(global,'fetch',async(url,opt)=>{
   stored=JSON.parse(opt.body).properties;
   return {ok:true,json:async()=>({})};
 });
 const request=body=>handler({method:'POST',headers:{cookie:'readers_session='+token('member',Date.now(),{write:true})},body:{action:'save',title:'test',category:'일상',body:'',...body}},{setHeader(){},status(n){this.code=n;return this},json(v){return this.code||v}});
 const imageLink='https://example.org/first.jpg';
 const files=[1,2,3,4].map(n=>({external:'https://example.org/'+n+'.jpg'}));
 assert.equal((await request({files,imageLink})).ok,true);
 assert.equal(stored['이미지 링크'].url,imageLink);
 assert.deepEqual(stored['첨부파일'].files.map(f=>f.external.url),files.map(f=>f.external));
 assert.equal(await request({files:[...files,files[0]],imageLink}),400);
 assert.equal(await request({files:[{external:'file:///private'}]}),400);
});
