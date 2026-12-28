(()=>{
const $=id=>document.getElementById(id),access=window.readersAccess,status=$('status');
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
const form=document.getElementById('meeting-form');
    const record=form.elements.record, save=form.querySelector('button'), feedback=form.querySelector('[role=status]');
    const fieldset=form.querySelector('fieldset');
    const keys=['date','start','end','place','map','notice','subject','intro','extra','imageLink'];
    let meetings=[],busy=false;
    const selected=()=>meetings.find(m=>m.id===record.value);
    function fillMeeting(){
      const m=selected();
      for(const k of keys)form.elements.namedItem(k).value=m?.[k]||({start:'15:00',end:'18:00'}[k]||'');
      form.elements.namedItem('hidden').checked=!!m?.hidden;
      form.elements.photo.value='';
      form.elements.namedItem('remove').checked=false;
      document.getElementById('existing-photo').style.display=m?.fileName?'block':'none';
      save.textContent=m?'수정 저장':'새 모임 등록';
      feedback.textContent='';
    }
    form.onsubmit=async event=>{
      event.preventDefault();
      if(busy||!window.readersAccess.admin)return;
      const data=Object.fromEntries(keys.map(k=>[k,form.elements.namedItem(k).value.trim()]));
      if(data.start>=data.end){feedback.textContent='종료 시간을 시작 시간보다 늦게 설정해 주세요.';return;}
      Object.assign(data,{id:record.value,version:selected()?.version,hidden:form.elements.namedItem('hidden').checked,remove:form.elements.namedItem('remove').checked});
      const file=form.elements.photo.files[0];
      busy=fieldset.disabled=record.disabled=save.disabled=true;
      feedback.textContent='저장 중…';
      try{
        if(file){
          if(!/\.(png|jpe?g|gif|webp)$/i.test(file.name))throw Error('이미지를 선택해 주세요.');
          [data.file]=await window.prepareClubFiles([file],msg=>feedback.textContent=msg);
        }
        const response=await fetch('/api/meetings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
        const result=await response.json();
        if(!response.ok||!result.success)throw Error(result.error||'저장 실패');
        
        busy=false;
        await load('meetings','모임 공지를 저장했습니다.');
        window.scrollTo(0,0);
      }catch(e){feedback.textContent=e.message;}
      finally{busy=fieldset.disabled=record.disabled=save.disabled=false;}
    };
function showList(){
  $('listing').hidden=false;$('editor').hidden=true;
}
function edit(m){
  record.value=m?.id||'';
  fillMeeting();
  $('listing').hidden=true;$('editor').hidden=false;
  $('heading').textContent=m?'모임 공지 수정':'새 모임 공지';
  status.textContent='';
  window.scrollTo(0,0);
}
$('new').onclick=()=>edit();
$('cancel').onclick=()=>{if(!busy)showList()};
function members(rows){
  const counts=[rows.length,rows.filter(m=>m.password).length,rows.filter(m=>m.phone).length];
  document.querySelectorAll('.tiles strong').forEach((el,i)=>el.textContent=counts[i]+'명');
  const body=document.querySelector('tbody');body.replaceChildren();
  for(const m of rows){
    const row=body.insertRow();
    const name=row.insertCell();name.textContent=m.name;
    if(m.admin)name.append(node('small','관리자'));
    for(const [done,label] of [[m.password,'초기 비밀번호'],[m.phone,'미등록']]){
      const cell=row.insertCell();cell.textContent=done?'등록 완료':label;
      if(!done)cell.className='pending';
    }
  }
}
function notices(rows){
  meetings=rows.slice().reverse();
  record.replaceChildren(new Option('',''));
  $('total').textContent='모임 공지 '+rows.length+'건';
  const list=$('records');list.replaceChildren();
  for(const m of meetings){
    record.add(new Option(m.subject,m.id));
    const item=document.createElement('article'),line=document.createElement('div'),body=document.createElement('div');
    line.className='row';
    body.append(node('small',[m.date,m.start+'–'+m.end,m.hidden?'미노출':''].filter(Boolean).join(' · ')),node('strong',m.subject),node('span',m.place));
    const button=node('button','수정');button.onclick=()=>edit(m);
    line.append(body,button);item.append(line);
    if(m.notice)item.append(node('p',m.notice));
    list.append(item);
  }
}
let version=0;
async function load(tab,message=''){
  if(busy)return;
  const ticket=++version;
  for(const id of ['members','meetings']){
    $(id).hidden=true;$(id+'-tab').setAttribute('aria-pressed',String(tab===id));
  }
  status.textContent='불러오는 중…';
  try{
    const r=await fetch('/api/meetings?admin='+(tab==='members'?'members':'1'),{cache:'no-store'});
    const data=await r.json();
    if(ticket!==version)return;
    if(!r.ok)throw Error(data.error||'조회하지 못했습니다.');
    if(tab==='members')members(data.rows);else{notices(data.rows);showList()}
    $(tab).hidden=false;status.textContent=message;
  }catch(e){if(ticket===version)status.textContent=message+' '+e.message;}
}
for(const id of ['members','meetings'])$(id+'-tab').onclick=()=>load(id);
window.addEventListener('readers-logout',()=>{document.body.replaceChildren();location.replace('/')});
window.addEventListener('readers-login',()=>{if(!$('dashboard').hidden)location.reload()});
access.ready.then(async()=>{
  if(!access.admin){location.replace('/mypage.html');return}
  if(!await access.verify(false,true)){location.replace('/mypage.html');return}
  $('dashboard').hidden=false;load('members');
});
})();