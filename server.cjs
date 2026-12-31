const config=require('./config.cjs')
const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {port,host}=config
const db=new DatabaseSync(config.dbPath)
db.exec(`CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt TEXT,hash TEXT);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,author TEXT,target TEXT,body TEXT,file TEXT,time INTEGER,parent INTEGER);
CREATE TABLE IF NOT EXISTS marks(name TEXT,id INTEGER,kind TEXT,PRIMARY KEY(name,id,kind));`)
const sql=q=>db.prepare(q), sessions=new Map()
const random=()=>crypto.randomBytes(32).toString('hex')
const {moderation,matches}=require('./moderation.cjs')
const policy=moderation(db)
const exists=n=>sql('SELECT name FROM users WHERE name=? AND name NOT IN (SELECT name FROM removed)').get(n)
const hash=(p,s)=>crypto.scryptSync(p,s,64).toString('hex')
const attempts=new Map()
function limited(key,max){
 const now=Date.now()
 let record=attempts.get(key)
 if(!record||record.end<now){record={count:0,end:now+60000};attempts.set(key,record)}
 return ++record.count>max
}
setInterval(()=>{
 for(const [k,r] of attempts)if(r.end<Date.now())attempts.delete(k)
 for(const [k,r] of sessions)if(r.until<Date.now())sessions.delete(k)
},60000).unref()
const identity=require('./identity.cjs')(db)
const social=require('./social.cjs')(db,sql,exists)
db.exec(`CREATE TABLE IF NOT EXISTS receipts(reader TEXT,peer TEXT,upto INTEGER,PRIMARY KEY(reader,peer));
 CREATE INDEX IF NOT EXISTS message_pair ON items(target,author,id);`)
function inbox(me){
 const threads=sql(`WITH mine AS (
 SELECT id,time,author,target,CASE WHEN author=? THEN target ELSE author END AS peer
 FROM items WHERE target<>'' AND (author=? OR target=?))
 SELECT mine.peer AS peer,max(time) AS latest,sum(CASE WHEN target=? AND id>coalesce(upto,0) THEN 1 ELSE 0 END) AS unread
 FROM mine LEFT JOIN receipts ON reader=? AND receipts.peer=mine.peer WHERE mine.peer NOT IN (SELECT name FROM removed)
 GROUP BY mine.peer ORDER BY latest DESC`).all(me,me,me,me,me)
 return {threads,requests:sql('SELECT count(*) AS n FROM links WHERE recipient=? AND accepted=0').get(me).n}
}
if(!sql('PRAGMA table_info(items)').all().some(c=>c.name==='edited'))db.exec('ALTER TABLE items ADD COLUMN edited INTEGER DEFAULT 0')
const profile=require('./profiles.cjs')(db,exists)
const forum=require('./discussions.cjs')(db)
const media=require('./media.cjs')(sql,random)
http.createServer(async(req,res)=>{
 res.setHeader('Referrer-Policy','strict-origin-when-cross-origin')
 res.setHeader('Cross-Origin-Opener-Policy','same-origin-allow-popups')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; img-src 'self' data: blob:; media-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
 function send(x,status=200){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(x))}
 const fail=m=>send({error:m},400)
 try{
 if(req.url==='/healthz'&&req.method==='GET')return send({ok:true})
 if(req.headers.host!==host)return send({},403)
 const token=req.headers.cookie?.match(/(?:^|; )itgel=([a-f0-9]+)/)?.[1]
 const session=sessions.get(token),me=session?.until>Date.now()?session.name:null
 const path=req.url
 function enforce(user,channel='',text=''){
 if(!user)return false
 const status=policy.check(user,channel,text)
 if(!status)return false
 for(const [key,value] of sessions)if(value.name===user)sessions.delete(key)
 res.setHeader('Set-Cookie','itgel=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/'+config.cookie)
 send({moderation:status},423)
 return true
 }
 if(me&&enforce(me))return
 const expected=req.headers['x-itgel-user']
 if(expected&&expected!==encodeURIComponent(me||''))return send({error:'Account changed'},401)
 if(me&&social.banned(me)){sessions.delete(token);return send({error:'Бүртгэлийг түдгэлзүүлсэн байна'},403)}
 if(path==='/upload'||path.startsWith('/media/')){
 if(path==='/upload'&&me&&limited('files:'+me,30))return send({},429)
 return await media.handle(req,res,me,send,()=>{
 policy.removeMedia(me)
 enforce(me)
 },()=>sessions.get(token)===session&&session.until>Date.now()&&!social.banned(me)&&!policy.state(me).removed)
 }
 if(['/', '/style.css','/app.js'].includes(path)){
 res.setHeader('Content-Type',({'/':'text/html','/style.css':'text/css','/app.js':'text/javascript'})[path]+'; charset=utf-8')
 return res.end(fs.readFileSync(__dirname+'/dist'+(path==='/'?'/index.html':path)))}
 if(req.method!=='POST'||req.headers.origin!==config.origin||req.headers['content-type']!=='application/json')return send({},403)
 let raw=''
 req.setEncoding('utf8')
 for await(const chunk of req){raw+=chunk;if(raw.length>16384)return fail('Файл хэт том байна')}
 if(me&&(enforce(me)||sessions.get(token)!==session))return res.writableEnded?undefined:send({},401)
 const {description,theme,credential,action,invite,newPassword,viewOnce=false,club=0,keys=[],name,password,body='',file='',target='',parent=0,id,kind}=JSON.parse(raw)
 if(typeof target!=='string'||!Number.isSafeInteger(parent)||typeof body!=='string'||file!=='')return fail('Хүсэлт буруу байна')
 if(path==='/join')return send({error:'Gmail and invitation required'},403)
 if(path==='/google/start'){
 if(limited('begin',40))return send({},429)
 return send(identity.begin(res,me))}
 if(path==='/google'){
 if(limited('google',30)||limited('google:'+String(me),12))return send({error:'Түр хүлээгээд дахин оролдоно уу.'},429)
 const verified=await identity.verify(req,me,credential)
 if(!verified)return fail('Google баталгаажуулалт амжилтгүй боллоо.')
 const {subject,mailKey}=verified
 if(sql('SELECT 1 FROM google_accounts WHERE mailKey=? AND subject<>?').get(mailKey,subject))return fail('Холбож чадсангүй.')
 const prior=sql('SELECT name FROM google_accounts WHERE subject=?').get(subject)
 const requested=JSON.parse(raw).name
 let name
 if(action==='link'&&me&&sessions.get(token)===session&&session.until>Date.now()){
 const u=sql('SELECT * FROM users WHERE name=?').get(me)
 if(prior||identity.link(me)||typeof password!=='string'||password.length>128||hash(password,u.salt)!==u.hash)return fail('Холбож чадсангүй.')
 sql('INSERT INTO google_accounts VALUES(?,?,0,?)').run(subject,me,mailKey)
 name=me
 }else if(action==='register'&&!me&&!prior){
 if(typeof requested!=='string'||matches(requested)||!identity.register(subject,requested,invite,random,mailKey))return fail('Урилгын код эсвэл нэрээ шалгана уу.')
 name=requested
 }else if(action==='login'&&!me&&prior)name=prior.name
 else return fail('Холбож чадсангүй.')
 if(enforce(name))return
 if(social.banned(name))return fail('Бүртгэлийг түдгэлзүүлсэн байна')
 const key=random()
 sessions.delete(token)
 sessions.set(key,{name,until:Date.now()+86400000})
 res.setHeader('Set-Cookie','itgel='+key+'; HttpOnly; SameSite=Strict; Path=/'+config.cookie)
 return send({})}
 if(path==='/login'){
 if(typeof name!=='string'||!/^[_\p{L}0-9]{2,20}$/u.test(name)||typeof password!=='string'||password.length<8||password.length>128)return fail('Нэр 2–20 үсэг, тоо эсвэл _ байна. Нууц үг 8–128 тэмдэгт байна.')
 if(limited('auth:'+req.socket.remoteAddress,30)||limited(path+':'+name,6))return send({error:'Түр хүлээгээд дахин оролдоно уу.'},429)
 const u=sql('SELECT * FROM users WHERE name=?').get(name)
 if(identity.link(name)?.googleOnly||!crypto.timingSafeEqual(Buffer.from(hash(password,u?.salt||random()),'hex'),Buffer.from(u?.hash||'0'.repeat(128),'hex')))return fail('Нэр эсвэл нууц үг буруу')
 if(enforce(name))return
 if(social.banned(name))return fail('Бүртгэлийг түдгэлзүүлсэн байна')
 const key=random()
 sessions.delete(token)
 sessions.set(key,{name,until:Date.now()+86400000})
 res.setHeader('Set-Cookie','itgel='+key+'; HttpOnly; SameSite=Strict; Path=/'+config.cookie)
 return send({})}
 if(path==='/logout'||path==='/logout-all'){
 if(me&&path==='/logout-all')for(const [key,value] of sessions)if(value.name===me)sessions.delete(key)
 sessions.delete(token)
 res.setHeader('Set-Cookie','itgel=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/'+config.cookie)
 return send({})}
 if(path==='/discussions')return send(forum.list(me))
 if(path==='/feed')return send({me,strikeCount:me?policy.state(me).count:0,googleEnabled:identity.enabled(),linked:!!identity.link(me),googleOnly:!!identity.link(me)?.googleOnly,...social.state(me),people:me?sql('SELECT name FROM users WHERE name<>? AND name NOT IN (SELECT name FROM removed)').all(me).map(x=>x.name):[],
 posts:media.attach(sql("SELECT * FROM items WHERE target='' AND author NOT IN (SELECT name FROM removed) AND (parent=0 OR parent IN (SELECT id FROM items WHERE author NOT IN (SELECT name FROM removed))) ORDER BY time DESC").all()),
 marks:sql("SELECT id,kind,name=? AS mine FROM marks WHERE kind='like' OR name=?").all(me,me)})
 if(!me)return send({error:'Эхлээд нэвтэрнэ үү'},401)
 if(path==='/profile'){
 if(kind==='save'&&limited('profile:'+me,15))return send({error:'Түр хүлээгээд дахин оролдоно уу.'},429)
 return profile(me,JSON.parse(raw),enforce,send,fail)
 }
 if(path==='/discussion'){
 if(limited('discussion:'+me,40))return send({error:'Түр хүлээгээд дахин оролдоно уу.'},429)
 return forum.write(me,JSON.parse(raw),enforce,send,fail)
 }
 if(['/report','/friend','/post','/club'].includes(path)&&limited(me+':'+path,path==='/report'?5:40))return send({error:'Түр хүлээгээд дахин оролдоно уу.'},429)
 if(path==='/club'&&['create','edit'].includes(kind)){
 if(kind==='edit'&&!sql('SELECT 1 FROM clubs WHERE id=? AND creator=?').get(id,me))return send({},403)
 if(enforce(me,'community',body+' | '+(typeof description==='string'?description:'')))return
 }
 if(['/block','/friend','/club','/report','/settings'].includes(path))return social.action(path,me,{target,id,kind,body,description,theme},send,fail)
 if(path==='/password'){
 if(identity.link(me)?.googleOnly)return send({},403)
 if(limited('pwd:'+me,5))return send({error:'Түр хүлээгээд дахин оролдоно уу.'},429)
 const u=sql('SELECT * FROM users WHERE name=?').get(me)
 if(typeof password!=='string'||password.length>128||!crypto.timingSafeEqual(Buffer.from(hash(password,u.salt),'hex'),Buffer.from(u.hash,'hex')))return fail('Нэр эсвэл нууц үг буруу')
 if(typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128||newPassword===password)return fail('Шинэ нууц үг 12–128 тэмдэгттэй, хуучнаасаа өөр байна.')
 const salt=random()
 sql('UPDATE users SET salt=?,hash=? WHERE name=?').run(salt,hash(newPassword,salt),me)
 for(const [key,value] of sessions)if(value.name===me)sessions.delete(key)
 const key=random()
 sessions.set(key,{name:me,until:Date.now()+86400000})
 res.setHeader('Set-Cookie','itgel='+key+'; HttpOnly; SameSite=Strict; Path=/'+config.cookie)
 return send({})
 }
 if(path==='/edit'){
 if(sql("SELECT 1 FROM items WHERE id=? AND author=? AND target='' AND parent=0").get(id,me)&&enforce(me,'edit',body))return
 if(!body.trim()||body.length>280||!sql("UPDATE items SET body=?,edited=? WHERE id=? AND author=? AND target='' AND parent=0").run(body,Date.now(),id,me).changes)return fail('Бичвэр эсвэл файл шалгана уу')
 return send({})
 }
 if(path==='/inbox')return send(inbox(me))
 if(path==='/seen'){
 if(!sql('SELECT 1 FROM items WHERE target=? AND author=? AND id=?').get(me,target,id))return fail('Буруу хаяг')
 sql('INSERT INTO receipts VALUES(?,?,?) ON CONFLICT(reader,peer) DO UPDATE SET upto=max(upto,excluded.upto)').run(me,target,id)
 return send({})
 }
 if(path==='/chat'){
 if(!target||!exists(target))return fail('Хэрэглэгч олдсонгүй')
 return send(media.attach(sql('SELECT * FROM items WHERE (author=? AND target=?) OR (author=? AND target=?) ORDER BY id').all(me,target,target,me)))}
 const visible=n=>sql("SELECT id FROM items WHERE id=? AND target='' AND parent=0").get(n)
 if(path==='/post'){
 if(!Array.isArray(keys)||keys.length>10||new Set(keys).size!==keys.length||keys.some(k=>typeof k!=='string'||!sql('SELECT key FROM assets WHERE key=? AND owner=? AND item IS NULL').get(k,me)))return fail('Файл олдсонгүй')
 if(body.length>280||(!body.trim()&&!keys.length))return fail('Бичвэр эсвэл файл шалгана уу')
 if(target&&(!exists(target)||target===me||parent)||parent&&!visible(parent))return fail('Буруу хаяг')
 const group=parent?sql('SELECT club FROM items WHERE id=?').get(parent).club:club
 if(!Number.isSafeInteger(group)||group&&(target||!social.member(group,me)))return fail('Эхлээд бүлэгт нэгдэнэ үү')
 if(target&&!social.canSend(me,target))return fail('Энэ хэрэглэгч рүү зурвас илгээх боломжгүй байна')
 if(typeof viewOnce!=='boolean'||viewOnce&&(!target||!keys.some(k=>sql('SELECT mime FROM assets WHERE key=?').get(k).mime.startsWith('image/'))))return fail('Хүсэлт буруу байна')
 if(enforce(me,target?'chat':parent?'reply':group?'community post':'post',body))return
 const result=sql('INSERT INTO items(author,target,body,file,time,parent,club) VALUES(?,?,?,?,?,?,?)').run(me,target,body,file,Date.now(),parent,group)
 keys.forEach((key,i)=>sql("UPDATE assets SET item=?,position=?,onceOnly=CASE WHEN mime LIKE 'image/%' THEN ? ELSE 0 END WHERE key=?").run(result.lastInsertRowid,i,+viewOnce,key))
 }else if(path==='/mark'&&visible(id)&&['like','save'].includes(kind)){
 if(!sql('DELETE FROM marks WHERE name=? AND id=? AND kind=?').run(me,id,kind).changes)sql('INSERT INTO marks VALUES(?,?,?)').run(me,id,kind)
 }else if(path==='/delete'){
 sql("DELETE FROM items WHERE id=? AND author=? AND target='' AND id>0").run(id,me)
 sql("DELETE FROM items WHERE parent<>0 AND parent NOT IN (SELECT id FROM items)").run()
 sql("DELETE FROM marks WHERE id NOT IN (SELECT id FROM items)").run()
  media.clean()
 }else return fail('Алдаа')
 send({})
 }catch{fail('Хүсэлт буруу байна')}
}).listen(port,config.bind,()=>console.log(config.origin))
