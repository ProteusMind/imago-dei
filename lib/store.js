import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export function openArchive(dir, edition) {
  if (dir) mkdirSync(dir, { recursive:true })
  const db = new DatabaseSync(dir ? join(dir,'archive.sqlite') : ':memory:')
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS actions (edition TEXT, n INTEGER, payload TEXT NOT NULL, PRIMARY KEY(edition,n));
    CREATE TABLE IF NOT EXISTS worlds (edition TEXT PRIMARY KEY, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS lines (edition TEXT, n INTEGER, at INTEGER, actor TEXT, en TEXT, ru TEXT,
      PRIMARY KEY (edition,n));
    CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, micro INTEGER, calls INTEGER);
    CREATE TABLE IF NOT EXISTS claims (edition TEXT, address TEXT, signature TEXT, at INTEGER, lamports INTEGER,
      PRIMARY KEY(edition,signature));
    CREATE TABLE IF NOT EXISTS claim_reactions (edition TEXT, signature TEXT, n INTEGER, PRIMARY KEY(edition,signature));
    CREATE TABLE IF NOT EXISTS cursors (edition TEXT, address TEXT, state TEXT, PRIMARY KEY(edition,address));
  `)
  const q = sql => db.prepare(sql)
  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE')
    try { const x=fn(); db.exec('COMMIT'); return x }
    catch(e){ db.exec('ROLLBACK'); throw e }
  }
  // One-time reset of this app's historical runs. Never reset the current world,
  // wallet cursor or the shared daily spend on a restart.
  if(edition==='deus-01'){
    db.exec('CREATE TABLE IF NOT EXISTS migrations (key TEXT PRIMARY KEY)')
    db.exec('PRAGMA secure_delete=ON')
    const wiped=transaction(()=>{
      if(!q("INSERT OR IGNORE INTO migrations VALUES('deus-01-clean-start')").run().changes)return false
      for(const table of ['actions','lines','claim_reactions','claims','cursors','worlds'])
        q('DELETE FROM '+table+' WHERE edition<>?').run(edition)
      return true
    })
    if(wiped)db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  }
  const credit=q('SELECT COALESCE(SUM(lamports),0) lamports FROM claims WHERE edition=? AND address=?')
  return {
    credited:address=>credit.get(edition,address).lamports,
    close:()=>db.close(),
    load:()=>JSON.parse(q('SELECT state FROM worlds WHERE edition=?').get(edition)?.state||'null'),
    commit(state, lines=[], action=null) {
      transaction(()=>{
        if(action) q('INSERT INTO actions VALUES(?,?,?)').run(edition,action.n,JSON.stringify(action))
        for(const sig of action?.rewards?.signatures||[])
          q('INSERT INTO claim_reactions VALUES(?,?,?)').run(edition,sig,action.n)
        for (const l of lines) q('INSERT INTO lines VALUES(?,?,?,?,?,?)').run(edition,l.n,l.at,l.actor,l.en,'')
        q('INSERT OR REPLACE INTO worlds VALUES(?,?)').run(edition,JSON.stringify(state))
      })
    },
    corpus(end){
      return q("SELECT n,at,actor,en FROM lines WHERE edition=? AND n<=? AND actor IN ('pater','mater') ORDER BY n DESC LIMIT 12000").all(edition,end).reverse()
    },
    action(n){
      const r=q('SELECT payload FROM actions WHERE edition=? AND n=?').get(edition,n)
      return r?JSON.parse(r.payload):null
    },
    actions:(before=Number.MAX_SAFE_INTEGER,count=25)=>q('SELECT payload FROM actions WHERE edition=? AND n<? ORDER BY n DESC LIMIT ?').all(edition,before,count).map(r=>JSON.parse(r.payload)),
    recent:(count=12)=>q('SELECT n,at,actor,en FROM lines WHERE edition=? ORDER BY n DESC LIMIT ?').all(edition,count).reverse(),
    chapter:(page)=>q('SELECT n,at,actor,en FROM lines WHERE edition=? AND n>? ORDER BY n LIMIT 40').all(edition,(page-1)*40),
    usage:day=>q('SELECT micro,calls FROM usage WHERE day=?').get(day)||{micro:0,calls:0},
    reserve(day,micro,limit,calls){
      return transaction(()=>{
        const used=this.usage(day)
        if(used.micro+micro>limit || used.calls>=calls) return false
        q('INSERT OR REPLACE INTO usage VALUES(?,?,?)').run(day,used.micro+micro,used.calls+1)
        return true
      })
    },
    settle(day,reserved,actual){
      q('UPDATE usage SET micro=micro+? WHERE day=?').run(actual-reserved,day)
    },
    cursor:address=>JSON.parse(q('SELECT state FROM cursors WHERE edition=? AND address=?').get(edition,address)?.state||'{}'),
    sync(address,next,items){
      transaction(()=>{
        for(const item of items) q('INSERT OR IGNORE INTO claims VALUES(?,?,?,?,?)').run(edition,address,item.signature,item.at,item.lamports)
        q('INSERT OR REPLACE INTO cursors VALUES(?,?,?)').run(edition,address,JSON.stringify(next))
      })
    },
    unreported(address){
      return q(`SELECT c.signature,c.lamports FROM claims c
        WHERE c.edition=? AND c.address=? AND NOT EXISTS
        (SELECT 1 FROM claim_reactions r WHERE r.edition=c.edition AND r.signature=c.signature)
        ORDER BY c.at,c.signature`).all(edition,address)
    },
    publicRemarks(){
      return q(`SELECT n,actor,at,json_extract(payload,'$.say') en FROM
        (SELECT n,json_extract(payload,'$.actor') actor,json_extract(payload,'$.at') at,payload
        FROM actions WHERE edition=?) WHERE length(en)>0 ORDER BY n LIMIT 5000`).all(edition)
    },
    ledger(address){
      const lamports=this.credited(address)
      const receipts=q('SELECT at,signature,lamports FROM claims WHERE edition=? AND address=? ORDER BY at DESC LIMIT 100').all(edition,address)
      return {address,lamports,receipts}
    }
  }
}
