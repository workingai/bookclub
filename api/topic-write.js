const {authorized}=require('../lib/push');
const {notion,source,properties,mirror}=require('../lib/topic-mirror');
module.exports=async(req,res)=>{
 if(req.method!=='POST'||!authorized(req.headers.authorization,process.env.BOOKCLUB_PUSH_SECRET))return res.status(403).end();
 let step='query',page;
 const id='check-'+require('crypto').randomUUID();
 const row={'Topic ID':id,Subject:'연동 점검',ID:'시스템',Date:'2026-10-01',Book:'테스트',Review:'연동 확인',Topic:'테스트'};
 try{
 await mirror(id,null);
 step='insert';
 page=await notion('pages',{parent:{type:'data_source_id',data_source_id:source},properties:{...properties(row),'미노출':{checkbox:true}}});
 step='update';
 await notion('pages/'+page.id,{properties:properties({...row,Subject:'연동 점검 완료'})},'PATCH');
 step='trash';
 await notion('pages/'+page.id,{in_trash:true},'PATCH');
 return res.json({ok:true});
 }catch(e){return res.json({step,error:e.message,page:page?.id});}
};
