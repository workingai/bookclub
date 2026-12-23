const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('crypto');
const auth=require('../api/session'),write=require('../api/comment-write');
test('read before enrollment, verify for writes and update optional phone',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='test'.repeat(12);
 const code=crypto.randomBytes(8).toString('hex'),pin='123789';
 const p={닉네임:{title:[{plain_text:'sample'}]},상태:{select:{name:'활동 중'}},권한:{select:{name:'일반회원'}},인증값:{rich_text:[]},등록키:{rich_text:[{plain_text:crypto.createHash('sha256').update(code).digest('hex')}]},잠금:{},실패:{}};
 t.mock.method(global,'fetch',async(url,opt)=>{
   if(opt.method==='PATCH'){
     const patch=JSON.parse(opt.body).properties;
     for(const prop of Object.values(patch))for(const x of prop.rich_text||[])x.plain_text=x.text.content;
     Object.assign(p,patch);
   }
   return {ok:true,json:async()=>({results:[{id:'sample',properties:p}]})};
 });
 let cookie='';
 const send=(body,handler=auth)=>handler({method:'POST',headers:{cookie},body:{id:'sample',...body}},{setHeader(k,v){if(k==='Set-Cookie')cookie=v.split(';')[0]},status(n){this.code=n;return this},json(x){return {...x,status:this.code}}});
 assert.equal((await send({write:true})).write,false);
 assert.equal((await send({},write)).status,403);
 const setup={action:'verify',code,pin,confirm:pin};
 p.권한.select.name='관리자';
 assert.equal((await send({...setup,admin:false,code:undefined})).status,403);
 assert.equal((await send({...setup,code:'invalid'})).status,403);
 assert.equal((await send(setup)).write,true);
 p['PIN 등록'].checkbox=false;
 assert.equal((await send({})).setup,false);
 p.권한.select.name='일반회원';
 assert.equal((await send({})).setup,true);
 p.인증값.rich_text=[];
 delete setup.code;
 assert.equal((await send({...setup,confirm:'000000'})).status,400);
 assert.equal((await send(setup)).write,true);
 assert.equal(p.등록키.rich_text.length,0);
 assert.equal(p.전화번호,undefined);
 assert.equal((await send({})).setup,false);
 assert.equal((await send({...setup,pin:'000000',confirm:'000000'})).status,403);
 assert.equal((await send({action:'verify',pin,profile:true,phone:'010-0000-0000'})).write,true);
 assert.equal(p.전화번호.phone_number,'010-0000-0000');
 p.상태.select.name='휴면';
 assert.equal((await send({})).status,401);
});
