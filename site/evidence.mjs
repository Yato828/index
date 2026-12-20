import {discover, validMint} from './pools.mjs?v=6'
export {validMint}

const timeout = 12000
const inspectPump = async (token, mint) => {
  const {inspectPair} = await import('./pump-bundle.js?v=6')
  return inspectPair(token, mint)
}
async function scan(args){
  if(!args.token)return discover({...args,signal:AbortSignal.timeout(timeout)})
  // The Raydium index can lag behind a new pool. Verify the standard PDA directly.
  const [api,chain]=await Promise.allSettled([
    discover({...args,signal:AbortSignal.timeout(timeout-500)}),
    import('./cpmm-bundle.js').then(({inspectPool})=>inspectPool(args.token,args.mint,
      typeof window==='undefined'?process.env.SOLANA_RPC:undefined))
  ])
  if(api.status==='rejected'&&!chain.value)throw api.reason
  const data=api.value||{pools:[],partial:true}
  if(chain.value&&!data.pools.some(p=>p.address===chain.value.address))data.pools.push(chain.value)
  return data
}

// The same rules apply on Pages and on the API. Never derive membership,
// a creator or a fee entitlement from the caller's symbol or wallet.
export async function evidence(mint, token, {inspect=inspectPump, search=scan}={}) {
  if (!validMint(mint) || !validMint(token) || mint === token) throw new TypeError('Invalid pair')
  let timer
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Pair lookup timed out')), timeout)
  })
  const [bond, ray] = await Promise.allSettled([
    Promise.race([expired, Promise.resolve().then(() => inspect(token, mint))]),
    Promise.race([expired, Promise.resolve().then(() => search({mint, token}))])
  ])
  clearTimeout(timer)
  const pools = ray.value?.pools || []
  const pump = bond.value?.matched ? {
    token, creator:bond.value.creator, complete:bond.value.complete, observed:Date.now()
  } : null
  const partial = bond.status==='rejected' || ray.status==='rejected' || ray.value.partial
  return {
    mint, token, pump, pools, partial,
    found: !!pump || pools.length>0,
    unavailable: bond.status==='rejected' && ray.status==='rejected'
  }
}

export async function listPools(mint) {
  try { return await scan({mint}) }
  catch { return {pools:[], partial:true} }
}
