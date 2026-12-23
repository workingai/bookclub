(() => {
async function shrink(file,budget){
  const bitmap=await createImageBitmap(file).catch(()=>{throw Error(file.name+' 이미지를 읽을 수 없습니다.');});
  const canvas=document.createElement('canvas');
  try{
    const context=canvas.getContext('2d');
    const format=file.type==='image/jpeg'?'image/jpeg':'image/webp';
    let scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
    for(let i=0;i<10;i++){
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,format,Math.max(.68,.88-i*.06)));
      if(!blob)break;
      if(blob.size<=budget){
        const ext=blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':'png';
        return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+ext,{type:blob.type});
      }
      scale*=Math.min(.86,Math.sqrt(budget/blob.size)*.96);
    }
    throw Error('사진 용량을 충분히 줄이지 못했습니다. 첨부 수를 줄여주세요.');
  }finally{bitmap.close();canvas.width=canvas.height=0;}
}
async function fitPhotos(files,status){
  const result=files.slice();
  let left=3000000;
  const photos=[];
  files.forEach((file,i)=>{
    if(/\.(jpe?g|png|webp)$/i.test(file.name))photos.push(i);
    else left-=file.size;
  });
  if(left<0)throw Error('GIF는 합계 3MB까지 첨부할 수 있습니다.');
  if(files.reduce((sum,f)=>sum+f.size,0)<=3000000)return result;
  photos.sort((a,b)=>files[a].size-files[b].size);
  for(const [n,i] of photos.entries()){
    const budget=Math.floor(left/(photos.length-n));
    if(files[i].size>budget){
      if(budget<20000)throw Error('사진을 넣을 공간이 부족합니다. GIF 용량을 줄여주세요.');
      status('사진 압축 중… '+(n+1)+' / '+photos.length);
      result[i]=await shrink(files[i],budget);
    }
    left-=result[i].size;
  }
  return result;
}
window.fitClubPhotos=fitPhotos;
})();
function encodeClubFile(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}
async function sendClubPDF(file,status){
  const size=file.size, name=file.name.slice(-119), id=crypto.randomUUID();
  const partSize=1250000, count=Math.ceil(size/partSize);
  const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  const post=async fields=>{
    const r=await fetch('/api/pdf-upload',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({size,name,id,...fields})});
    const value=await r.json();
    if(!r.ok)throw Error(value.error||'PDF 업로드에 실패했습니다.');
    return value;
  };
  status(name+' 전송 중…');
  if(count===1)return post({hash,data:await encodeClubFile(file)});
  let missing=Array.from({length:count},(_,i)=>i);
  for(let attempt=0;attempt<3;attempt++){
    for(let start=0;start<missing.length;start+=3){
      await Promise.all(missing.slice(start,start+3).map(async index=>{
        const data=await encodeClubFile(file.slice(index*partSize,(index+1)*partSize));
        await post({index,data});
      }));
      status(name+' 전송 중… '+Math.min(count,count-missing.length+start+3)+' / '+count);
    }
    status('PDF 저장 중…');
    const result=await post({hash});
    if(!result.missing)return result;
    missing=result.missing;
  }
  throw Error('PDF 전송이 완료되지 않았습니다. 다시 시도해 주세요.');
}
window.prepareClubFiles=async(files,status)=>{
  const pdf=f=>/\.pdf$/i.test(f.name);
  for(const file of files){
    if(pdf(file)&&file.size>20*1024*1024)throw Error('PDF는 파일당 20MB까지 가능합니다.');
    if(!/\.(pdf|jpe?g|png|webp|gif)$/i.test(file.name))throw Error('이미지 또는 PDF를 선택해 주세요.');
  }
  const images=await window.fitClubPhotos(files.filter(f=>!pdf(f)),status);
  const result=[];
  for(const file of files){
    if(pdf(file))result.push(await sendClubPDF(file,status));
    else{
      const image=images.shift();
      result.push({name:image.name,data:await encodeClubFile(image)});
    }
  }
  return result;
};
