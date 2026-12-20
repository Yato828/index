// Finalized Pump event evidence only. Totals are in native MEMAQ base units,
// never added to the SOL treasury. Cache the cursor to resume on slow RPCs.
import {rewardCurve, readFeeEvent} from '../site/pump-bundle.js'
import {created} from './history.mjs'
import {readAmmEvent,rewardPool} from './amm-trade.mjs'
const options={commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1}
const fail=message=>{throw Object.assign(Error(message),{code:503})}
export function eligibleTrade(tx,entry,sweep,excluded=[]){
  if(tx?.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<=entry.slot||tx.slot>=sweep.slot||
    !Number.isSafeInteger(tx.blockTime)||tx.blockTime<sweep.blockTime-604800||tx.blockTime>sweep.blockTime)return null
  const message=tx.transaction.message,keys=message.accountKeys
  const blocked=new Set([entry.creator,...excluded])
  if(keys.some(k=>k.signer&&blocked.has(k.pubkey)))return null
  for(const group of tx.meta.innerInstructions||[]){
    for(const [index,ix] of group.instructions.entries()){
      const event=readFeeEvent(ix)||readAmmEvent(message,group,index,entry)
      if(event&&event.creator===entry.creator&&event.token===entry.token&&event.quote===entry.mint&&
        !blocked.has(event.trader)&&keys.some(k=>k.pubkey===event.trader))return event
    }
  }
  return null
}

export function activityScanner(db,chain,excluded=[]){
  db.exec(`CREATE TABLE IF NOT EXISTS reward_scans(
    source TEXT,token TEXT,cursor TEXT,days TEXT,done INTEGER,PRIMARY KEY(source,token)) STRICT`)
  const get=db.prepare('SELECT * FROM reward_scans WHERE source=? AND token=?')
  const update=db.prepare('INSERT OR REPLACE INTO reward_scans VALUES(?,?,?,?,?)')
  // Don't reuse an earlier curve-only scan or stale wallet exclusions.
  const blocked=[...new Set(excluded.filter(Boolean))].sort()
  return async function advance(entries,sweep){
    let budget=14
    const scores=[]
    for(const e of entries){
      const key=[['v2',sweep.signature,...blocked].join(':'),e.token]
      const saved=get.get(...key)
      if(!saved){
        if(budget<=0)break
        const launch=await chain('getTransaction',[e.signature,options])
        budget--
        const info=created(launch,e.token,e.slot-1)
        if(!info||info.quote!==e.mint||launch.slot!==e.slot||
          launch.transaction.signatures[0]!==e.signature||
          !launch.transaction.message.accountKeys.some(a=>a.pubkey===e.creator&&a.signer))
          fail('Unable to finalize launch '+e.token)
        update.run(...key,'','[]',0)
      }
      const days=JSON.parse(saved?.days||'[]')
      // Scan the curve and then its canonical pool, sharing a single UTC
      // day cap, RPC budget and resumable cursor for this round.
      let {pool=false,cursor=''}=JSON.parse(saved?.cursor||'{}'),done=!!saved?.done
      while(!done&&budget>1){
        const limit=100
        const address=pool?rewardPool(e.token,e.mint):rewardCurve(e.token)
        const page=await chain('getSignaturesForAddress',[address,
          {commitment:'finalized',limit,...(cursor?{before:cursor}:{})}])
        budget--
        if(!Array.isArray(page))fail('Trade history unavailable')
        if(!page.length)done=true
        for(const row of page){
          if(row.slot<=e.slot||row.blockTime!=null&&row.blockTime<sweep.blockTime-604800){done=true;break}
          if(row.slot<sweep.slot&&row.err===null&&!days.some(d=>d.day===Math.floor(row.blockTime/86400))){
            if(budget<=0)break
            const tx=await chain('getTransaction',[row.signature,options])
            budget--
            if(!tx||tx.transaction.signatures[0]!==row.signature||tx.slot!==row.slot||!Number.isSafeInteger(tx.blockTime))
              fail('Incomplete finalized trade history, retry with an archival RPC.')
            const event=eligibleTrade(tx,e,sweep,blocked)
            const day=Math.floor(tx.blockTime/86400)
            if(event&&!days.some(d=>d.day===day))days.push({day,signature:row.signature,fee:event.fee})
          }
          if(cursor===row.signature)fail('Trade history did not advance')
          cursor=row.signature
          if(days.length===2){done=true;break}
        }
        if(page.length<limit&&page.at(-1)?.signature===cursor)done=true
        if(done&&!pool&&days.length<2){pool=true;cursor='';done=false}
        update.run(...key,JSON.stringify({pool,cursor}),JSON.stringify(days),Number(done))
      }
      if(!done)break
      scores.push({...e,days,weight:1+days.length})
    }
    return scores
  }
}
