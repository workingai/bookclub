const https=require('node:https'),dns=require('node:dns/promises'),ip=require('ipaddr.js');
async function download(url){
  const u=new URL(url);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hostname.includes(':'))throw Error('origin');
  const {address}=await dns.lookup(u.hostname,{family:4});
  if(ip.process(address).range()!=='unicast')throw Error('address');
  return new Promise((resolve,reject)=>{
    const r=https.get(u,{agent:false,family:4,lookup:(_,opts,cb)=>cb(null,address,4),signal:AbortSignal.timeout(16000)},res=>{
      if(res.statusCode!==200){res.destroy();return reject(Error('status'));}
      const parts=[];let size=0;
      res.on('error',reject);
      res.on('data',part=>{
        size+=part.length;
        if(size>20*1024*1024)res.destroy(Error('size'));
        else parts.push(part);
      });
      res.on('end',()=>resolve(Buffer.concat(parts)));
    });
    r.on('error',reject);
  });
}
module.exports=download;
