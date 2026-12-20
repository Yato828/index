// Recheck deterministic pool addresses after a wallet review, including across restarts.
// A watch alone is never evidence of liquidity.
export function poolWatch(db,inspect){
  db.exec(`CREATE TABLE IF NOT EXISTS pool_watch(
    quote TEXT,token TEXT,due INTEGER,expires INTEGER,PRIMARY KEY(quote,token)) STRICT`)
  const pending=db.prepare('SELECT token FROM pool_watch WHERE quote=? AND due<=? ORDER BY due LIMIT 4')
  const schedule=db.prepare('INSERT OR IGNORE INTO pool_watch VALUES(?,?,?,?)')
  const drop=db.prepare('DELETE FROM pool_watch WHERE quote=? AND token=?')
  const defer=db.prepare('UPDATE pool_watch SET due=? WHERE quote=? AND token=?')
  const clean=db.prepare('DELETE FROM pool_watch WHERE expires<=?')
  let busy=false
  return {
    add(quote,token){
      const now=Date.now()
      clean.run(now)
      if(db.prepare('SELECT count(*) AS n FROM pool_watch').get().n>=256)return false
      schedule.run(quote,token,now+5000,now+600000)
      return true
    },
    async tick(quote,feed){
      if(busy)return
      busy=true
      try{
        clean.run(Date.now())
        await Promise.allSettled(pending.all(quote,Date.now()).map(async({token})=>{
          defer.run(Date.now()+15000,quote,token)
          const pool=await inspect(token,quote)
          if(pool?.token!==token||!(pool.tokenReserve>0&&pool.memaqReserve>0))return
          feed.pairs([pool])
          drop.run(quote,token)
        }))
      }finally{busy=false}
    }
  }
}
