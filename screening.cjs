// All decoding and inference happen in a disposable local worker.
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads')
const pixels=224*224*3
function verdict(scores){
 const score=label=>scores.find(s=>s.className===label)?.probability
 const explicit=score('Porn')+score('Hentai')
 const suggestive=score('Sexy')
 if(!Number.isFinite(explicit+suggestive))throw Error('Incomplete classification')
 if(explicit>=0.995)return 'remove'
 if(explicit>=0.35||suggestive>=0.65)return 'reject'
 return 'pass'
}
async function inspect({path,mime}){
 const tf=require('@tensorflow/tfjs')
 const model=await require('nsfwjs').load('MobileNetV2')
 const sharp=require('sharp')
 async function classify(bytes){
 const tensor=tf.tensor3d(new Uint8Array(bytes),[224,224,3],'int32')
 try{return verdict(await model.classify(tensor,5))}finally{tensor.dispose()}
 }
 if(mime.startsWith('image/')){
 const source=sharp(path,{limitInputPixels:40000000,failOn:'warning'})
 const info=await source.metadata()
 if((info.pages||1)===1){
 const rgb=await source.rotate().resize(224,224,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer()
 return classify(rgb)
 }
 if(info.format!=='gif')return 'unsupported'
 }
 const {spawn}=require('node:child_process')
 const decoder=spawn(require('@ffmpeg-installer/ffmpeg').path,[
 '-nostdin','-v','error','-xerror','-protocol_whitelist','file,pipe','-f',mime==='image/gif'?'gif':mime==='video/mp4'?'mov':'matroska','-threads','2','-i',path,
 '-an','-sn','-dn','-vf','fps=1:start_time=0:round=up,scale=224:224','-frames:v','181','-pix_fmt','rgb24','-f','rawvideo','pipe:1'
 ],{windowsHide:true,stdio:['ignore','pipe','ignore']})
 const done=new Promise(resolve=>{decoder.on('error',()=>resolve(false));decoder.on('close',code=>resolve(code===0))})
 let pending=Buffer.alloc(0),frames=0
 try{
 for await(const chunk of decoder.stdout){
 pending=Buffer.concat([pending,chunk])
 while(pending.length>=pixels){
 if(++frames>180)return 'unsupported'
 const outcome=await classify(pending.subarray(0,pixels))
 if(outcome!=='pass')return outcome
 pending=pending.subarray(pixels)
 }
 }
 if(!await done||!frames||pending.length)throw Error('Decode failed')
 return 'pass'
 }finally{decoder.kill()}
}
if(!isMainThread)inspect(workerData).then(v=>parentPort.postMessage(v)).catch(()=>parentPort.postMessage('error'))
let running=0
async function scan(path,mime){
 if(running>=2)return 'busy'
 running++
 try{return await new Promise(resolve=>{
 const worker=new Worker(__filename,{workerData:{path,mime},stdout:true,stderr:true})
 worker.stdout.resume();worker.stderr.resume()
 const finish=v=>{clearTimeout(timer);worker.terminate();resolve(v)}
 const timer=setTimeout(()=>finish('error'),240000)
 worker.once('message',finish)
 worker.once('error',()=>finish('error'))
 worker.once('exit',()=>{clearTimeout(timer);resolve('error')})
 })}finally{running--}
}
module.exports={scan,verdict}
