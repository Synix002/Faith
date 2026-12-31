module.exports=function(db){
 const sql=q=>db.prepare(q)
 db.exec(`CREATE TABLE IF NOT EXISTS discussions(id INTEGER PRIMARY KEY AUTOINCREMENT,author TEXT,created INTEGER,parent INTEGER,root INTEGER,category INTEGER,title TEXT,body TEXT,anonymous INTEGER,depth INTEGER);
 CREATE TABLE IF NOT EXISTS helpful(item INTEGER,name TEXT,PRIMARY KEY(item,name));`)
 const lookup=id=>sql('SELECT * FROM discussions WHERE id=? AND author NOT IN (SELECT name FROM removed)').get(id)
 function list(me){
 const rows=sql(`SELECT id,created,parent,root,category,title,body,anonymous,depth,author=? AS mine,
 CASE WHEN anonymous THEN NULL ELSE author END AS author,
 (SELECT COUNT(*) FROM helpful WHERE item=d.id) AS votes,
 EXISTS(SELECT 1 FROM helpful WHERE item=d.id AND name=?) AS voted
 FROM discussions d WHERE author NOT IN (SELECT name FROM removed) ORDER BY id DESC`).all(me,me)
 const active=new Set()
 return rows.reverse().filter(r=>{
 if(r.parent&&!active.has(r.parent))return false
 active.add(r.id)
 return true
 }).reverse()
 }
 function write(me,{id,kind,title='',body,parent=0,category=0,anonymous=false},enforce,send,fail){
 if(kind==='create'){
 if(typeof title!=='string'||typeof anonymous!=='boolean'||!Number.isInteger(category)||category<0||category>5||!body.trim()||body.length>4000||title.length>120||(!parent&&!title.trim()))return fail('Хүсэлт буруу байна')
 const p=parent?lookup(parent):null
 if(parent&&(!p||p.depth>=6))return fail('Хүсэлт буруу байна')
 if(enforce(me,'discussion',title+' '+body))return
 const r=sql('INSERT INTO discussions(author,created,parent,root,category,title,body,anonymous,depth) VALUES(?,?,?,?,?,?,?,?,?)').run(me,Date.now(),parent,p?(p.root||parent):0,p?p.category:category,parent?'':title.trim(),body.trim(),+anonymous,p?p.depth+1:0)
 return send({root:p?(p.root||parent):r.lastInsertRowid})
 }
 const item=lookup(id)
 if(!item)return fail('Хүсэлт буруу байна')
 if(kind==='vote'&&item.author!==me){
 if(!sql('DELETE FROM helpful WHERE item=? AND name=?').run(id,me).changes)sql('INSERT INTO helpful VALUES(?,?)').run(id,me)
 }else if(kind==='delete'&&item.author===me){
 db.exec('BEGIN IMMEDIATE')
 try{
 sql(`WITH RECURSIVE descendants(i) AS (SELECT ? UNION ALL SELECT id FROM discussions JOIN descendants ON parent=i) DELETE FROM discussions WHERE id IN (SELECT i FROM descendants)`).run(id)
 sql('DELETE FROM helpful WHERE item NOT IN (SELECT id FROM discussions)').run()
 db.exec('COMMIT')
 }catch(err){db.exec('ROLLBACK');throw err}
 }else if(kind==='report'&&me!==item.author){
 const reason='Discussion #'+id
 if(!sql("SELECT id FROM reports WHERE reason=? AND reporter=? AND status='open'").get(reason,me))
 sql('INSERT INTO reports(reporter,subject,reason,details,created) VALUES(?,?,?,?,?)').run(me,item.author,reason,body.slice(0,500),Date.now())
 }else return send({},403)
 send({})
 }
 return {list,write}
}
