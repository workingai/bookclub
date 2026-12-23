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
  if(left<0)throw Error('GIF와 PDF는 압축되지 않습니다. 합계를 3MB 이하로 줄여주세요.');
  if(files.reduce((sum,f)=>sum+f.size,0)<=3000000)return result;
  photos.sort((a,b)=>files[a].size-files[b].size);
  for(const [n,i] of photos.entries()){
    const budget=Math.floor(left/(photos.length-n));
    if(files[i].size>budget){
      if(budget<20000)throw Error('사진을 넣을 공간이 부족합니다. GIF 또는 PDF 용량을 줄여주세요.');
      status('사진 압축 중… '+(n+1)+' / '+photos.length);
      result[i]=await shrink(files[i],budget);
    }
    left-=result[i].size;
  }
  return result;
}
window.fitClubPhotos=fitPhotos;
})();
