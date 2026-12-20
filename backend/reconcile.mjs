import {created} from './history.mjs'
import {validMint} from '../site/evidence.mjs'

// Keep submitted signatures through a restart. Never sign or resend a transaction.
export function reconciler(db,chain,media,save,inspect,record){
  db.exec(`CREATE TABLE IF NOT EXISTS submitted (
    signature TEXT PRIMARY KEY,token TEXT NOT NULL,quote TEXT NOT NULL,
    attempts INTEGER DEFAULT 0,next INTEGER NOT NULL) STRICT`)
  const enqueue=db.prepare('INSERT OR IGNORE INTO submitted(signature,token,quote,next) VALUES(?,?,?,?)')
  const drop=db.prepare('DELETE FROM submitted WHERE signature=?')
  const due=db.prepare('SELECT * FROM submitted WHERE quote=? AND next<=? ORDER BY next LIMIT 4')
  const running=new Map()
  async function verify(feed,job){
    const {token,signature,quote,attempts}=job
    if(!quote||quote!==feed.mint)return false
    const slot=feed.slot(token)
    if(!slot||feed.launched(token)){drop.run(signature);return feed.launched(token)}
    db.prepare('UPDATE submitted SET attempts=attempts+1,next=? WHERE signature=?').run(
      Date.now()+Math.min(600000,5000*2**Math.min(attempts,7)),signature)
    const tx=await chain('getTransaction',[signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:1}])
    if(!tx)return false
    const info=created(tx,token,slot)
    if(!info||info.quote!==quote||tx.transaction.signatures?.[0]!==signature){drop.run(signature);return false}
    const pair=await inspect(token,quote)
    if(!pair?.matched||!validMint(pair.creator))return false
    const payer=tx.transaction.message.accountKeys[0]
    if(!payer?.signer||payer.pubkey!==pair.creator){drop.run(signature);return false}
    db.exec('BEGIN IMMEDIATE')
    try{
      save.run(quote,token,pair.creator,Number(pair.complete),Date.now())
      record?.({info,tx,signature,token,pair,quote})
      feed.launch(token,{...info,icon:media.icon(info.uri)})
      drop.run(signature)
      db.exec('COMMIT')
    }catch(error){db.exec('ROLLBACK');throw error}
    return true
  }
  function processJob(feed,job){
    const key=job.token+':'+job.signature
    if(!running.has(key)){
      if(running.size>=8)return Promise.resolve(false)
      running.set(key,verify(feed,job).finally(()=>running.delete(key)))
    }
    return running.get(key)
  }
  return {
    async submit(feed,token,signature,quote){
      enqueue.run(signature,token,quote,Date.now())
      const job=db.prepare('SELECT * FROM submitted WHERE signature=? AND token=? AND quote=?').get(signature,token,quote)
      return job?processJob(feed,job):false
    },
    tick(feed){return Promise.allSettled(due.all(feed.mint,Date.now()).map(job=>processJob(feed,job)))}
  }
}
