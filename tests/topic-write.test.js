const {test}=require('node:test');
const assert=require('node:assert/strict');
const {token}=require('../lib/access');
const handler=require('../api/topic-write');
const content=require('../api/content');
test('Notion topics: upload, private detail, retry, author edit, selective attachment removal and trash',async t=>{
  process.env.BOOKCLUB_PUSH_SECRET='x'.repeat(40);
  const pages=[],uploads=[];
  t.mock.method(global,'fetch',async(url,opt)=>{
    assert.ok(url.startsWith('https://api.notion.com/v1/'));
    const data=opt.body instanceof FormData?opt.body:JSON.parse(opt.body);
    let result;
    if(url.endsWith('/query'))result={results:pages};
    else if(url.endsWith('/file_uploads')){uploads.push(data);result={id:'upload'};}
    else if(url.endsWith('/send')){assert.ok(data.get('file'));result={status:'uploaded'};}
    else{
      if(url.endsWith('/pages'))pages.push({id:'page',last_edited_time:'time',properties:{'미노출':{checkbox:false}}});
      result=pages[0];
      if(data.in_trash)result.in_trash=true;
      for(const [key,v] of Object.entries(data.properties||{})){
        for(const p of v.title||v.rich_text||[])p.plain_text=p.text.content;
        if(v.files)v.files=v.files.map(f=>({name:f.name,type:'file',file:{url:'https://example.org/private'}}));
        result.properties[key]=v;
      }
    }
    return {ok:true,json:async()=>result};
  });
  const headers=id=>id?{cookie:'readers_session='+token(id,Date.now(),{write:true,admin:id==='정훈'})}:{};
  const res={setHeader(){},status(n){this.code=n;return this},json(x){return x},end(){return this.code}};
  const write=(body,id='member')=>handler({headers:headers(id),method:'POST',body:{...body,id}},res);
  const read=(topicId,id)=>content({method:'GET',headers:headers(id),query:{action:'getTopics',topicId}},res);
  const file={name:'first.pdf',data:Buffer.from('%PDF-sample').toString('base64')};
  const add={action:'addTopic',requestId:require('crypto').randomUUID(),subject:'title',book:'book',review:'x'.repeat(1999)+'📚',topic:'discussion',files:[file]};
  assert.equal((await write(add,null)).success,false);
  assert.equal((await write({...add,files:[{...file,name:'bad.exe'}]})).success,false);
  assert.equal((await write({...add,review:' ',topic:'  '})).success,false);
  const saved=await write({...add,topic:''});assert.ok(saved.success);
  const topicId=saved.topic['Topic ID'];
  await write(add);assert.equal(uploads.length,1);
  assert.equal((await read())[0].files,undefined);
  assert.equal(await read(topicId),401);
  const [detail]=await read(topicId,'member');
  assert.equal(detail.Topic,'');assert.equal(detail.Review,add.review);assert.equal(detail.files.length,1);
  const change={...add,topicId,action:'updateTopic',version:'time',files:[{...file,name:'second.pdf'}],remove:[]};
  assert.equal((await write(change,'other')).success,false);
  assert.equal((await write({...change,version:'old'})).success,false);
  assert.equal((await write({...change,review:'',topic:' '})).success,false);
  assert.ok((await write({...change,review:''})).success);
  const [onlyTopic]=await read(topicId,'member');
  assert.equal(onlyTopic.Review,'');assert.equal(onlyTopic.Topic,add.topic);
  assert.equal((await read(topicId,'member'))[0].files.length,2);
  assert.ok((await write({...change,files:[],remove:[0]})).success);
  assert.equal((await read(topicId,'member'))[0].files[0].name,'second.pdf');
  await write({action:'deleteTopic',topicId});assert.ok(pages[0].in_trash);
});
