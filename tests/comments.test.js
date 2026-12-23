const test=require('node:test'), assert=require('node:assert/strict');
const write=require('../api/comment-write'), db=require('../lib/comments');
const {API,token}=require('../lib/access');
test('comment authorization, parent, edits, deletion and delayed retry',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='test'.repeat(12);
 const posts=[];
 let page,offline=false;
 const row={'Topic ID':'t','Comment ID':'c',AuthorID:'author',Content:'text',CreatedAt:'2026-10-11 01:02:03'};
 t.mock.method(global,'fetch',async(url,options)=>{
   const body=options.body&&JSON.parse(options.body);
   let result;
   if(String(url)===API){posts.push(body);result={success:true,comment:row};}
   else if(String(url).startsWith(API+'?'))result=[row];
   else if(url.endsWith('query')){
     const results=body.filter.property==='원본 글 ID'?[{id:'parent',properties:{}}]:page&&!page.properties['삭제됨'].checkbox?[page]:[];
     result={results};
   }else{
     if(offline)return {ok:false,status:503};
     if(url.endsWith('/pages')){
       assert.equal(body.properties['게시글'].relation[0].id,'parent');
       page={id:'child',properties:{'삭제됨':{checkbox:false}}};
     }
     for(const [key,v] of Object.entries(body.properties)){
       for(const item of v.title||v.rich_text||[])item.plain_text=item.text.content;
       page.properties[key]=v;
     }
     result=page;
   }
   return {ok:true,json:async()=>result};
 });
 const request=(body,user='author')=>write({method:'POST',headers:{cookie:user?'readers_session='+token(user):''},body},{setHeader(){},status(){return this},json(x){return x}});
 const add={action:'addComment',topicId:'t',id:'impersonator',content:'text'};
 assert.equal((await request(add,'')).success,false);
 offline=true;
 const pending=(await request(add)).pending;
 offline=false;
 assert.equal(posts[0].id,'author');
 assert.equal((await request(pending,'other')).success,false);
 await request(pending);await request(pending);assert.equal(posts.length,1);
 assert.deepEqual(await db.list('t'),[row]);
 const edit={action:'updateComment',topicId:'t',commentId:'c',content:'changed'};
 assert.equal((await request(edit,'other')).success,false);
 assert.equal((await request({...edit,topicId:'wrong'})).success,false);
 await request(edit);assert.equal((await db.list('t'))[0].Content,'changed');
 assert.equal((await db.counts()).t,1);
 await request({...edit,action:'deleteComment'});assert.equal((await db.list('t')).length,0);
});
