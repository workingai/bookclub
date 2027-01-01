const {noStore,session,sameOrigin}=require('../lib/access');
const {notion,chunks}=require('../lib/topic-mirror');
const {parseFiles,upload}=require('../lib/attachments');
const source='43f0a874-f524-81f5-a24b-000b2d0a9db1';
const text=p=>(p.title||p.rich_text).map(x=>x.plain_text).join('');
const url=value=>{
  try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}
};
const time=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function read(page){
  const p=page.properties, file=p['주제 이미지'].files[0];
  return {id:page.id,version:page.last_edited_time,date:p['날짜'].date?.start.slice(0,10)||'',
    start:text(p['시작']).trim().padStart(5,'0'),end:text(p['종료']).trim().padStart(5,'0'),
    subject:text(p['주제']),place:text(p['장소']),map:url(p['지도'].url),notice:text(p['공지사항']),
    intro:text(p['주제 소개']),extra:text(p['추가 안내']),hidden:p['미노출'].checkbox,
    bookLink:url(p['도서 링크']?.url),imageLink:url(p['이미지 링크'].url),image:url(file?.file?.url||file?.external?.url),fileName:file?.name||''};
}
async function list(){
  let cursor;
  const rows=[];
  do{
    const data=await notion('data_sources/'+source+'/query',{start_cursor:cursor,sorts:[{property:'날짜',direction:'ascending'}]});
    rows.push(...data.results.map(read));cursor=data.has_more?data.next_cursor:null;
  }while(cursor);
  return rows.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
}
function upcoming(rows){
  const meeting=rows.find(m=>!m.hidden&&time(m.start)&&time(m.end)&&m.start<m.end&&
    Date.parse(m.date+'T'+m.end+':00+09:00')>Date.now());
  if(!meeting)return null;
  const {id,version,hidden,fileName,imageLink,...data}=meeting;
  const page={id,properties:{'주제 이미지':{files:data.image?[{file:{url:data.image}}]:[]}}};
  return {...data,image:require('../lib/pictures').picture(data.image||imageLink,'public',800,page,'주제 이미지')};
}
module.exports=async(req,res)=>{
  noStore(res);
  const fail=(n,error)=>res.status(n).json({error});
  const auth=session(req),admin=auth?.write&&auth.admin;
  if(!['GET','POST'].includes(req.method))return res.status(405).end();
  if((req.method==='POST'||req.query.admin)&&(!admin||!sameOrigin(req)))return fail(403,'관리자 로그인이 필요합니다.');
  try{
    if(req.method==='GET'){
      if(req.query.admin==='apk'){
        try{return await require('../lib/android-download')(auth,res);}
        catch{return fail(503,'테스트 앱을 내려받지 못했습니다. 잠시 후 다시 시도해 주세요.');}
      }
      if(req.query.admin==='members'){
        const {enrolled}=require('../lib/board-member');
        const rows=[];
        let cursor;
        do{
          const batch=await notion('data_sources/43f0a874-f524-8159-9820-000b04800797/query',{start_cursor:cursor});
          for(const {properties:p} of batch.results){
            const name=text(p.닉네임);
            if(name)rows.push({name,admin:p.권한?.select?.name==='관리자',password:enrolled(p),phone:!!p.전화번호?.phone_number});
          }
          cursor=batch.has_more?batch.next_cursor:null;
        }while(cursor);
        return res.json({rows:rows.sort((a,b)=>a.name.localeCompare(b.name,'ko'))});
      }
      const rows=await list();
      return res.json(req.query.admin?{rows}:{meeting:upcoming(rows)});
    }
    const d=req.body;
    if(!d||typeof d!=='object'||!['subject','place','intro','extra','notice','imageLink','map','date','start','end'].every(k=>typeof d[k]==='string'&&d[k].length<=10000))return fail(400,'입력값을 확인해 주세요.');
    if(!/^\d{4}-\d\d-\d\d$/.test(d.date)||!Number.isFinite(Date.parse(d.date))||new Date(d.date).toISOString().slice(0,10)!==d.date||
      !time(d.start)||!time(d.end)||d.start>=d.end)return fail(400,'날짜와 시작·종료 시간을 확인해 주세요.');
    if(!d.subject.trim()||!d.place.trim())return fail(400,'주제와 장소를 입력해 주세요.');
    if([d.imageLink,d.map].some(v=>v&&(!url(v)||v.length>2000)))return fail(400,'링크 주소를 확인해 주세요.');
    const rows=await list(), prev=rows.find(m=>m.id===d.id);
    if(d.id&&(!prev||prev.version!==d.version))return fail(409,'일정이 변경되었습니다. 관리 화면을 다시 열어 주세요.');
    if(rows.some(m=>m.id!==d.id&&m.date===d.date&&m.start===d.start&&!m.hidden&&!d.hidden))return fail(409,'같은 시각에 등록된 모임이 있습니다.');
    const rich=s=>({rich_text:chunks(s)});
    const properties={'주제':{title:chunks(d.subject.trim())},'날짜':{date:{start:d.date}},'시작':rich(d.start),'종료':rich(d.end),
      '장소':rich(d.place),'지도':{url:url(d.map)||null},'공지사항':rich(d.notice),'주제 소개':rich(d.intro),
      '추가 안내':rich(d.extra),'이미지 링크':{url:url(d.imageLink)||null},'미노출':{checkbox:d.hidden===true}};
    if(d.file){
      let file;
      try{[file]=parseFiles([d.file],auth.user);if(!file.type.startsWith('image/'))throw Error();}catch{return fail(400,'3MB 이하의 이미지가 필요합니다.');}
      properties['주제 이미지']={files:[await upload(file)]};
    }else if(d.remove)properties['주제 이미지']={files:[]};
    const result=prev?await notion('pages/'+prev.id,{properties},'PATCH'):
      await notion('pages',{parent:{type:'data_source_id',data_source_id:source},properties});
    const updated=read(result);
    const all=[...rows.filter(m=>m.id!==updated.id),updated].sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
    return res.json({success:true,meeting:upcoming(all)});
  }catch{return fail(502,'노션 응답을 확인하지 못했습니다. 일정 목록을 다시 확인해 주세요.');}
};
