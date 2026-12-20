import assert from 'node:assert/strict'
import test from 'node:test'
import {solana} from '../site/solana-bundle.js?v=3'
import {rewardCurve} from '../site/pump-bundle.js'
import {rewardPool} from './amm-trade.mjs'
import {readCaps} from './market-caps.mjs'

const time=Date.UTC(2026,5,1,12)
const iso=n=>new Date(n).toISOString()
const key=n=>solana.encodeSignature(Buffer.alloc(32,n))
const mint=key(1)
const entries=Array.from({length:30},(_,i)=>({token:key(i+2),mint}))
const [a,b,c,d,e]=entries.map(e=>e.token)
const pump=(token,fields={})=>({identifier:token,kind:'coin',chain:'solana',
  coin:{mint:token,quote_mint:mint,market_cap_usd:12000,updated_at:time-12,...fields}})
const dex=(token,fields={})=>({chainId:'solana',baseToken:{address:token},quoteToken:{address:mint},
  pairAddress:rewardCurve(token),marketCap:18000,pairCreatedAt:time-3600000,...fields})
const jup=(id,fields={})=>({id,mcap:22000,updatedAt:iso(time-100),...fields})
const options=fetcher=>({now:()=>time,fetcher,pumpKey:'',jupiterKey:''})
const json=data=>({ok:true,json:async()=>data})
function providers({results=[],pairs=[],tokens=[]}){
  return options(async url=>{
    switch(new URL(url).hostname){
      case 'api.pump.fun':return json({results})
      case 'api.dexscreener.com':return json(pairs)
      case 'api.jup.ag':return json(tokens)
    }
  })
}

test('exact USD cap by provider priority, canonical migration and request credential isolation',async()=>{
  const calls=[]
  const data=[{results:[pump(a)]},[dex(a),dex(b),dex(b,{pairAddress:rewardPool(b,mint),marketCap:30000})],
    [jup(a),jup(b),jup(c)]]
  const opts=options(async (url,init)=>{calls.push({url,init});return json(data.shift())})
  const caps=await readCaps(entries.slice(0,3),{...opts,pumpKey:'pump-test',jupiterKey:'jup-test'})
  assert.deepEqual(caps,new Map([
    [a,{cap:12000,source:'pump',asOf:time-12}],
    [b,{cap:30000,source:'dexscreener',asOf:time}],
    [c,{cap:22000,source:'jupiter',asOf:time-100}]
  ]))
  assert.deepEqual(calls.map(c=>c.url),[
    'https://api.pump.fun/v1/search/resolve?identifiers='+[a,b,c].join(','),
    'https://api.dexscreener.com/tokens/v1/solana/'+[b,c].join(','),
    'https://api.jup.ag/tokens/v2/search?query='+c
  ])
  assert.deepEqual(calls.map(c=>c.init.headers),[{Authorization:'Bearer pump-test'},{},{'x-api-key':'jup-test'}])
  for(const {init} of calls){
    assert.equal(init.redirect,'error')
    assert.equal(init.credentials,'omit')
    assert.equal(init.cache,'no-store')
    assert.ok(init.signal instanceof AbortSignal)
  }
})

test('Pump batches five identifiers, accepts USD alias and skips all fallback requests on success',async()=>{
  const batches=[]
  const opts=options(async url=>{
    const ids=new URL(url).searchParams.get('identifiers').split(',')
    batches.push(ids)
    return json({results:ids.reverse().map(id=>pump(id,{market_cap_usd:undefined,usd_market_cap:321.45}))})
  })
  const caps=await readCaps(entries,{...opts,pumpKey:'pump-test'})
  assert.deepEqual(batches.map(batch=>batch.length),[5,5,5,5,5,5])
  assert.equal(caps.size,30)
  for(const row of caps.values())assert.equal(row.cap,321.45)
})

test('Pump rejects ambiguous, foreign, unverified and incomplete coin responses',async()=>{
  for(const results of [
    [pump(a),pump(a)], [pump(a,{mint:b})], [pump(a,{quote_mint:b})], [pump(a,{quote_mint:undefined})],
    [{...pump(a),kind:'wallet'}], [{...pump(a),chain:'evm'}], [{...pump(a),identifier:b}],
    [{...pump(a),definitive:false}], [pump(a,{usd_market_cap:10})],
    [pump(a,{market_cap_usd:undefined,market_cap:10,price_usd:5,market_cap_quote:8})],
    [pump(a,{updated_at:time-300001})], [pump(a,{updated_at:time+1})]
  ]){
    const caps=await readCaps([entries[0]],{...providers({results}),pumpKey:'pump-test'})
    assert.equal(caps.size,0)
  }
})

test('only correct Solana mint pair and pool count, never old curve after migration or duplicate pool',async()=>{
  const pairs=[dex(a),dex(b,{quoteToken:{address:a}}),dex(b,{baseToken:{address:a}}),
    dex(b,{chainId:'ethereum'}),dex(b,{pairAddress:rewardPool(b,a)}),dex(b,{pairAddress:rewardCurve(c)}),
    dex(c),dex(c,{pairAddress:rewardPool(c,mint),marketCap:null,fdv:30000}),
    dex(d),dex(d),dex(e,{updatedAt:time-300001})]
  const caps=await readCaps(entries.slice(0,5),providers({pairs}))
  assert.deepEqual(caps,new Map([[a,{cap:18000,source:'dexscreener',asOf:time}]]))
})

test('Jupiter ignores duplicate, stale, future or malformed caps and never substitutes FDV or price',async()=>{
  const invalid=[0,-1,NaN,Infinity,'100',null,undefined]
  for(const mcap of invalid){
    const tokens=[jup(a,{mcap,fdv:99999,usdPrice:50}),jup(b,{updatedAt:'not-a-date'}),jup(c),jup(c),
      jup(d,{updatedAt:iso(time+1)}),jup(e,{updatedAt:iso(time-300001)}),jup(mint)]
    assert.equal((await readCaps(entries.slice(0,5),providers({tokens}))).size,0)
  }
  const tokens=[jup(a,{updatedAt:iso(time-300000)})]
  const caps=await readCaps([entries[0]],providers({tokens}))
  assert.deepEqual(caps.get(a),{cap:22000,source:'jupiter',asOf:time-300000})
})

test('provider errors, redirects and malformed bodies do not fabricate caps, including from input data',async()=>{
  const fallback=options(async url=>{
    if(url.includes('pump.fun'))throw Error('unavailable')
    if(url.includes('dexscreener'))return {ok:true,json:async()=>{throw Error('malformed')}}
    return json([jup(a)])
  })
  const caps=await readCaps([entries[0]],{...fallback,pumpKey:'pump-test'})
  assert.equal(caps.get(a).source,'jupiter')
  for(const response of [{ok:false},null,json({}),{...json([jup(a),dex(a)]),redirected:true}]){
    const result=await readCaps([{...entries[0],cap:999,mcap:888}],options(async()=>response))
    assert.equal(result.size,0)
  }
})

test('malformed or contradictory mints never reach providers, repeated identical launch is read once',async()=>{
  const calls=[]
  const opts=options(async (url,init)=>{calls.push([url,init.headers]);return json([dex(a)])})
  const caps=await readCaps([entries[0],entries[0],entries[1],{token:b,mint:c},{token:b,mint},
    {token:'../unknown',mint},{token:c,mint:'bad'},{token:d,mint:d},null],opts)
  assert.deepEqual([...caps.keys()],[a])
  assert.deepEqual(calls,[['https://api.dexscreener.com/tokens/v1/solana/'+a,{}]])
  await assert.rejects(readCaps([...entries,entries[0]],opts),RangeError)
})
