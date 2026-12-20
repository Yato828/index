import assert from 'node:assert/strict'
import {inspectPairs} from './site/pump-bundle.js'
import {checkQuote,inspectPair} from './site/pump-bundle.js'
const example='4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump'
const usdc='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const read=globalThis.fetch
globalThis.fetch=(url,options={})=>{
  if(options.method==='POST'){
    const {method}=JSON.parse(options.body)
    assert.ok(['getGenesisHash','getMultipleAccounts','getAccountInfo','getSlot'].includes(method),method)
  }
  return read(url,{...options,signal:AbortSignal.timeout(15000)})
}
const tests={
  async registry(){
    const [row]=await inspectPairs([example],usdc)
    const single=await inspectPair(example,usdc)
    assert.equal(row.matched,single.matched)
    assert.equal(row.creator,single.creator)
    assert.equal(row.complete,single.complete)
    if(!row.matched)assert.equal(row.pool,undefined)
    return [row.creator,row.matched,row.complete]
  },
  async jupiter(){const r=await fetch('https://api.jup.ag/tokens/v2/search?query='+example);const data=await r.json();assert.equal(data[0].id,example);return data[0].symbol},
  async pump(){const p=await inspectPair(example,usdc);assert.ok(p.creator);return p.matched},
  async eligibility(){const q=await checkQuote(example);assert.ok(q.ready);return q.source}
}
for(const [name,run] of Object.entries(tests)){
 try{console.log(name,'OK',await run())}
 catch(err){console.log(name,'FAILED',err.message?.slice(0,180),err.cause?.message);process.exitCode=1}
}
