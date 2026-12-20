import {validMint,pumpMint} from './pools.mjs?v=11'
export {validMint,pumpMint}

async function read(mint,tokens,{inspect,chain}={}){
  let timer
  const expired=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('Pump lookup timed out')),12000)
  })
  async function inspectPage(){
    if(inspect)return Promise.all(tokens.map(token=>inspect(token,mint)))
    const {inspectPairs}=await import('./pump-bundle.js?v=11')
    return inspectPairs(tokens,mint,chain)
  }
  try{
    const data=await Promise.race([inspectPage(),expired])
    return data.map(({matched,creator,complete,pool,partial},i)=>{
      const token=tokens[i]
      const pump=matched&&validMint(creator)&&typeof complete==='boolean'?
        {token,creator,complete,observed:Date.now()}:null
      const funded=pump?.complete&&pool?.venue==='PumpSwap'&&pool.token===token&&pool.quote===mint&&
        validMint(pool.address)&&pool.tokenReserve>0&&pool.memaqReserve>0
      return {pump,pools:funded?[pool]:[],partial:!!partial}
    })
  }finally{clearTimeout(timer)}
}

// The configured mint is always the quote, never a base passed by a visitor.
// Only the native bonding curve proves membership. A pool is additional evidence.
export async function evidence(mint,token,options){
  if(!pumpMint(mint)||!pumpMint(token)||mint===token)throw new TypeError('Invalid pair')
  try{
    const [result]=await read(mint,[token],options)
    return {mint,token,...result,found:!!result.pump,unavailable:false}
  }catch{
    return {mint,token,pump:null,pools:[],partial:true,found:false,unavailable:true}
  }
}

// Recheck the exact mints on this page. During an outage the server may show
// last-verified curves, but no cached reserve is presented as live liquidity.
export async function listPools(mint,rows,options){
  if(!pumpMint(mint)||rows.length>100||rows.some(r=>!pumpMint(r.token)||r.token===mint))
    throw new TypeError('Invalid page of Pump launches')
  if(!rows.length)return {launches:[],pools:[],partial:false}
  try{
    const results=await read(mint,rows.map(r=>r.token),options)
    const launches=results.flatMap(({pump},i)=>{
      if(!pump)return []
      const {name,symbol}=rows[i]
      if(options?.chain&&name)pump.name=name
      if(options?.chain&&symbol)pump.symbol=symbol
      return [pump]
    })
    return {launches,
      pools:results.flatMap(r=>r.pools),partial:results.some(r=>r.partial)}
  }catch{
    return {launches:options?.chain?rows:[],pools:[],partial:true}
  }
}
