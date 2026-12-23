const test=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/topic-write');
const {token,API}=require('../lib/access');
test('topic writes mirror by source ID, preserve manual fields and retry only Notion',async t=>{
  process.env.BOOKCLUB_PUSH_SECRET='x'.repeat(40);
  const row={ID:'member','Topic ID':'abc',Subject:'title',Book:'memo',Review:'x'.repeat(1999)+'📖',Topic:'question',Date:'20261010'};
  const calls=[];
  let exists=false,offline=false;
  t.mock.method(global,'fetch',async(url,options)=>{
    const body=options.body&&JSON.parse(options.body);
    calls.push({url:String(url),body});
    let result={};
    if(String(url)===API)result={success:true,topic:row};
    else if(String(url).startsWith(API+'?'))result=[row];
    else if(offline)return {ok:false,status:503};
    else if(String(url).endsWith('/query')){
      assert.equal(body.filter.rich_text.equals,'abc');
      result={results:exists?[{id:'page'}]:[]};
    }
    return {ok:true,json:async()=>result};
  });
  const write=body=>handler({method:'POST',headers:{cookie:'readers_session='+token('member')},body},
    {setHeader(){},status(){return this},json(v){return v},end(){return null}});
  const item={id:'member',author:'member',topicId:'abc',action:'updateTopic'};
  assert.equal((await write({...item,author:'another'})).success,false);
  assert.equal(calls.length,0);
  await write({id:'member',action:'addTopic'});
  const props=calls.at(-1).body.properties;
  assert.equal(props['리뷰'].rich_text.map(x=>x.text.content).join(''),row.Review);
  assert.equal(props['작성일'].date.start,'2026-10-10');
  assert.equal(props['도서·주제 메모'].rich_text[0].text.content,'memo');
  exists=true;
  await write(item);
  assert.match(calls.at(-1).url,/pages\/page$/);
  for(const key of ['이미지','미노출','도서'])assert.equal(key in calls.at(-1).body.properties,false);
  offline=true;
  const result=await write({...item,action:'deleteTopic'});
  assert.ok(result.success&&result.pending);
  offline=false;
  calls.length=0;
  await write({...result.pending,topicId:'different'});
  assert.equal(calls.length,0);
  await write(result.pending);
  assert.equal(calls.length,2);
  assert.deepEqual(calls.at(-1).body,{in_trash:true});
});
