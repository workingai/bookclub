const test=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/discover'),db=require('../lib/comments'),{token}=require('../lib/access');
test('Discovery comments require visible parent and verified author',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='test'.repeat(12);
 const id='a'.repeat(36);
 let hidden=false,page;
 t.mock.method(global,'fetch',async(url,opt)=>{
   const data=opt.body&&JSON.parse(opt.body);
   if(url.endsWith(id))return {ok:true,json:async()=>({id,parent:{data_source_id:'43f0a874-f524-81e4-b1db-000b094354cd'},properties:{미노출:{checkbox:hidden}}})};
   if(url.endsWith('query'))return {ok:true,json:async()=>({results:page&&!page.properties.삭제됨.checkbox?[page]:[]})};
   if(url.endsWith('/pages')){
     assert.equal(data.properties.게시글,undefined);
     page={id:'comment',properties:{삭제됨:{checkbox:false}}};
   }
   for(const [key,v] of Object.entries(data.properties)){
     for(const part of v.title||v.rich_text||[])part.plain_text=part.text.content;
     page.properties[key]=v;
   }
   return {ok:true,json:async()=>page};
 });
 const request=(body,user='member',write=true)=>handler({method:body?'POST':'GET',query:{id,comments:'1'},headers:{cookie:'readers_session='+token(user,Date.now(),{write})},body:{id,...body}},{setHeader(){},status(n){this.code=n;return this},json(v){return this.code||v}});
 const add={action:'addComment',content:'hello',AuthorID:'other'};
 assert.equal(await request(add,'member',false),401);
 const c=(await request(add)).comment;
 assert.equal(c.AuthorID,'member');assert.equal(c['Topic ID'],'discover:'+id);
 assert.equal((await db.counts())['discover:'+id],undefined);
 assert.equal((await db.counts(true))['discover:'+id],1);
 const edit={action:'updateComment',content:'updated',commentId:c['Comment ID']};
 assert.equal(await request(edit,'other'),403);
 await request(edit);assert.equal((await request())[0].Content,'updated');
 hidden=true;assert.equal(await request(),404);assert.equal(await request(add),404);hidden=false;
 const del={...edit,action:'deleteComment'};
 assert.equal(await request(del,'other'),403);await request(del);assert.deepEqual(await request(),[]);
});
