const fs=require('node:fs')
const {pipeline}=require('node:stream/promises')
module.exports=function(sql,random){
 const dir=process.env.MEDIA_DIR||__dirname+'/uploads'
 fs.mkdirSync(dir,{recursive:true})
 sql('CREATE TABLE IF NOT EXISTS assets(key TEXT PRIMARY KEY, owner TEXT, mime TEXT, created INTEGER, item INTEGER, position INTEGER)').run()
 if(!sql('PRAGMA table_info(assets)').all().some(c=>c.name==='onceOnly')){
  sql('ALTER TABLE assets ADD COLUMN onceOnly INTEGER DEFAULT 0').run()
  sql('ALTER TABLE assets ADD COLUMN opened INTEGER DEFAULT 0').run()
 }
 function clean(){
  const stale=sql('SELECT key FROM assets WHERE (item IS NULL AND created<?) OR (item IS NOT NULL AND item NOT IN (SELECT id FROM items))').all(Date.now()-86400000)
  for(const {key} of stale){
   try{fs.rmSync(dir+'/'+key,{force:true});sql('DELETE FROM assets WHERE key=?').run(key)}catch{}
  }
 }
 clean()
 setInterval(clean,3600000).unref()
 function attach(rows){
  const get=sql('SELECT key,mime,onceOnly,opened FROM assets WHERE item=? ORDER BY position')
  return rows.map(row=>({...row,media:get.all(row.id)}))
 }
 async function handle(req,res,me,send,removeAccount,active){
  if(req.url==='/upload'){
   if(!me||req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host)return send({},403)
   const mime=req.headers['content-type'],size=Number(req.headers['content-length'])
   if(!['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'].includes(mime)||!size||size>(mime.startsWith('video')?250:25)*1e6)return send({error:'Файлын хэмжээ эсвэл төрөл буруу'},400)
   const key=random(),path=dir+'/'+key
   try{
    const stat=fs.statfsSync(dir)
    if(stat.bavail*stat.bsize<size+1e9)return send({error:'Диск дүүрсэн байна'},507)
    await pipeline(req,fs.createWriteStream(path,{flags:'wx'}))
    const header=Buffer.alloc(16),fd=fs.openSync(path,'r')
    try{fs.readSync(fd,header,0,16,0)}finally{fs.closeSync(fd)}
    const hex=header.toString('hex')
    const type={'image/jpeg':hex.startsWith('ffd8ff'),'image/png':hex.startsWith('89504e470d0a1a0a'),
     'image/gif':['GIF87a','GIF89a'].includes(header.toString('ascii',0,6)),
     'image/webp':hex.startsWith('52494646')&&hex.slice(16,24)==='57454250',
     'video/mp4':hex.slice(8,16)==='66747970','video/webm':hex.startsWith('1a45dfa3')}
    if(!type[mime]){fs.unlinkSync(path);return send({error:'Файлын хэмжээ эсвэл төрөл буруу'},400)}
    const result=await require('./screening.cjs').scan(path,mime)
    if(result!=='pass'||!active()){
     fs.rmSync(path,{force:true})
     if(result==='remove')return removeAccount()
     const reason=result==='reject'?'unsafe':result==='unsupported'?'unsupported':'unavailable'
     return send({screen:reason},422)
    }
    sql('INSERT INTO assets(key,owner,mime,created,item,position) VALUES(?,?,?,?,NULL,NULL)').run(key,me,mime,Date.now())
    return send({key})
   }catch{fs.rmSync(path,{force:true});return send({error:'Файл хадгалж чадсангүй'},500)}
  }
  const key=req.url.slice(7)
  const row=sql("SELECT mime,onceOnly,opened,target,author FROM assets JOIN items ON items.id=assets.item WHERE key=? AND author NOT IN (SELECT name FROM removed) AND (target='' OR author=? OR target=?)").get(key,me,me)
  if(!row)return send({},404)
  if(row.target && row.mime.startsWith('image/')){
   if(!me||req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||req.headers['x-itgel-view']!=='photo'||req.headers.range)return send({},404)
   if(row.onceOnly){
    if(row.target!==me||!sql('UPDATE assets SET opened=1 WHERE key=? AND opened=0').run(key).changes)return send({},410)
    const erase=()=>fs.rm(dir+'/'+key,{force:true},()=>{})
    res.once('close',erase)
   }
  }else if(!['GET','HEAD'].includes(req.method))return send({},404)
  const path=dir+'/'+key,size=fs.statSync(path).size
  let start=0,end=size-1
  const range=req.headers.range
  if(range){
   const m=/^bytes=(\d*)-(\d*)$/.exec(range)
   if(m){start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));if(m[1]&&m[2])end=Math.min(end,Number(m[2]))}
   if(!m||start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
   res.statusCode=206
   res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
  }
  res.setHeader('Content-Type',row.mime)
  res.setHeader('Accept-Ranges','bytes')
  res.setHeader('Content-Length',end-start+1)
  if(req.method==='HEAD')return res.end()
  await pipeline(fs.createReadStream(path,{start,end}),res).catch(()=>{})
 }
 return {handle,clean,attach}
}

