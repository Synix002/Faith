const config=require('./config.cjs')
const crypto=require('node:crypto')
const fs=require('node:fs')
const {OAuth2Client}=require('google-auth-library')
const digest=s=>crypto.createHash('sha256').update(s).digest('hex')
function identity(db){
 db.exec(`CREATE TABLE IF NOT EXISTS invitations(code TEXT PRIMARY KEY,expires INTEGER,used INTEGER);
 CREATE TABLE IF NOT EXISTS google_accounts(subject TEXT PRIMARY KEY,name TEXT UNIQUE,googleOnly INTEGER);`)
 const sql=q=>db.prepare(q)
 if(!sql('PRAGMA table_info(google_accounts)').all().some(c=>c.name==='mailKey'))db.exec('ALTER TABLE google_accounts ADD COLUMN mailKey TEXT')
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS gmail_once ON google_accounts(mailKey)')
 const keyPath=(config.dbPath)+'.mailkey'
 if(!fs.existsSync(keyPath)){
 if(sql('SELECT 1 FROM google_accounts WHERE mailKey IS NOT NULL LIMIT 1').get())throw Error('Restore the original .mailkey file')
 fs.writeFileSync(keyPath,crypto.randomBytes(32),{flag:'wx',mode:0o600})
 }
 const secret=fs.readFileSync(keyPath)
 const pending=new Map(),google=new OAuth2Client()
 const configured=()=>{
 const p=__dirname+'/google-client-id.txt'
 const id=process.env.GOOGLE_CLIENT_ID||(fs.existsSync(p)?fs.readFileSync(p,'utf8').trim():'')
 return /^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(id)?id:''
 }
 const link=name=>sql('SELECT googleOnly FROM google_accounts WHERE name=?').get(name)
 function begin(res,me){
 const clientId=configured()
 if(!clientId)return {enabled:false}
 for(const [key,val] of pending)if(val.exp<Date.now())pending.delete(key)
 const key=crypto.randomBytes(32).toString('hex'),nonce=crypto.randomBytes(32).toString('hex')
 pending.set(key,{me,nonce,exp:Date.now()+300000})
 res.setHeader('Set-Cookie','itgel_flow='+key+'; HttpOnly; SameSite=Strict; Path=/google; Max-Age=300'+config.cookie)
 return {enabled:true,clientId,nonce}
 }
 async function verify(req,me,credential){
 const key=req.headers.cookie?.match(/(?:^|; )itgel_flow=([a-f0-9]+)/)?.[1]
 const challenge=pending.get(key)
 pending.delete(key)
 const audience=configured()
 if(!audience||!challenge||challenge.me!==me||challenge.exp<Date.now()||typeof credential!=='string')return
 try{
 const ticket=await google.verifyIdToken({idToken:credential,audience})
 const p=ticket.getPayload()
 if(p.nonce!==challenge.nonce||p.email_verified!==true||typeof p.email!=='string'||!/^[-a-z0-9._+]+@gmail\.com$/i.test(p.email)||!p.sub||p.hd)return
 const base=p.email.toLowerCase().split('@')[0].split('+')[0].replaceAll('.','')
 if(!base)return
 return {subject:p.sub,mailKey:crypto.createHmac('sha256',secret).update(base+'@gmail.com').digest('hex')}
 }catch{return}
 }
 function register(subject,name,invite,random,mailKey){
 if(typeof name!=='string'||!/^[_\p{L}0-9]{2,20}$/u.test(name)||typeof invite!=='string')return false
 db.exec('BEGIN IMMEDIATE')
 try{
 const now=Date.now()
 if(!sql('UPDATE invitations SET used=? WHERE code=? AND used IS NULL AND expires>?').run(now,digest(invite.trim()),now).changes)throw Error()
 sql('INSERT INTO users(name,salt,hash) VALUES(?,?,?)').run(name,random(),random()+random())
 sql('INSERT INTO google_accounts VALUES(?,?,1,?)').run(subject,name,mailKey)
 db.exec('COMMIT')
 return true
 }catch{db.exec('ROLLBACK');return false}
 }
 return {link,begin,verify,register,enabled:()=>!!configured()}
}
module.exports=identity
if(require.main===module){
 const db=new (require('node:sqlite').DatabaseSync)(config.dbPath)
 identity(db)
 const code=crypto.randomBytes(18).toString('base64url')
 db.prepare('INSERT INTO invitations VALUES(?,?,NULL)').run(digest(code),Date.now()+7*86400000)
 console.log('One use, expires in 7 days. Share privately.\n'+code)
 db.close()
}
