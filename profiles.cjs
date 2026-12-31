module.exports=function profiles(db,exists){
 const sql=q=>db.prepare(q)
 db.exec('CREATE TABLE IF NOT EXISTS profiles(name TEXT PRIMARY KEY,bio TEXT,interests TEXT,verse TEXT,audience TEXT,theme INTEGER)')
 return function profile(me,{kind,target,bio,interests,verse,audience,theme},enforce,send,fail){
 const owner=target||me
 if(!exists(owner))return fail('Хэрэглэгч олдсонгүй')
 if(kind==='save'){
 if(owner!==me)return send({},403)
 if(!['self','friends','members'].includes(audience)||!Number.isInteger(theme)||theme<0||theme>2||
 [[bio,240],[interests,120],[verse,180]].some(([v,n])=>typeof v!=='string'||v.length>n))return fail('Хүсэлт буруу байна')
 for(const field of [bio,interests,verse])if(enforce(me,'profile',field))return
 sql('INSERT OR REPLACE INTO profiles VALUES(?,?,?,?,?,?)').run(me,bio.trim(),interests.trim(),verse.trim(),audience,theme)
 return send({})
 }
 const own=owner===me
 if(!own&&sql('SELECT 1 FROM blocks WHERE (owner=? AND subject=?) OR (subject=? AND owner=?)').get(me,owner,me,owner))return send({blocked:true})
 const row=sql('SELECT bio,interests,verse,audience,theme FROM profiles WHERE name=?').get(owner)||{bio:'',interests:'',verse:'',audience:'friends',theme:0}
 const friend=sql('SELECT 1 FROM links WHERE accepted=1 AND ((sender=? AND recipient=?) OR (recipient=? AND sender=?))').get(me,owner,me,owner)
 if(!own&&row.audience!=='members'&&!(row.audience==='friends'&&friend))return send({hidden:true})
 return send(row)
 }
}
