const test=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/meetings'),{token}=require('../lib/access');
test('meetings: Seoul end time, hidden, admin permissions, conflicts and uploads',async t=>{
  process.env.BOOKCLUB_PUSH_SECRET='x'.repeat(40);
  const rich=plain_text=>({rich_text:[{plain_text}]});
  const page=(id,date,hidden=false)=>({id,last_edited_time:'v1',properties:{
    '날짜':{date:{start:date}},'시작':rich('15:00'),'종료':rich('18:00'),'장소':rich('room'),'주제':rich('book'),
    '주제 이미지':{files:[]},'공지사항':rich(''),'이미지 링크':{url:null},'지도':{url:null},
    '주제 소개':rich('intro'),'추가 안내':rich(''),'미노출':{checkbox:hidden}
  }});
  const results=[page('a','2027-01-16'),page('b','2027-01-17',true),page('c','2027-01-18')];
  const calls=[];
  t.mock.method(global,'fetch',async(url,options)=>{
    calls.push(url);
    return {ok:true,json:async()=>url.endsWith('query')?{results}:url.endsWith('file_uploads')?{id:'file'}:url.endsWith('send')?{status:'uploaded'}:results[0]};
  });
  const res={setHeader(){},status(code){this.code=code;return this},json(x){return x},end(){}};
  const req=(user,body,admin)=>handler({method:body?'POST':'GET',body,headers:user?{cookie:'readers_session='+token(user,Date.now(),{write:true,admin:user==='정훈'})}:{},query:{admin}},res);
  const time=t.mock.method(Date,'now',()=>Date.parse('2027-01-16T08:59:59Z'));
  assert.equal((await req()).meeting.date,'2027-01-16');
  time.mock.mockImplementation(()=>Date.parse('2027-01-16T09:00:00Z'));
  const meeting=(await req()).meeting;
  assert.equal(meeting.date,'2027-01-18');assert.ok(!meeting.id);
  await req('other',{},true);assert.equal(res.code,403);
  await req(undefined,null,true);assert.equal(res.code,403);
  const {rows}=await req('정훈',null,true);assert.equal(rows.length,3);
  await req('정훈',{...rows[0],version:'old'});assert.equal(res.code,409);
  await req('정훈',{...rows[0],end:'12:00'});assert.equal(res.code,400);
  const file={name:'a.jpg',data:Buffer.from([255,216,255,0]).toString('base64')};
  assert.ok((await req('정훈',{...rows[0],file})).success);assert.ok(calls.at(-1).endsWith('pages/a'));
  assert.ok((await req('정훈',{...rows[0],id:'',date:'2027-01-20'})).success);assert.ok(calls.at(-1).endsWith('pages'));
});
test('admin member summary never includes credentials or phone numbers',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='x'.repeat(40);
 const p={닉네임:{title:[{plain_text:'test'}]},상태:{select:{name:'활동 중'}},권한:{select:{name:'일반회원'}},인증값:{rich_text:[{plain_text:'private'}]},전화번호:{phone_number:'01012345678'}};
 t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>({results:[{properties:p}]})}));
 const get=rights=>handler({method:'GET',query:{admin:'members'},headers:{cookie:'readers_session='+token('test',Date.now(),rights)}},{setHeader(){},status(n){this.code=n;return this},json(x){return this.code||x}});
 assert.equal(await get({write:true}),403);
 assert.equal(await get({admin:true}),403);
 assert.deepEqual(await get({write:true,admin:true}),{rows:[{name:'test',admin:false,password:true,phone:true}]});
});
