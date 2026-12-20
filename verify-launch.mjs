import {created,rpc} from './backend/history.mjs'
import assert from 'node:assert/strict'
const feed=await fetch('https://api.jup.ag/tokens/v2/recent',{signal:AbortSignal.timeout(10000)})
const coins=await feed.json()
let found=false
for(const coin of coins.filter(c=>c.launchpad==='pump.fun').slice(0,4)){
  const rows=await rpc('getSignaturesForAddress',[coin.id,{limit:80,commitment:'confirmed'}])
  for(const row of rows.reverse().filter(r=>!r.err).slice(0,2)){
    const tx=await rpc('getTransaction',[row.signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:1}])
    if(!tx)continue
    const result=created(tx,coin.id,tx.slot-1)
    if(!result)continue
    assert.ok(result.name&&result.symbol&&result.uri)
    console.log('Recognized public Pump creation',row.signature,'mint',coin.id)
    found=true
    break
  }
  if(found)break
}
assert.ok(found,'No supported Pump creation among sampled transactions')
