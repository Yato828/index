// Market caps are server observations. No market data or multipliers come
// from a wallet, a saved personal index or an administrator's request body.
import {created} from './history.mjs'
import {readCaps} from './market-caps.mjs'

const options={commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1}
const fail=message=>{throw Object.assign(Error(message),{code:503})}
const fresh=5*60*1000
const batch=30
const valid=(p,now)=>Number.isFinite(p?.cap)&&p.cap>0&&Number.isSafeInteger(p.asOf)&&
  p.asOf<=now&&p.asOf>=now-fresh&&['pump','dexscreener','jupiter'].includes(p.source)

export function marketWeights(db,chain,{readMarketCaps=readCaps,now=Date.now}={}){
  db.exec(`CREATE TABLE IF NOT EXISTS launch_caps(
    signature TEXT PRIMARY KEY, launched INTEGER, finalized INTEGER DEFAULT 0,
    baseline TEXT, latest TEXT, checked INTEGER DEFAULT 0) STRICT;
    CREATE TABLE IF NOT EXISTS cap_rounds(
    source TEXT PRIMARY KEY, mint TEXT NOT NULL, points TEXT NOT NULL) STRICT;
    INSERT OR IGNORE INTO launch_caps(signature)
    SELECT signature FROM launch_entries WHERE mint!=''`)
  const add=db.prepare('INSERT OR IGNORE INTO launch_caps(signature,launched) VALUES(?,?)')
  const get=db.prepare('SELECT * FROM launch_caps WHERE signature=?')
  const due=db.prepare(`SELECT e.* FROM launch_entries e JOIN launch_caps c USING(signature)
    WHERE e.mint=? AND c.checked<=? ORDER BY c.checked,e.ordinal LIMIT ?`)
  const mark=db.prepare('UPDATE launch_caps SET checked=? WHERE signature=?')
  const update=db.prepare(`UPDATE launch_caps SET baseline=coalesce(baseline,?),latest=?
    WHERE signature=? AND (latest IS NULL OR json_extract(latest,'$.asOf')<=?)`)
  const confirm=db.prepare('UPDATE launch_caps SET finalized=1,launched=? WHERE signature=?')
  const read=db.prepare('SELECT points FROM cap_rounds WHERE source=? AND mint=?')
  const save=db.prepare('INSERT INTO cap_rounds VALUES(?,?,?)')
  function track(signature,blockTime){
    add.run(signature,Number.isSafeInteger(blockTime)?blockTime*1000:null)
  }
  async function observe(entries){
    for(const e of entries)mark.run(now(),e.signature)
    const points=await readMarketCaps(entries)
    for(const e of entries){
      const point=points.get(e.token)
      if(!valid(point,now())||point.asOf<get.get(e.signature).launched)continue
      const {cap,source,asOf}=point
      const value=JSON.stringify({cap,source,asOf,observedAt:now()})
      update.run(value,value,e.signature,asOf)
    }
  }
  const quote=db.prepare(`SELECT c.baseline,c.latest FROM launch_entries e JOIN launch_caps c USING(signature)
    WHERE e.mint=? AND e.token=?`)
  function reading(mint,token){
    const row=quote.get(mint,token)
    if(!row?.baseline)return
    const start=JSON.parse(row.baseline),latest=JSON.parse(row.latest)
    if(!valid(latest,now()))return
    const weight=latest.cap/start.cap
    if(Number.isFinite(weight)&&weight>0)return {start: start.cap,cap:latest.cap,asOf:latest.asOf,source:latest.source,weight}
  }
  // Pick up unpriced launches first. Retries never reset a starting cap.
  let refreshing=false
  async function refresh(mint){
    if(!mint||refreshing)return
    refreshing=true
    try{
      const entries=due.all(mint,now()-60000,batch)
      if(entries.length)await observe(entries)
    }finally{refreshing=false}
  }
  async function verify(e){
    const tx=await chain('getTransaction',[e.signature,options])
    const launch=created(tx,e.token,e.slot-1)
    const payer=tx?.transaction?.message?.accountKeys?.[0]
    if(!launch||launch.quote!==e.mint||tx.slot!==e.slot||tx.transaction.signatures[0]!==e.signature||
       !payer?.signer||payer.pubkey!==e.creator||!Number.isSafeInteger(tx.blockTime))
      fail('Unable to finalize launch '+e.token)
    confirm.run(tx.blockTime*1000,e.signature)
  }
  // Fresh observations can continue to arrive while the operator signs.
  // Pin the entire set per sweep before the first preview leaves the server.
  const calculating=new Map()
  async function scan(entries,sweep){
    if(!entries.length)return []
    const mint=entries[0].mint
    const saved=read.get(sweep.signature,mint)
    const points=new Map(saved?JSON.parse(saved.points):[])
    const pending=entries.filter(e=>!points.has(e.signature))
    if(pending.length){
      let budget=12
      for(const e of pending){
        if(!get.get(e.signature)?.finalized){
          if(!budget--)return entries.slice(0,entries.indexOf(e))
          await verify(e)
        }
      }
      // Collect fresh values after the sweep. Slow batches can resume on
      // the next operator request. Never lock an incomplete set.
      // Use fresh reads for the first preview of each collection, even when
      // another collection happened within the same minute.
      const cutoff=Math.max(sweep.blockTime*1000,calculating.get(sweep.signature)??now(),now()-fresh)
      if(calculating.size>=32)calculating.delete(calculating.keys().next().value)
      calculating.set(sweep.signature,cutoff)
      const needsQuote=pending.filter(e=>{
        const latest=JSON.parse(get.get(e.signature).latest)
        return !valid(latest,now())||latest.observedAt<cutoff
      })
      if(needsQuote.length){
        await observe(needsQuote.slice(0,batch))
        for(const e of needsQuote.slice(0,batch)){
          const last=JSON.parse(get.get(e.signature).latest)
          if(!valid(last,now())||last.observedAt<cutoff)
            fail('Market cap unavailable for '+e.token+'. Retry when a USD market cap is available.')
        }
        if(needsQuote.length>batch)return entries.slice(0,entries.length-needsQuote.length+batch)
      }
      for(const e of pending){
        const row=get.get(e.signature)
        const startCap=JSON.parse(row.baseline),roundCap=JSON.parse(row.latest)
        if(!startCap||!valid(roundCap,now())||startCap.asOf<row.launched||roundCap.asOf<startCap.asOf||
          roundCap.observedAt<cutoff||!Number.isFinite(roundCap.cap/startCap.cap)||roundCap.cap/startCap.cap<=0)
          fail('Incomplete market cap history for '+e.token+'. Check the source before funding.')
        points.set(e.signature,{startCap,roundCap})
      }
      // A delayed confirmation may add a launch between preview and funding.
      // Keep all earlier samples pinned when the operator reviews the new split.
      if(saved)db.prepare('UPDATE cap_rounds SET points=? WHERE source=?').run(JSON.stringify([...points]),sweep.signature)
      else save.run(sweep.signature,mint,JSON.stringify([...points]))
      calculating.delete(sweep.signature)
    }
    return entries.map(e=>{
      const {startCap,roundCap}=points.get(e.signature)
      return {...e,startCap,roundCap,weight:roundCap.cap/startCap.cap}
    })
  }
  return {track,refresh,scan,reading}
}
