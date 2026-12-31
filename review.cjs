const {DatabaseSync}=require('node:sqlite')
const db=new DatabaseSync(process.env.TEST_DB||__dirname+'/private.sqlite')
const [action,value]=process.argv.slice(2)
if(action==='restore')db.prepare('DELETE FROM suspended WHERE name=?').run(value)
else if(['dismiss','suspend'].includes(action)){
 const row=db.prepare("SELECT * FROM reports WHERE id=? AND status='open'").get(Number(value))
 if(!row)throw Error('No open report for this ID')
 db.exec('BEGIN IMMEDIATE')
 if(action==='suspend')db.prepare('INSERT OR IGNORE INTO suspended VALUES(?)').run(row.subject)
 db.prepare("UPDATE reports SET status='closed' WHERE id=?").run(row.id)
 db.exec('COMMIT')
}
console.log(JSON.stringify(db.prepare("SELECT * FROM reports WHERE status='open' ORDER BY id").all(),null,2))
console.log('Suspended:',db.prepare('SELECT name FROM suspended').all())
