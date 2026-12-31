const config=require('./config.cjs')
const fs=require('node:fs')
const lists=JSON.parse(fs.readFileSync(__dirname+'/rules.json','utf8').replace(/^\uFEFF/,''))
function normalize(text){
 return text.normalize('NFKC').toLowerCase().replace(/[\p{Cf}\uFE0F]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
const rules=Object.values(lists).flat().map(normalize).filter(Boolean)
function matches(text){
 const value=' '+normalize(text)+' '
 return rules.some(rule=>value.includes(' '+rule+' '))
}
function moderation(db){
 const sql=q=>db.prepare(q)
 db.exec(`CREATE TABLE IF NOT EXISTS strikes(id INTEGER PRIMARY KEY,name TEXT,created INTEGER,channel TEXT,voided INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS strike_owner ON strikes(name,voided);
 DROP VIEW IF EXISTS removed; CREATE VIEW removed AS SELECT name FROM strikes WHERE voided=0 GROUP BY name HAVING count(*)>=3 OR max(channel='media-removal')=1;`)
 function state(name){
 const row=sql("SELECT count(*) AS count,max(created) AS latest,max(channel='media-removal') AS media,max(id) AS ref FROM strikes WHERE name=? AND voided=0").get(name)
 return {count:row.count,until:row.count?row.latest+86400000:0,media:!!row.media,removed:!!row.media||row.count>=3,ref:row.ref}
 }
 function check(name,channel,text){
 const previous=state(name)
 if(previous.removed||previous.until>Date.now())return previous
 if(!matches(text))return null
 db.exec('BEGIN IMMEDIATE')
 try{
 const current=state(name)
 if(!current.removed&&current.until<=Date.now())sql('INSERT INTO strikes(name,created,channel) VALUES(?,?,?)').run(name,Date.now(),channel)
 db.exec('COMMIT')
 return state(name)
 }catch(e){db.exec('ROLLBACK');throw e}
 }
 function removeMedia(name){
 if(!state(name).removed)sql("INSERT INTO strikes(name,created,channel) VALUES(?,?,'media-removal')").run(name,Date.now())
 return state(name)
 }
 return {state,check,removeMedia}
}
module.exports={moderation,matches}
if(require.main===module){
 const db=new (require('node:sqlite').DatabaseSync)(config.dbPath)
 moderation(db)
 if(process.argv[2]==='correct'&&Number.isSafeInteger(Number(process.argv[3]))){
 const result=db.prepare('UPDATE strikes SET voided=1 WHERE id=? AND voided=0').run(Number(process.argv[3]))
 console.log('Corrected incidents:',result.changes)
 }
 console.table(db.prepare("SELECT id,name,datetime(created/1000,'unixepoch') AS utc,channel FROM strikes WHERE voided=0 ORDER BY id DESC").all())
}
