const test=require('node:test'),assert=require('node:assert/strict'),sharp=require('sharp');
const handler=require('../api/discover'),{sharePath}=require('../lib/discovery-share');
test('Discovery share exposes only title and first thumbnail until hidden',async t=>{
 process.env.BOOKCLUB_PUSH_SECRET='test'.repeat(12);
 const id='a'.repeat(36),share=sharePath(id).slice(7);
 const p={미노출:{checkbox:false},제목:{title:[{plain_text:'A & "B"'}]},본문:{rich_text:[{plain_text:'private'}]},'이미지 링크':{url:null},첨부파일:{files:[{name:'a.pdf'},{name:'first.jpg',file:{url:'https://example.org/first'}},{name:'second.png',file:{url:'https://example.org/second'}}]}};
 const page={parent:{data_source_id:'43f0a874-f524-81e4-b1db-000b094354cd'},properties:p};
 t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>page}));
 const request=async share=>{
  const res={setHeader(){},status(n){this.code=n;return this},end(body){this.body=body}};
  await handler({method:'GET',query:{share},headers:{}},res);return res;
 };
 const html=(await request(share)).body;
 assert.match(html,/og:title" content="A &amp; &quot;B&quot;/);assert.match(html,/og:image/);
 assert(!html.includes('private')&&!html.includes('example.org'));
 assert(html.includes('/discover.html?id='+id));
 const download=require.resolve('../lib/download-image');require(download);
 let fetched;
 require.cache[download].exports=async url=>{fetched=url;return sharp({create:{width:80,height:80,channels:3,background:'red'}}).png().toBuffer()};
 const meta=await sharp((await request(share+'.jpg')).body).metadata();
 assert.equal(meta.width,800);assert.equal(meta.format,'jpeg');assert.equal(fetched,'https://example.org/first');
 assert.equal((await request(share.replace(/^a/,'b'))).code,404);
 p.첨부파일.files=[];assert(!(await request(share)).body.includes('og:image'));
 p.미노출.checkbox=true;assert.equal((await request(share)).code,404);assert.equal((await request(share+'.jpg')).code,404);
});
