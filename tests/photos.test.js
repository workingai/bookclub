const test=require('node:test'),assert=require('node:assert/strict');
const {picture,decode}=require('../lib/pictures');
const handler=require('../api/photo');
const sharp=require('sharp');
const {parseFiles,pdfProof}=require('../lib/attachments');
process.env.BOOKCLUB_PUSH_SECRET='test'.repeat(12);
test('member photos keep stable signed keys and reject guests and tampering',async()=>{
 const page={id:'example',properties:{files:{files:[{file:{}}]}}};
 const link=s=>picture('https://example.org/photo.png?'+s,'member',800,page,'files');
 assert.equal(link('a'),link('b'));
 const t=link('a').split('?t=')[1];
 assert.ok(!decode(t+'x'));
 const status=await handler({method:'GET',headers:{},query:{t}},{setHeader(){},status(n){return {end:()=>n}}});
 assert.equal(status,401);
});
test('WebP stays within display width and never enlarges',async()=>{
 const png=await sharp({create:{width:1000,height:700,channels:3,background:'white'}}).png().toBuffer();
 for(const width of [800,1600]){
 const meta=await sharp(await handler.optimize(png,width)).metadata();
 assert.equal(meta.format,'webp');assert.equal(meta.width,Math.min(1000,width));
 }
});
test('photo upload receipt is bound to its owner',()=>{
 const f={name:'test.webp',expires:Date.now()+60000,uploadId:'example'};
 f.proof=pdfProof('user',f);
 assert.equal(parseFiles([f],'user')[0].type,'image/webp');
 assert.throws(()=>parseFiles([f],'other'));
});
