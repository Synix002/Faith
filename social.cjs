module.exports=function(db,sql,exists){
 db.exec(`CREATE TABLE IF NOT EXISTS links(sender TEXT, recipient TEXT, accepted INTEGER DEFAULT 0,PRIMARY KEY(sender,recipient));
 CREATE TABLE IF NOT EXISTS clubs(id INTEGER PRIMARY KEY,title TEXT UNIQUE,creator TEXT);
 CREATE TABLE IF NOT EXISTS members(club INTEGER,name TEXT,PRIMARY KEY(club,name));
 CREATE TABLE IF NOT EXISTS prefs(name TEXT PRIMARY KEY,restricted INTEGER);
 CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,reporter TEXT,subject TEXT,reason TEXT,details TEXT,created INTEGER,status TEXT DEFAULT 'open');
 CREATE TABLE IF NOT EXISTS blocks(owner TEXT,subject TEXT,PRIMARY KEY(owner,subject));
 CREATE TABLE IF NOT EXISTS suspended(name TEXT PRIMARY KEY);`)
 if(!sql('PRAGMA table_info(items)').all().some(c=>c.name==='club'))db.exec('ALTER TABLE items ADD COLUMN club INTEGER DEFAULT 0')
 const columns=sql('PRAGMA table_info(clubs)').all()
 if(!columns.some(c=>c.name==='description'))db.exec("ALTER TABLE clubs ADD COLUMN description TEXT DEFAULT ''")
 if(!columns.some(c=>c.name==='theme'))db.exec("ALTER TABLE clubs ADD COLUMN theme INTEGER DEFAULT 0")
 const banned=name=>!!sql('SELECT 1 FROM suspended WHERE name=?').get(name)
 const member=(club,name)=>!!sql('SELECT 1 FROM members WHERE club=? AND name=?').get(club,name)
 const pair=(a,b)=>sql('SELECT * FROM links WHERE (sender=? AND recipient=?) OR (recipient=? AND sender=?)').get(a,b,a,b)
 const restricted=name=>sql('SELECT restricted FROM prefs WHERE name=?').get(name)?.restricted!==0
 const blocked=(a,b)=>!!sql('SELECT 1 FROM blocks WHERE (owner=? AND subject=?) OR (subject=? AND owner=?)').get(a,b,a,b)
 const canSend=(a,b)=>!blocked(a,b)&&!banned(b)&&(!restricted(b)||pair(a,b)?.accepted)
 function state(me){
 const clubs=sql('SELECT id,title,description,theme,(SELECT count(*) FROM members WHERE club=clubs.id AND name NOT IN (SELECT name FROM removed)) AS total,creator=? AS mine FROM clubs ORDER BY id DESC').all(me).map(c=>({...c,joined:!!me&&member(c.id,me)}))
 if(!me)return {links:[],clubs,reports:[]}
 return {links:sql('SELECT * FROM links WHERE (sender=? OR recipient=?) AND sender NOT IN (SELECT name FROM removed) AND recipient NOT IN (SELECT name FROM removed)').all(me,me),
 clubs,
 blocked:sql('SELECT subject FROM blocks WHERE owner=?').all(me).map(r=>r.subject),restricted:restricted(me),reports:sql("SELECT id,CASE WHEN reason LIKE 'Discussion #%' THEN reason ELSE subject END AS subject,status FROM reports WHERE reporter=? ORDER BY id DESC").all(me)}
 }
 function action(path,me,{target,id,kind,body,description='',theme=0},send,fail){
 if(path==='/settings'){
 if(typeof kind!=='boolean')return fail('Сонголтоо шалгана уу')
 sql('INSERT OR REPLACE INTO prefs VALUES(?,?)').run(me,+kind)
 }else if(path==='/club'){
 if(kind==='members'){
 if(!member(id,me))return send({},403)
 return send(sql('SELECT name,name=creator AS owner FROM members JOIN clubs ON clubs.id=members.club WHERE club=? AND name NOT IN (SELECT name FROM removed) ORDER BY owner DESC,name').all(id))
 }
 if(typeof description!=='string'||description.length>400||!Number.isInteger(theme)||theme<0||theme>2)return fail('Хүсэлт буруу байна')
 if(kind==='edit'){
 if(!sql('UPDATE clubs SET description=?,theme=? WHERE id=? AND creator=?').run(description.trim(),theme,id,me).changes)return send({},403)
 return send({id})
 }
 if(kind==='create'){
 if(typeof body!=='string'||!body.trim()||body.length>50)return fail('Нэрээ шалгана уу')
 const r=sql('INSERT OR IGNORE INTO clubs(title,creator,description,theme) VALUES(?,?,?,?)').run(body.trim(),me,description.trim(),theme)
 if(!r.changes)return fail('Ийм нэртэй бүлэг байна')
 id=r.lastInsertRowid
 }else if(!sql('SELECT 1 FROM clubs WHERE id=?').get(id)||!['join','leave'].includes(kind))return fail('Бүлэг олдсонгүй')
 if(kind==='leave')sql('DELETE FROM members WHERE club=? AND name=?').run(id,me)
 else sql('INSERT OR IGNORE INTO members VALUES(?,?)').run(id,me)
 return send({id})
 }else{
 if(!target||target===me||!exists(target))return fail('Хэрэглэгч олдсонгүй')
 if(path==='/report'){
 if(!['Спам','Дарамт','Залилан','Зохисгүй контент','Бусад'].includes(kind)||typeof body!=='string'||body.length>1000)return fail('Шалтгаанаа шалгана уу')
 const prev=sql("SELECT id FROM reports WHERE reporter=? AND subject=? AND status='open'").get(me,target)
 if(prev)return send(prev)
 const r=sql('INSERT INTO reports(reporter,subject,reason,details,created) VALUES(?,?,?,?,?)').run(me,target,kind,body,Date.now())
 return send({id:r.lastInsertRowid})
 }
 if(path==='/block'){
 if(kind==='block'){
 sql('INSERT OR IGNORE INTO blocks VALUES(?,?)').run(me,target)
 sql('DELETE FROM links WHERE (sender=? AND recipient=?) OR (recipient=? AND sender=?)').run(me,target,me,target)
 }else if(kind==='unblock')sql('DELETE FROM blocks WHERE owner=? AND subject=?').run(me,target)
 else return fail('Алдаа')
 return send({})
 }
 if(blocked(me,target))return fail('Хүсэлт илгээх боломжгүй байна.')
 const link=pair(me,target)
 if(kind==='request'&&!link&&!banned(target))sql('INSERT INTO links(sender,recipient) VALUES(?,?)').run(me,target)
 else if(kind==='accept'&&link?.recipient===me&&!link.accepted)sql('UPDATE links SET accepted=1 WHERE recipient=? AND sender=?').run(me,target)
 else if(kind==='remove'&&link)sql('DELETE FROM links WHERE sender=? AND recipient=?').run(link.sender,link.recipient)
 else return fail('Хүсэлтийн төлөв өөрчлөгдсөн байна')
 }
 send({})
 }
 return {action,state,banned,canSend,member}
}

