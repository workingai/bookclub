const test=require('node:test'),assert=require('node:assert/strict'),handler=require('../api/activity'),{token}=require('../lib/access');
test('member bell filters own, hidden and read activity across boards',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='example'.repeat(7);
 const rich=plain_text=>({rich_text:[{plain_text}]}),member={id:'m',properties:{상태:{select:{name:'활동 중'}}}};
 const post=(id,user='b')=>({id,created_time:new Date().toISOString(),properties:{미노출:{checkbox:false},제목:rich('title'),작성자:rich(user),'원본 글 ID':rich(id),'원본 댓글 ID':rich('c'),댓글:rich('hello'),삭제됨:{checkbox:false}}});
 t.mock.method(global,'fetch',async(url,opts)=>{
   if(opts.method==='PATCH'){
     assert.ok(url.endsWith('/pages/m'));
     member.properties['읽은 알림']=rich(JSON.parse(opts.body).properties['읽은 알림'].rich_text[0].text.content);
   }
   const imported=post('old');imported.properties.작성일={date:{start:'2020-01-01'}};
   const results=url.includes('8159-9820')?[member]:url.includes('819f-b9e8')?[post('t'),post('mine','a'),imported]:url.includes('81e4-b1db')?[post('d')]:[post('discover:d'),post('hidden')];
   return {ok:true,json:async()=>({results})};
 });
 const request=(user,body)=>handler({headers:{cookie:user?'readers_session='+token(user):''},method:body?'POST':'GET',body},{setHeader(){},status(n){this.code=n;return this},end(){return this.code},json(d){return d}});
 assert.equal(await request(null),401);
 const {events}=await request('a');assert.equal(events.length,3);
 assert.equal(events.find(e=>e.comment).post,'discover:d');
 const keys=[events[0].key];assert.equal(await request('a',{user:'b',keys}),400);
 assert.ok((await request('a',{user:'a',keys})).ok);
 assert.equal((await request('a')).events.length,2);
});
