const test=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/proofread'),{token}=require('../lib/access');
test('proofreading requires membership and limits transmitted fields and changes',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='t'.repeat(40);
 process.env.GEMINI_API_KEY='test-only';
 const body={subject:'제목',review:'이책을 읽엇다.',topic:'1. 왜?',files:['private'],id:'private'};
 let sent,output={subject:body.subject,review:'이 책을 읽었다.',topic:body.topic};
 t.mock.method(global,'fetch',async(url,opt)=>{
   sent=JSON.parse(JSON.parse(opt.body).contents[0].parts[0].text);
   return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(output)}]}}]})}
 });
 const call=async rights=>{
   const res={setHeader(){},status(n){this.code=n;return this},json(data){return this.code||data}};
   return handler({method:'POST',headers:{cookie:rights?'readers_session='+token('sample',Date.now(),rights):''},body},res)
 };
 assert.equal(await call(),403);
 assert.equal(await call({initial:'setup'}),403);
 assert.deepEqual(await call({write:true}),output);
 assert.deepEqual(Object.keys(sent),['subject','review','topic']);
 output.topic='2. 왜?';assert.equal(await call({write:true}),422);
 output.topic=body.topic;output.review='완전히 새로운 내용.';assert.equal(await call({write:true}),422);
});
