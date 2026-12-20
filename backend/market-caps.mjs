import {pumpMint} from '../site/pools.mjs'
import {rewardCurve} from '../site/pump-bundle.js'
import {rewardPool} from './amm-trade.mjs'

const maxAge=5*60*1000
function one(rows,match){
  if(!Array.isArray(rows))return
  const matches=rows.filter(match)
  if(matches.length===1)return matches[0]
}

// Pump reports epoch milliseconds. Jupiter reports an ISO date with timezone.
function timestamp(value){
  if(typeof value==='number')return value
  if(typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value))
    return Date.parse(value)
  return NaN
}
const fresh=(at,now)=>Number.isSafeInteger(at)&&at>0&&at<=now&&now-at<=maxAge

// A verified launch supplies both mints. Only independent USD market caps
// can enter a round. A missing quote means the caller must wait or retry.
export async function readCaps(entries,{
  fetcher=fetch,pumpKey=process.env.PUMP_API_KEY,jupiterKey=process.env.JUPITER_API_KEY,now=Date.now
}={}){
  if(!Array.isArray(entries)||entries.length>30)throw new RangeError('Expected up to 30 launches')
  const quotes=new Map(),caps=new Map()
  for(const entry of entries){
    const {token,mint}=entry||{}
    if(!pumpMint(token)||!pumpMint(mint)||token===mint)continue
    if(quotes.has(token)&&quotes.get(token)!==mint)quotes.set(token,null)
    else quotes.set(token,mint)
  }
  const tokens=[...quotes.keys()].filter(token=>quotes.get(token))
  if(!tokens.length)return caps
  async function get(url,headers={}){
    try{
      const response=await fetcher(url,{headers,redirect:'error',credentials:'omit',cache:'no-store',
        signal:AbortSignal.timeout(4000)})
      if(response.ok&&!response.redirected)return await response.json()
    }catch{} // Network failure, timeout and invalid JSON leave these mints unresolved.
  }
  function put(token,cap,source,at){
    const observed=now()
    const asOf=at===undefined?observed:timestamp(at)
    if(Number.isFinite(cap)&&cap>0&&fresh(asOf,observed))caps.set(token,{cap,source,asOf})
  }

  // Pump's /search/resolve accepts up to five identifiers per request.
  async function pump(batch){
    const result=await get('https://api.pump.fun/v1/search/resolve?identifiers='+batch.join(','),
      {Authorization:'Bearer '+pumpKey})
    for(const token of batch){
      const row=one(result?.results,r=>r?.identifier===token)
      const coin=row?.coin
      if(row?.kind!=='coin'||row.chain!=='solana'||row.definitive===false||
        coin?.mint!==token||coin.quote_mint!==quotes.get(token))continue
      const cap=coin.market_cap_usd??coin.usd_market_cap
      if(coin.usd_market_cap!=null&&cap!==coin.usd_market_cap)continue
      put(token,cap,'pump',coin.updated_at)
    }
  }
  if(pumpKey){
    const batches=[]
    for(let i=0;i<tokens.length;i+=5)batches.push(pump(tokens.slice(i,i+5)))
    await Promise.all(batches)
  }

  const unresolved=()=>tokens.filter(token=>!caps.has(token))
  const dex=unresolved()
  if(dex.length){
    const rows=await get('https://api.dexscreener.com/tokens/v1/solana/'+dex.join(','))
    if(Array.isArray(rows))for(const token of dex){
      const mint=quotes.get(token)
      const pool=rewardPool(token,mint),curve=rewardCurve(token)
      const pairs=rows.filter(r=>r?.chainId==='solana'&&r.baseToken?.address===token&&r.quoteToken?.address===mint)
      // A migrated pool supersedes the old curve, even when its cap is missing.
      const address=pairs.some(r=>r.pairAddress===pool)?pool:curve
      const pair=one(pairs,r=>r.pairAddress===address)
      // pairCreatedAt dates the market, not the quote. Record our observation
      // when the provider supplies no update timestamp.
      if(pair)put(token,pair.marketCap,'dexscreener',pair.updatedAt)
    }
  }

  const jupiter=unresolved()
  if(jupiter.length){
    const rows=await get('https://api.jup.ag/tokens/v2/search?query='+jupiter.join(','),
      jupiterKey?{'x-api-key':jupiterKey}:{})
    for(const token of jupiter){
      const row=one(rows,r=>r?.id===token)
      if(row)put(token,row.mcap,'jupiter',row.updatedAt)
    }
  }
  const end=now()
  for(const [token,row] of caps)if(!fresh(row.asOf,end))caps.delete(token)
  return caps
}
